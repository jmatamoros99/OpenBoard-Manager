import os
import re
import json
import time
import zipfile
import shutil
import threading
from datetime import datetime, timezone

BASE_DIR = os.path.abspath("Boards")
BACKUP_DIR = os.path.abspath("Backup")
CONFIG_FILE = os.path.join(BACKUP_DIR, ".backup_config.json")

DEFAULT_RETENTION = {
    "daily": 28,
    "monthly": 6,
    "yearly": 1
}

DEFAULT_GLOBAL_CONFIG = {
    "enabled": True,
    "interval_value": 1,
    "interval_unit": "days",  # "hours" or "days"
    "retention": DEFAULT_RETENTION
}

def is_safe_path(base_dir: str, path: str) -> bool:
    """Confines path to base_dir to prevent path traversal."""
    resolved_base = os.path.abspath(base_dir)
    resolved_target = os.path.abspath(path)
    return os.path.commonpath([resolved_base]) == os.path.commonpath([resolved_base, resolved_target])

def ensure_backup_dir():
    os.makedirs(BACKUP_DIR, exist_ok=True)

def load_config() -> dict:
    ensure_backup_dir()
    if not os.path.exists(CONFIG_FILE):
        config = {
            "global": DEFAULT_GLOBAL_CONFIG,
            "boards": {}
        }
        save_config(config)
        return config
    try:
        with open(CONFIG_FILE, "r", encoding="utf-8") as f:
            cfg = json.load(f)
            # Ensure defaults
            if "global" not in cfg:
                cfg["global"] = DEFAULT_GLOBAL_CONFIG
            if "retention" not in cfg["global"]:
                cfg["global"]["retention"] = DEFAULT_RETENTION
            if "boards" not in cfg:
                cfg["boards"] = {}
            return cfg
    except Exception as e:
        print(f"[BackupManager] Error reading config: {e}")
        return {"global": DEFAULT_GLOBAL_CONFIG, "boards": {}}

def save_config(config: dict):
    ensure_backup_dir()
    try:
        temp_file = CONFIG_FILE + ".tmp"
        with open(temp_file, "w", encoding="utf-8") as f:
            json.dump(config, f, indent=2)
        shutil.move(temp_file, CONFIG_FILE)
    except Exception as e:
        print(f"[BackupManager] Error saving config: {e}")

def get_board_backup_folder(board_dir: str) -> str:
    """Returns safe path to /Backup/<board_dir>"""
    safe_name = re.sub(r'[^a-zA-Z0-9_\-\.\s]', '_', board_dir).strip()
    target = os.path.join(BACKUP_DIR, safe_name)
    if not is_safe_path(BACKUP_DIR, target):
        raise ValueError("Invalid board directory for backup")
    os.makedirs(target, exist_ok=True)
    return target

def create_backup(board_dir: str, label: str = None) -> dict:
    """
    Creates a zip archive of Boards/<board_dir> into /Backup/<board_dir>/YYYY-MM-DD_HH-mm-ss.zip.
    Only includes files and directories inside the board folder (excludes global_tags.json).
    """
    board_path = os.path.join(BASE_DIR, board_dir)
    if not os.path.isdir(board_path) or not is_safe_path(BASE_DIR, board_path):
        raise ValueError(f"Board '{board_dir}' does not exist or is invalid.")

    dest_folder = get_board_backup_folder(board_dir)
    now = datetime.now()
    timestamp_str = now.strftime("%Y-%m-%d_%H-%M-%S")
    prefix = f"{label}_" if label else ""
    filename = f"{prefix}{timestamp_str}.zip"
    dest_zip_path = os.path.join(dest_folder, filename)

    temp_zip_path = dest_zip_path + ".tmp"

    try:
        with zipfile.ZipFile(temp_zip_path, 'w', zipfile.ZIP_DEFLATED) as zipf:
            for root, dirs, files in os.walk(board_path):
                for f in files:
                    file_path = os.path.join(root, f)
                    # Exclude any temporary backup files if present
                    if f.endswith('.tmp') or f.endswith('.lock'):
                        continue
                    # Relative arcname inside zip starting from board_dir root
                    arcname = os.path.relpath(file_path, board_path)
                    zipf.write(file_path, arcname)

        shutil.move(temp_zip_path, dest_zip_path)
    except Exception as e:
        if os.path.exists(temp_zip_path):
            os.remove(temp_zip_path)
        raise e

    # Update config last_backup timestamp
    config = load_config()
    board_cfg = config.get("boards", {}).get(board_dir, {})
    board_cfg["last_backup"] = datetime.now(timezone.utc).isoformat()
    if "boards" not in config:
        config["boards"] = {}
    config["boards"][board_dir] = board_cfg
    save_config(config)

    # Run retention pruning
    try:
        retention = board_cfg.get("retention") if board_cfg.get("use_custom") else config.get("global", {}).get("retention", DEFAULT_RETENTION)
        prune_backups(board_dir, retention)
    except Exception as prune_err:
        print(f"[BackupManager] Pruning error on {board_dir}: {prune_err}")

    size_bytes = os.path.getsize(dest_zip_path)
    return {
        "board_dir": board_dir,
        "filename": filename,
        "size_kb": round(size_bytes / 1024, 1),
        "timestamp": now.isoformat()
    }

def prune_backups(board_dir: str, retention: dict = None):
    """
    Applies grandfather-father-son retention pruning:
    - daily: keep most recent backup for each of the last N days.
    - monthly: keep 1 backup per month for the last M months.
    - yearly: keep 1 backup per year for the last Y years.
    Any backup not covered by these rules is safely deleted.
    Safety snapshots ('pre_restore_*') are kept for 7 days then pruned.
    """
    if not retention:
        retention = DEFAULT_RETENTION

    daily_limit = int(retention.get("daily", 28))
    monthly_limit = int(retention.get("monthly", 6))
    yearly_limit = int(retention.get("yearly", 1))

    dest_folder = get_board_backup_folder(board_dir)
    files = [f for f in os.listdir(dest_folder) if f.endswith(".zip")]
    if not files:
        return

    # Parse timestamps from filenames
    # Pattern: [prefix_]YYYY-MM-DD_HH-MM-SS.zip
    parsed_backups = []
    ts_pattern = re.compile(r'(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})\.zip$')

    for fname in files:
        m = ts_pattern.search(fname)
        if m:
            y, mo, d, h, mi, s = map(int, m.groups())
            try:
                dt = datetime(y, mo, d, h, mi, s)
                parsed_backups.append({
                    "filename": fname,
                    "path": os.path.join(dest_folder, fname),
                    "dt": dt,
                    "is_pre_restore": fname.startswith("pre_restore_")
                })
            except ValueError:
                continue

    # Sort descending (newest first)
    parsed_backups.sort(key=lambda x: x["dt"], reverse=True)

    keep_files = set()

    # Always keep the single newest backup
    if parsed_backups:
        keep_files.add(parsed_backups[0]["filename"])

    # 1. Daily: 1 per day for up to daily_limit days
    days_seen = set()
    for b in parsed_backups:
        if b["is_pre_restore"]:
            continue
        day_key = b["dt"].strftime("%Y-%m-%d")
        if day_key not in days_seen and len(days_seen) < daily_limit:
            days_seen.add(day_key)
            keep_files.add(b["filename"])

    # 2. Monthly: 1 per month for up to monthly_limit months
    months_seen = set()
    for b in parsed_backups:
        if b["is_pre_restore"]:
            continue
        month_key = b["dt"].strftime("%Y-%m")
        if month_key not in months_seen and len(months_seen) < monthly_limit:
            months_seen.add(month_key)
            keep_files.add(b["filename"])

    # 3. Yearly: 1 per year for up to yearly_limit years
    years_seen = set()
    for b in parsed_backups:
        if b["is_pre_restore"]:
            continue
        year_key = b["dt"].strftime("%Y")
        if year_key not in years_seen and len(years_seen) < yearly_limit:
            years_seen.add(year_key)
            keep_files.add(b["filename"])

    # Handle pre-restore safety backups (keep for 7 days)
    now = datetime.now()
    for b in parsed_backups:
        if b["is_pre_restore"]:
            age_days = (now - b["dt"]).total_seconds() / 86400
            if age_days <= 7:
                keep_files.add(b["filename"])

    # Delete expired files
    for b in parsed_backups:
        if b["filename"] not in keep_files:
            try:
                os.remove(b["path"])
                print(f"[BackupManager] Pruned old backup: {b['filename']}")
            except Exception as e:
                print(f"[BackupManager] Failed to delete {b['filename']}: {e}")

def list_backups() -> list:
    """Returns all boards that have backup archives available."""
    ensure_backup_dir()
    results = []
    if not os.path.exists(BACKUP_DIR):
        return results

    ts_pattern = re.compile(r'(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})\.zip$')

    for board_dir in os.listdir(BACKUP_DIR):
        board_backup_path = os.path.join(BACKUP_DIR, board_dir)
        if not os.path.isdir(board_backup_path) or board_dir.startswith("."):
            continue

        backup_files = []
        for f in os.listdir(board_backup_path):
            if f.endswith(".zip"):
                fpath = os.path.join(board_backup_path, f)
                size_kb = round(os.path.getsize(fpath) / 1024, 1)
                m = ts_pattern.search(f)
                dt_str = ""
                if m:
                    dt_str = f"{m.group(1)}-{m.group(2)}-{m.group(3)} {m.group(4)}:{m.group(5)}:{m.group(6)}"
                else:
                    mtime = os.path.getmtime(fpath)
                    dt_str = datetime.fromtimestamp(mtime).strftime("%Y-%m-%d %H:%M:%S")

                backup_files.append({
                    "filename": f,
                    "date": dt_str,
                    "size_kb": size_kb,
                    "is_safety": f.startswith("pre_restore_")
                })

        backup_files.sort(key=lambda x: x["date"], reverse=True)
        if backup_files:
            results.append({
                "board_dir": board_dir,
                "backup_count": len(backup_files),
                "latest_date": backup_files[0]["date"],
                "backups": backup_files
            })

    results.sort(key=lambda x: x["board_dir"])
    return results

def restore_backup(backup_board_dir: str, backup_filename: str, mode: str = "new", target_board_name: str = None) -> dict:
    """
    Restores a backup zip.
    mode='new': Creates a brand new board with target_board_name.
    mode='replace': Overwrites existing Boards/<backup_board_dir>. Creates safety backup first.
    Enforces strict Zip Slip protection!
    """
    src_folder = get_board_backup_folder(backup_board_dir)
    zip_path = os.path.join(src_folder, backup_filename)
    if not os.path.isfile(zip_path) or not is_safe_path(src_folder, zip_path):
        raise ValueError("Invalid backup file.")

    if mode == "replace":
        target_dir = backup_board_dir
        target_path = os.path.join(BASE_DIR, target_dir)
        if not is_safe_path(BASE_DIR, target_path):
            raise ValueError("Target board path is invalid.")

        # Create safety pre-restore backup first if board currently exists
        if os.path.isdir(target_path):
            try:
                create_backup(target_dir, label="pre_restore")
            except Exception as e:
                print(f"[BackupManager] Pre-restore safety backup failed: {e}")

        # Clear existing directory contents
        if os.path.exists(target_path):
            for item in os.listdir(target_path):
                item_path = os.path.join(target_path, item)
                if os.path.isdir(item_path):
                    shutil.rmtree(item_path)
                else:
                    os.remove(item_path)
        else:
            os.makedirs(target_path, exist_ok=True)

        _safe_extract_zip(zip_path, target_path)

        return {
            "mode": "replace",
            "board_dir": target_dir,
            "message": f"Successfully replaced board '{target_dir}' from backup."
        }

    elif mode == "new":
        import uuid
        board_name = (target_board_name or f"{backup_board_dir} Restored").strip()
        # Clean slug name
        slug = re.sub(r'[^a-zA-Z0-9_\-\s]', '', board_name).strip()
        if not slug:
            slug = "Restored Board"
        new_id = uuid.uuid4().hex[:4]
        new_board_dir = f"{slug}-{new_id}"
        target_path = os.path.join(BASE_DIR, new_board_dir)
        if not is_safe_path(BASE_DIR, target_path):
            raise ValueError("Generated board path is invalid.")

        os.makedirs(target_path, exist_ok=True)
        _safe_extract_zip(zip_path, target_path)

        # Update .board_metadata.md with new ID and title if present
        meta_file = os.path.join(target_path, ".board_metadata.md")
        if os.path.exists(meta_file):
            try:
                import frontmatter
                post = frontmatter.load(meta_file)
                post.metadata["id"] = new_id
                post.metadata["title"] = slug
                with open(meta_file, "w", encoding="utf-8") as f:
                    f.write(frontmatter.dumps(post))
            except Exception as e:
                print(f"[BackupManager] Failed to update board metadata ID: {e}")

        return {
            "mode": "new",
            "board_dir": new_board_dir,
            "board_name": slug,
            "message": f"Created new board '{slug}' from backup."
        }
    else:
        raise ValueError(f"Unknown restore mode: {mode}")

def _safe_extract_zip(zip_path: str, destination_dir: str):
    """
    Extracts zip archive with OWASP Zip Slip protection.
    Ensures every file extracts strictly inside destination_dir.
    """
    dest_abs = os.path.abspath(destination_dir)
    with zipfile.ZipFile(zip_path, 'r') as zipf:
        for member in zipf.infolist():
            # Resolve target path
            target_path = os.path.abspath(os.path.join(dest_abs, member.filename))
            if not is_safe_path(dest_abs, target_path):
                raise ValueError(f"Security error: Zip member '{member.filename}' attempts path traversal.")
        zipf.extractall(dest_abs)

def check_and_run_schedules():
    """
    Checks all boards against backup schedules.
    If a board schedule has arrived or passed while offline, runs backup.
    """
    config = load_config()
    global_cfg = config.get("global", DEFAULT_GLOBAL_CONFIG)
    if not global_cfg.get("enabled", True):
        return

    # List all current boards in /Boards
    if not os.path.exists(BASE_DIR):
        return

    boards = [
        d for d in os.listdir(BASE_DIR)
        if os.path.isdir(os.path.join(BASE_DIR, d)) and not d.startswith(".") and d not in ["assets", ".archive", "Backup"]
    ]

    now_utc = datetime.now(timezone.utc)

    for board_dir in boards:
        board_cfg = config.get("boards", {}).get(board_dir, {})
        use_custom = board_cfg.get("use_custom", False)

        # Check if enabled
        enabled = board_cfg.get("enabled", True) if use_custom else global_cfg.get("enabled", True)
        if not enabled:
            continue

        val = board_cfg.get("interval_value", global_cfg.get("interval_value", 1))
        unit = board_cfg.get("interval_unit", global_cfg.get("interval_unit", "days"))

        # Calculate interval in seconds
        interval_secs = val * 3600 if unit == "hours" else val * 86400

        last_backup_str = board_cfg.get("last_backup")
        should_run = False
        if not last_backup_str:
            should_run = True
        else:
            try:
                last_dt = datetime.fromisoformat(last_backup_str)
                # If offset naive, convert to utc
                if last_dt.tzinfo is None:
                    last_dt = last_dt.replace(tzinfo=timezone.utc)
                elapsed = (now_utc - last_dt).total_seconds()
                if elapsed >= interval_secs:
                    should_run = True
            except Exception:
                should_run = True

        if should_run:
            print(f"[BackupScheduler] Triggering scheduled backup for board '{board_dir}'...")
            try:
                create_backup(board_dir)
            except Exception as e:
                print(f"[BackupScheduler] Error backing up '{board_dir}': {e}")

_scheduler_started = False
_scheduler_lock = threading.Lock()

def start_scheduler():
    """
    Launches background daemon thread running schedule check on startup,
    then repeating every hour (with 60-second polling resolution).
    """
    global _scheduler_started
    with _scheduler_lock:
        if _scheduler_started:
            return
        _scheduler_started = True

    def _worker():
        print("[BackupScheduler] Background scheduler initialized.")
        # Immediate run on startup to catch offline backlog
        try:
            time.sleep(3)  # brief delay to allow Flask server to finish spinning up
            check_and_run_schedules()
        except Exception as e:
            print(f"[BackupScheduler] Startup check error: {e}")

        last_hourly_check = time.time()
        while True:
            try:
                time.sleep(60)  # check loop every minute
                current_time = time.time()
                # Run schedule check every hour (3600s)
                if current_time - last_hourly_check >= 3600:
                    last_hourly_check = current_time
                    check_and_run_schedules()
            except Exception as e:
                print(f"[BackupScheduler] Loop error: {e}")

    t = threading.Thread(target=_worker, daemon=True, name="OpenBoard-BackupScheduler")
    t.start()
