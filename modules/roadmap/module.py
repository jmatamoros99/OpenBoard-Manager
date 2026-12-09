import os
import json
import re
import yaml
import markdown
from flask import Blueprint, render_template, redirect, url_for, request, jsonify, abort

MODULE_DIR = os.path.abspath(os.path.dirname(__file__))

roadmap_bp = Blueprint(
    'roadmap',
    __name__,
    root_path=MODULE_DIR,
    template_folder='templates',
    static_folder='static'
)

BASE_DIR = os.path.abspath("Boards")
MODULE_ID = "roadmap"

def is_safe_path(base_dir: str, path: str) -> bool:
    """Verifies that path stays strictly within base_dir to prevent path traversal."""
    resolved_base = os.path.abspath(base_dir)
    resolved_target = os.path.abspath(path)
    return os.path.commonpath([resolved_base]) == os.path.commonpath([resolved_base, resolved_target])

def get_roadmap_data_dir(board_dir: str, create: bool = True) -> str:
    """
    Ensures and returns the encapsulated .roadmap directory for a board:
    /Boards/<board_dir>/.roadmap/
    """
    board_path = os.path.join(BASE_DIR, board_dir)
    if not is_safe_path(BASE_DIR, board_path):
        raise ValueError("Invalid board directory.")
    mod_dir = os.path.join(board_path, f".{MODULE_ID}")
    if create:
        os.makedirs(mod_dir, exist_ok=True)
    return mod_dir

def get_roadmap_file_path(board_dir: str, filename: str, write_mode: bool = False) -> str:
    """
    Returns the path to a roadmap data file (.roadmap/<filename>).
    Strictly encapsulates inside /Boards/<board_dir>/.roadmap/.
    If write_mode=True, ensures the directory exists and returns the encapsulated path.
    If reading, checks .roadmap/<filename> first, then falls back to legacy board_dir/<filename>.
    """
    board_path = os.path.join(BASE_DIR, board_dir)
    if not is_safe_path(BASE_DIR, board_path):
        raise ValueError("Invalid board directory.")

    mod_dir = os.path.join(board_path, f".{MODULE_ID}")
    mod_file = os.path.join(mod_dir, filename)
    legacy_file = os.path.join(board_path, filename)

    if write_mode:
        os.makedirs(mod_dir, exist_ok=True)
        return mod_file

    if os.path.exists(mod_file):
        return mod_file
    if os.path.exists(legacy_file):
        return legacy_file
    return mod_file

def migrate_board_roadmap_files(board_dir: str):
    """
    Migrates legacy workstreams.json and milestones.json from /Boards/<board_dir>/
    into the encapsulated /Boards/<board_dir>/.roadmap/ directory.
    """
    board_path = os.path.join(BASE_DIR, board_dir)
    if not os.path.isdir(board_path) or board_dir.startswith('.') or not is_safe_path(BASE_DIR, board_path):
        return

    mod_dir = os.path.join(board_path, f".{MODULE_ID}")
    for fname in ('workstreams.json', 'milestones.json'):
        legacy_path = os.path.join(board_path, fname)
        if os.path.isfile(legacy_path):
            os.makedirs(mod_dir, exist_ok=True)
            target_path = os.path.join(mod_dir, fname)
            if not os.path.exists(target_path):
                try:
                    os.rename(legacy_path, target_path)
                    print(f"[RoadmapModule] Migrated {fname} -> {target_path}")
                except Exception as e:
                    print(f"[RoadmapModule] Failed to migrate {legacy_path}: {e}")
            else:
                # If target already exists, remove obsolete legacy file
                try:
                    os.remove(legacy_path)
                    print(f"[RoadmapModule] Cleaned up obsolete legacy file {legacy_path}")
                except Exception as e:
                    print(f"[RoadmapModule] Failed to remove legacy {legacy_path}: {e}")

def migrate_all_boards():
    """Scans all boards and migrates any legacy roadmap files."""
    if not os.path.exists(BASE_DIR):
        return
    for item in os.listdir(BASE_DIR):
        item_path = os.path.join(BASE_DIR, item)
        if os.path.isdir(item_path) and not item.startswith('.'):
            migrate_board_roadmap_files(item)

def load_workstreams_data(board_dir: str):
    """Loads workstreams configuration for a specific board."""
    try:
        workstreams_path = get_roadmap_file_path(board_dir, 'workstreams.json')
        if os.path.exists(workstreams_path):
            with open(workstreams_path, 'r', encoding='utf-8') as f:
                return json.load(f), None
        return {"streams": []}, None
    except Exception as e:
        return None, str(e)

def save_workstreams_data(board_dir: str, data: dict):
    """Saves workstreams configuration for a specific board into .roadmap/workstreams.json."""
    try:
        workstreams_path = get_roadmap_file_path(board_dir, 'workstreams.json', write_mode=True)
        with open(workstreams_path, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=4)
        return True, None
    except Exception as e:
        return False, str(e)

def load_milestones_data(board_dir: str):
    """Loads milestones configuration array for a specific board."""
    try:
        milestones_path = get_roadmap_file_path(board_dir, 'milestones.json')
        if os.path.exists(milestones_path):
            with open(milestones_path, 'r', encoding='utf-8') as f:
                data = json.load(f)
                if isinstance(data, dict) and "milestones" in data:
                    return data, None
                elif isinstance(data, list):
                    return {"milestones": data}, None
                return {"milestones": []}, None
        return {"milestones": []}, None
    except Exception as e:
        return None, str(e)

def save_milestones_data(board_dir: str, data: dict):
    """Saves milestones configuration for a specific board into .roadmap/milestones.json."""
    try:
        milestones_path = get_roadmap_file_path(board_dir, 'milestones.json', write_mode=True)
        with open(milestones_path, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=4, ensure_ascii=False)
        return True, None
    except Exception as e:
        return False, str(e)

# Module Hub and Views
@roadmap_bp.route('/')
@roadmap_bp.route('/module.html')
def hub():
    """Global Roadmap Hub listing all boards."""
    import app
    boards = app.BoardManager.get_boards()
    return render_template('roadmap/templates/module.html', boards=boards)

@roadmap_bp.route('/board/<board_dir>')
def board_roadmap(board_dir):
    """Board-specific Roadmap Gantt and Timeline View."""
    import app
    ctx = app.get_board_context(board_dir)
    if not ctx:
        return redirect('/')
    board_visuals, epic_tag_id, tags_map = _get_board_epic_and_tags(board_dir)
    ctx["epic_color"] = board_visuals["epic_color"]
    ctx["dep_assigned_color"] = board_visuals["dep_assigned_color"]
    ctx["dep_target_color"] = board_visuals["dep_target_color"]
    ctx["epic_tag_id"] = epic_tag_id
    ctx["tags_map"] = tags_map
    return render_template('roadmap/templates/roadmap.html', **ctx)

# Module-scoped API endpoints (under /modules/roadmap/api/...)
@roadmap_bp.route('/api/workstreams/<board_dir>', methods=['GET', 'POST'])
def api_workstreams(board_dir):
    if request.method == 'POST':
        data = request.get_json(silent=True) or {}
        success, err = save_workstreams_data(board_dir, data)
        if not success:
            return jsonify(status="error", message=err), 500
        return jsonify(status="ok")
    data, err = load_workstreams_data(board_dir)
    if err:
        return jsonify(status="error", message=err), 500
    return jsonify(data)

@roadmap_bp.route('/api/workstreams/load/<board_dir>', methods=['GET'])
def api_workstreams_load(board_dir):
    data, err = load_workstreams_data(board_dir)
    if err:
        return jsonify(status="error", message=err), 500
    return jsonify(data)

@roadmap_bp.route('/api/workstreams/save/<board_dir>', methods=['POST'])
def api_workstreams_save(board_dir):
    data = request.get_json(silent=True) or {}
    success, err = save_workstreams_data(board_dir, data)
    if not success:
        return jsonify(status="error", message=err), 500
    return jsonify(status="ok")

@roadmap_bp.route('/api/milestones/<board_dir>', methods=['GET', 'POST'])
def api_milestones(board_dir):
    if request.method == 'POST':
        data = request.get_json(silent=True) or {}
        success, err = save_milestones_data(board_dir, data)
        if not success:
            return jsonify(status="error", message=err), 500
        return jsonify(status="success", message="Milestones updated successfully")
    data, err = load_milestones_data(board_dir)
    if err:
        return jsonify(status="error", message=err), 500
    return jsonify(data)

@roadmap_bp.route('/api/milestones/load/<board_dir>', methods=['GET'])
def api_milestones_load(board_dir):
    data, err = load_milestones_data(board_dir)
    if err:
        return jsonify(status="error", message=err), 500
    return jsonify(data)

@roadmap_bp.route('/api/milestones/save/<board_dir>', methods=['POST'])
def api_milestones_save(board_dir):
    data = request.get_json(silent=True) or {}
    success, err = save_milestones_data(board_dir, data)
    if not success:
        return jsonify(status="error", message=err), 500
    return jsonify(status="success", message="Milestones updated successfully")

# Automatically execute migration check on module import
try:
    migrate_all_boards()
except Exception as e:
    print(f"[RoadmapModule] Initial migration failed: {e}")


# ------------------------------------------------------------------
# Effort Estimation (Planning Poker) & 9 Prioritization Frameworks
# ------------------------------------------------------------------
import threading
from datetime import datetime
import frontmatter

_PLANNING_SESSION_LOCK = threading.Lock()
_PLANNING_PRESENCE = {}  # {(board_dir, slug): {user_name: last_seen_epoch}}
_PRESENCE_TTL_SEC = 15


def _touch_presence(board_dir: str, slug: str, user_name: str = "") -> list:
    import time
    now = time.time()
    key = (board_dir, slug)
    bucket = _PLANNING_PRESENCE.setdefault(key, {})
    if user_name:
        bucket[user_name] = now
    stale = [u for u, ts in bucket.items() if now - ts > _PRESENCE_TTL_SEC]
    for u in stale:
        del bucket[u]
    return sorted(bucket.keys())

POKER_FIBONACCI_DECK = ["1", "2", "3", "5", "8", "13", "21", "40", "100", "?", "☕"]
TSHIRT_POINTS_MAP = {
    "XXS": 1,
    "XS": 2,
    "S": 3,
    "M": 5,
    "L": 8,
    "XL": 13,
    "XXL": 40,
    "XXXL": 100,
}

PRIORITIZATION_FRAMEWORKS = [
    {"id": "rice", "name": "RICE Scoring", "pattern": "multi_factor", "desc": "(Reach × Impact × Confidence) / Effort"},
    {"id": "moscow", "name": "MoSCoW Method", "pattern": "bucket", "desc": "Must-have, Should-have, Could-have, Won't-have"},
    {"id": "kano", "name": "Kano Model", "pattern": "bucket", "desc": "Must-be, One-dimensional, Attractive (Delighter), Indifferent, Reverse"},
    {"id": "impact_effort", "name": "Impact–Effort Matrix", "pattern": "matrix_2x2", "desc": "2×2 Value vs. Complexity grid (Quick Wins, Major Projects, Fill-ins, Thankless)"},
    {"id": "dvf", "name": "Desirability, Viability, Feasibility (DVF)", "pattern": "multi_factor", "desc": "Balanced 1–10 scoring across user desirability, business viability, and tech feasibility"},
    {"id": "weighted_scoring", "name": "Weighted Scoring Model", "pattern": "multi_factor", "desc": "Weighted criteria: Strategic Fit (35%), User Value (35%), Revenue/Cost Impact (30%)"},
    {"id": "cost_of_delay", "name": "Cost of Delay (CoD)", "pattern": "multi_factor", "desc": "(Business Value + Time Criticality + Risk Reduction) / Effort"},
    {"id": "product_tree", "name": "Product Tree", "pattern": "bucket", "desc": "Roots (Infrastructure), Trunk (Core), Branches (Growth), Leaves (Delighters)"},
    {"id": "buy_a_feature", "name": "Buy a Feature", "pattern": "budget_game", "desc": "Participants allocate a 100-token budget across backlog items"},
]
VALID_FRAMEWORK_IDS = {fw["id"] for fw in PRIORITIZATION_FRAMEWORKS}


def _slugify_session(name: str) -> str:
    safe = re.sub(r"[^a-zA-Z0-9_-]+", "-", str(name or "").strip()).strip("-")
    return safe or "session"


def _get_sessions_root(board_dir: str, create: bool = True) -> str:
    mod_dir = get_roadmap_data_dir(board_dir, create=create)
    s_root = os.path.join(mod_dir, "sessions")
    if not is_safe_path(mod_dir, s_root):
        raise ValueError("Invalid sessions directory")
    if create:
        os.makedirs(s_root, exist_ok=True)
    return s_root


def _list_planning_sessions(board_dir: str) -> list:
    s_root = _get_sessions_root(board_dir, create=True)
    items = []
    for d in sorted(os.listdir(s_root)):
        sp = os.path.join(s_root, d, "session.json")
        if os.path.isfile(sp) and is_safe_path(s_root, sp):
            try:
                with open(sp, "r", encoding="utf-8") as f:
                    data = json.load(f)
                items.append({
                    "slug": d,
                    "name": data.get("name", d),
                    "session_type": data.get("session_type", "sprint_planning"),
                    "poker_deck": data.get("poker_deck", "fibonacci"),
                    "framework": data.get("framework", "rice"),
                    "owner": data.get("owner", ""),
                    "status": data.get("status", "locked"),
                    "created_at": data.get("created_at", ""),
                    "version": int(data.get("version") or 1),
                })
            except Exception:
                continue
    items.sort(key=lambda x: x.get("created_at", ""))
    return items


def _load_planning_session(board_dir: str, slug: str) -> dict:
    s_root = _get_sessions_root(board_dir, create=True)
    sp = os.path.join(s_root, os.path.basename(slug), "session.json")
    if not is_safe_path(s_root, sp) or not os.path.exists(sp):
        return None
    sess = None
    with open(sp, "r", encoding="utf-8") as f:
        data = json.load(f)
    data.setdefault("poker_votes", {})
    data.setdefault("priority_votes", {})
    data.setdefault("revealed", False)
    data.setdefault("active_card_id", "")
    data.setdefault("weighted_scoring_weights", {"strategic_fit": 35, "user_value": 35, "revenue_cost": 30})
    data["version"] = int(data.get("version") or 1)
    return data


def _get_latest_weighted_scoring(board_dir: str) -> dict:
    """Returns the most recently used Weighted Scoring percentages for this board, or 35/35/30."""
    default_w = {"strategic_fit": 35, "user_value": 35, "revenue_cost": 30}
    sessions = _list_planning_sessions(board_dir)
    for s in reversed(sessions):
        full = _load_planning_session(board_dir, s["slug"])
        w = full.get("weighted_scoring_weights") if full else None
        if isinstance(w, dict):
            try:
                a = int(w.get("strategic_fit", 0))
                b = int(w.get("user_value", 0))
                c = int(w.get("revenue_cost", 0))
                if a >= 0 and b >= 0 and c >= 0 and (a + b + c) == 100:
                    return {"strategic_fit": a, "user_value": b, "revenue_cost": c}
            except (ValueError, TypeError):
                continue
    return default_w


def _save_planning_session(board_dir: str, slug: str, data: dict) -> dict:
    s_root = _get_sessions_root(board_dir, create=True)
    s_dir = os.path.join(s_root, os.path.basename(slug))
    if not is_safe_path(s_root, s_dir):
        raise ValueError("Invalid session path")
    os.makedirs(s_dir, exist_ok=True)
    sp = os.path.join(s_dir, "session.json")
    data["version"] = int(data.get("version") or 1) + 1
    tmp = f"{sp}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    os.replace(tmp, sp)
    return data


_DANGEROUS_TAG_BLOCK_RE = re.compile(
    r'<\s*(script|style|iframe|object|embed|form)\b[^>]*>.*?<\s*/\s*\1\s*>',
    re.IGNORECASE | re.DOTALL,
)
_DANGEROUS_SELF_TAG_RE = re.compile(
    r'<\s*/?\s*(script|style|iframe|object|embed|form|input|button|textarea|select)\b[^>]*>',
    re.IGNORECASE,
)
_EVENT_ATTR_RE = re.compile(
    r'\s+on[a-z]+\s*=\s*(?:"[^"]*"|\'[^\']*\'|[^\s>]+)',
    re.IGNORECASE,
)
_DANGEROUS_URI_ATTR_RE = re.compile(
    r'(\s+(?:href|src)\s*=\s*)(?:"\s*(?:javascript:|vbscript:|data:text/html)[^"]*"|\'\s*(?:javascript:|vbscript:|data:text/html)[^\']*\'|(?:javascript:|vbscript:|data:text/html)[^\s>]*)',
    re.IGNORECASE,
)


def _render_safe_card_html(raw_content: str) -> str:
    """Renders card Markdown/Quill content to sanitized read-only HTML."""
    if not raw_content:
        return ""
    stripped = raw_content.strip()
    html_str = stripped if stripped.startswith('<') else markdown.markdown(raw_content, extensions=['extra', 'sane_lists'])
    html_str = _DANGEROUS_TAG_BLOCK_RE.sub('', html_str)
    html_str = _DANGEROUS_SELF_TAG_RE.sub('', html_str)
    html_str = _EVENT_ATTR_RE.sub('', html_str)
    html_str = _DANGEROUS_URI_ATTR_RE.sub(r'\1"#"', html_str)
    return html_str


def _get_board_epic_and_tags(board_dir: str) -> tuple:
    """Returns (board_visuals, epic_tag_id, tags_map) for a board."""
    board_path = os.path.join(BASE_DIR, board_dir)
    epic_color = ""
    dep_assigned_color = "#3498db"
    dep_target_color = "#e74c3c"
    meta_path = os.path.join(board_path, ".board_metadata.md")
    if not os.path.exists(meta_path):
        meta_path = os.path.join(board_path, ".metadata.md")
    if os.path.exists(meta_path) and is_safe_path(BASE_DIR, meta_path):
        try:
            b_meta = frontmatter.load(meta_path).metadata or {}
            settings = b_meta.get("settings") or {}
            if isinstance(settings, dict):
                epic_color = str(settings.get("epic_color") or "").strip()
                if settings.get("dep_assigned_color"):
                    dep_assigned_color = str(settings.get("dep_assigned_color")).strip()
                if settings.get("dep_target_color"):
                    dep_target_color = str(settings.get("dep_target_color")).strip()
        except Exception:
            pass

    global_path = os.path.join(board_path, "global_tags.json")
    if not os.path.exists(global_path):
        global_path = os.path.join(BASE_DIR, "global_tags.json")
    custom_path = os.path.join(board_path, "custom_tags.json")

    global_cats = []
    if os.path.exists(global_path):
        try:
            with open(global_path, "r", encoding="utf-8") as f:
                global_cats = json.load(f).get("categories", []) or []
        except Exception:
            global_cats = []

    custom_cats = []
    if os.path.exists(custom_path) and is_safe_path(BASE_DIR, custom_path):
        try:
            with open(custom_path, "r", encoding="utf-8") as f:
                custom_cats = json.load(f).get("categories", []) or []
        except Exception:
            custom_cats = []

    custom_by_id = {c.get("id"): c for c in custom_cats if isinstance(c, dict) and c.get("id")}
    merged_cats = []
    seen_ids = set()
    for gc in global_cats:
        if not isinstance(gc, dict) or not gc.get("id"):
            continue
        cid = gc["id"]
        seen_ids.add(cid)
        cc = custom_by_id.get(cid)
        if not cc:
            merged_cats.append(gc)
        else:
            c_tags_by_id = {t.get("id"): t for t in (cc.get("tags") or []) if isinstance(t, dict) and t.get("id")}
            tags = []
            seen_tids = set()
            for gt in (gc.get("tags") or []):
                tid = gt.get("id")
                if not tid:
                    continue
                seen_tids.add(tid)
                ct = c_tags_by_id.get(tid)
                tags.append({**gt, "hidden": bool(ct.get("hidden"))} if ct else gt)
            for ct in (cc.get("tags") or []):
                if ct.get("id") and ct["id"] not in seen_tids:
                    tags.append(ct)
            merged_cats.append({**gc, "hidden": bool(cc.get("hidden")), "tags": tags})
    for cc in custom_cats:
        if isinstance(cc, dict) and cc.get("id") and cc["id"] not in seen_ids:
            merged_cats.append(cc)

    tags_map = {}
    epic_tag_id = ""
    for cat in merged_cats:
        cat_hidden = bool(cat.get("hidden"))
        for t in (cat.get("tags") or []):
            tid = str(t.get("id") or "").strip()
            if not tid:
                continue
            name = str(t.get("name") or "")
            if name == "Epic" and not epic_tag_id:
                epic_tag_id = tid
            tags_map[tid] = {
                "id": tid,
                "name": name,
                "color": str(t.get("color") or "#64748b"),
                "hidden": cat_hidden or bool(t.get("hidden")),
            }

    return {
        "epic_color": epic_color,
        "dep_assigned_color": dep_assigned_color,
        "dep_target_color": dep_target_color,
    }, epic_tag_id, tags_map


def _read_frontmatter_only(fp: str) -> dict:
    """Reads only YAML frontmatter from a .md card file without loading large body/base64 images."""
    try:
        with open(fp, "r", encoding="utf-8") as f:
            first_line = f.readline()
            if first_line.strip() != "---":
                f.seek(0)
                return dict(frontmatter.load(fp).metadata or {})
            fm_lines = []
            for line in f:
                if line.strip() == "---":
                    break
                fm_lines.append(line)
            parsed = yaml.safe_load("".join(fm_lines))
            return dict(parsed) if isinstance(parsed, dict) else {}
    except Exception:
        post = frontmatter.load(fp)
        return dict(post.metadata or {})


def _build_card_summary(meta: dict, list_dir: str, list_title: str, list_order: int, filename: str) -> dict:
    p_meta = dict(meta.get("planning", {})) if isinstance(meta.get("planning"), dict) else {}
    cid = str(meta.get("id") or filename.rsplit("-", 1)[-1].replace(".md", "")).strip()
    return {
        "id": cid,
        "filename": filename,
        "list_dir": list_dir,
        "list_title": list_title,
        "list_order": list_order,
        "order": int(meta.get("order", 0) or 0),
        "title": meta.get("title", filename.rsplit("-", 1)[0]),
        "labels": [str(x) for x in (meta.get("labels") or []) if x],
        "depends_on": [str(x).strip() for x in (meta.get("depends_on") or []) if x],
        "start_date": str(meta.get("start_date") or ""),
        "deadline": str(meta.get("deadline") or ""),
        "progress": str(meta.get("progress") if meta.get("progress") is not None else "0"),
        "planning": {
            "effort_points": p_meta.get("effort_points", ""),
            "effort_tshirt": p_meta.get("effort_tshirt", ""),
            "priority_score": p_meta.get("priority_score", ""),
            "priority_framework": p_meta.get("priority_framework", ""),
            "priority_label": p_meta.get("priority_label", ""),
            "priority_reason": p_meta.get("priority_reason", ""),
        }
    }


def _collect_planning_cards(board_dir: str) -> list:
    board_path = os.path.join(BASE_DIR, board_dir)
    if not is_safe_path(BASE_DIR, board_path) or not os.path.isdir(board_path):
        return []
    excluded = {"assets", ".archive"}
    cards = []
    for d in sorted(os.listdir(board_path)):
        lp = os.path.join(board_path, d)
        if not os.path.isdir(lp) or d.startswith(".") or d in excluded:
            continue
        l_meta_path = os.path.join(lp, ".list_metadata.md")
        l_meta = frontmatter.load(l_meta_path).metadata if os.path.exists(l_meta_path) else {}
        list_title = l_meta.get("title", d.rsplit("-", 1)[0])
        list_order = int(l_meta.get("order", 0) or 0)
        for f in sorted(os.listdir(lp)):
            if not f.endswith(".md") or f.startswith("."):
                continue
            fp = os.path.join(lp, f)
            if not is_safe_path(board_path, fp):
                continue
            try:
                meta = _read_frontmatter_only(fp)
                cards.append(_build_card_summary(meta, d, list_title, list_order, f))
            except Exception as e:
                print(f"Error reading planning card {fp}: {e}")
    cards.sort(key=lambda c: (c["list_order"], c["order"], c["title"]))
    return cards


def _find_board_card_path(board_dir: str, card_id: str):
    board_path = os.path.join(BASE_DIR, board_dir)
    if not is_safe_path(BASE_DIR, board_path) or not os.path.isdir(board_path):
        return None
    target_id = str(card_id or "").strip()
    excluded = {"assets", ".archive"}
    for d in os.listdir(board_path):
        lp = os.path.join(board_path, d)
        if not os.path.isdir(lp) or d.startswith(".") or d in excluded:
            continue
        for f in os.listdir(lp):
            if not f.endswith(".md") or f.startswith("."):
                continue
            fp = os.path.join(lp, f)
            if not is_safe_path(board_path, fp):
                continue
            try:
                post = frontmatter.load(fp)
                cid = str((post.metadata or {}).get("id") or f.rsplit("-", 1)[-1].replace(".md", "")).strip()
                if cid == target_id:
                    return fp
            except Exception:
                continue
    return None


@roadmap_bp.route('/estimation/<board_dir>')
def effort_estimation_view(board_dir):
    board_path = os.path.join(BASE_DIR, board_dir)
    if not is_safe_path(BASE_DIR, board_path) or not os.path.isdir(board_path):
        abort(404)
    board_name = board_dir.rsplit("-", 1)[0]
    with _PLANNING_SESSION_LOCK:
        sessions = _list_planning_sessions(board_dir)
        active_session = _load_planning_session(board_dir, sessions[-1]["slug"]) if sessions else None
        latest_weights = _get_latest_weighted_scoring(board_dir)
    cards = _collect_planning_cards(board_dir)
    board_visuals, epic_tag_id, tags_map = _get_board_epic_and_tags(board_dir)
    active_card_html = ""
    active_cid = str((active_session or {}).get("active_card_id") or "").strip()
    if active_cid:
        fp = _find_board_card_path(board_dir, active_cid)
        if fp:
            try:
                active_card_html = _render_safe_card_html(frontmatter.load(fp).content or "")
            except Exception:
                active_card_html = ""
    return render_template(
        'effort_estimation.html',
        board_dir=board_dir,
        board_name=f"{board_name} — Sprint Planning",
        cards=cards,
        active_card_id=active_cid,
        active_card_html=active_card_html,
        sessions=sessions,
        active_session=active_session,
        frameworks=PRIORITIZATION_FRAMEWORKS,
        tshirt_map=TSHIRT_POINTS_MAP,
        fibonacci_deck=POKER_FIBONACCI_DECK,
        latest_weights=latest_weights,
        epic_color=board_visuals["epic_color"],
        dep_assigned_color=board_visuals["dep_assigned_color"],
        dep_target_color=board_visuals["dep_target_color"],
        epic_tag_id=epic_tag_id,
        tags_map=tags_map,
    )


@roadmap_bp.route('/api/planning-sessions/<board_dir>/list', methods=['GET'])
def api_list_planning_sessions(board_dir):
    with _PLANNING_SESSION_LOCK:
        sessions = _list_planning_sessions(board_dir)
    return jsonify(status="ok", sessions=sessions)


@roadmap_bp.route('/api/planning-sessions/<board_dir>/create', methods=['POST'])
def api_create_planning_session(board_dir):
    data = request.get_json(force=True) or {}
    name = str(data.get("name") or "").strip()
    owner = str(data.get("owner") or "").strip()
    session_type = str(data.get("session_type") or "sprint_planning").strip()
    poker_deck = str(data.get("poker_deck") or ("tshirt" if session_type == "roadmap_planning" else "fibonacci")).strip()
    framework = str(data.get("framework") or "rice").strip()

    if not name or not owner:
        return jsonify(status="error", message="Session name and owner are required"), 400
    if framework not in VALID_FRAMEWORK_IDS:
        framework = "rice"
    if poker_deck not in ("fibonacci", "tshirt"):
        poker_deck = "fibonacci"

    slug = _slugify_session(name)
    with _PLANNING_SESSION_LOCK:
        existing = _load_planning_session(board_dir, slug)
        if existing is not None:
            return jsonify(status="error", message=f"Session '{name}' already exists"), 409
        raw_w = data.get("weighted_scoring_weights")
        if isinstance(raw_w, dict):
            try:
                wa = int(raw_w.get("strategic_fit", 0))
                wb = int(raw_w.get("user_value", 0))
                wc = int(raw_w.get("revenue_cost", 0))
                if wa < 0 or wb < 0 or wc < 0 or (wa + wb + wc) != 100:
                    return jsonify(status="error", message="Weighted Scoring percentages must sum to 100%"), 400
                ws_weights = {"strategic_fit": wa, "user_value": wb, "revenue_cost": wc}
            except (ValueError, TypeError):
                return jsonify(status="error", message="Invalid weight percentages"), 400
        else:
            ws_weights = _get_latest_weighted_scoring(board_dir)
        sess = {
            "slug": slug,
            "name": name,
            "session_type": session_type,
            "poker_deck": poker_deck,
            "framework": framework,
            "weighted_scoring_weights": ws_weights,
            "owner": owner,
            "status": "locked",
            "active_mode": "poker",
            "active_card_id": "",
            "revealed": False,
            "poker_votes": {},
            "priority_votes": {},
            "created_at": datetime.utcnow().isoformat() + "Z",
            "version": 0,
        }
        sess = _save_planning_session(board_dir, slug, sess)
        sessions = _list_planning_sessions(board_dir)
    return jsonify(status="ok", session=sess, sessions=sessions)


@roadmap_bp.route('/api/planning-sessions/<board_dir>/card-body/<card_id>', methods=['GET'])
def api_get_planning_card_body(board_dir, card_id):
    fp = _find_board_card_path(board_dir, card_id)
    if not fp:
        return jsonify(status="error", message="Card not found"), 404
    try:
        post = frontmatter.load(fp)
        return jsonify(status="ok", card_id=card_id, html=_render_safe_card_html(post.content or ""))
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500


@roadmap_bp.route('/api/planning-sessions/<board_dir>/<slug>/state', methods=['GET'])
def api_get_planning_session_state(board_dir, slug):
    client_version = request.args.get("version", type=int)
    client_count = request.args.get("session_count", type=int)
    client_cards_version = request.args.get("cards_version", type=int)
    user_name = str(request.args.get("user_name") or "").strip()
    with _PLANNING_SESSION_LOCK:
        participants = _touch_presence(board_dir, slug, user_name)
        sessions = _list_planning_sessions(board_dir)
        sess = _load_planning_session(board_dir, slug)
    if not sess:
        return jsonify(status="error", message="Session not found"), 404
    if client_version is not None and client_version == sess.get("version") and (client_count is None or client_count == len(sessions)):
        return jsonify(status="ok", unchanged=True, version=sess.get("version"), participants=participants)
    sess_cards_ver = int(sess.get("cards_version") or 0)
    cards = _collect_planning_cards(board_dir) if (client_cards_version is None or client_cards_version != sess_cards_ver) else None
    return jsonify(status="ok", unchanged=False, session=sess, sessions=sessions, cards=cards, participants=participants)


@roadmap_bp.route('/api/planning-sessions/<board_dir>/<slug>/launch', methods=['POST'])
def api_launch_planning_session(board_dir, slug):
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    if not user_name:
        return jsonify(status="error", message="User name required"), 400
    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message=f"Only {sess['owner']} can launch this session"), 403
        sess["owner"] = user_name
        sess["status"] = "launched"
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)
    if wa < 0 or wb < 0 or wc < 0 or (wa + wb + wc) != 100:
        return jsonify(status="error", message="Weights must be non-negative and sum to 100%"), 400

    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can update weights"), 403
        sess["weighted_scoring_weights"] = {"strategic_fit": wa, "user_value": wb, "revenue_cost": wc}
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)
    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can switch mode"), 403
        sess["active_mode"] = mode
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)
    if wa < 0 or wb < 0 or wc < 0 or (wa + wb + wc) != 100:
        return jsonify(status="error", message="Weights must be non-negative and sum to 100%"), 400

    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can update weights"), 403
        sess["weighted_scoring_weights"] = {"strategic_fit": wa, "user_value": wb, "revenue_cost": wc}
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)


@roadmap_bp.route('/api/planning-sessions/<board_dir>/<slug>/lock', methods=['POST'])
def api_lock_planning_session(board_dir, slug):
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message=f"Only {sess['owner']} can lock this session"), 403
        sess["status"] = "locked"
        sess["active_card_id"] = ""
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)
    if wa < 0 or wb < 0 or wc < 0 or (wa + wb + wc) != 100:
        return jsonify(status="error", message="Weights must be non-negative and sum to 100%"), 400

    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can update weights"), 403
        sess["weighted_scoring_weights"] = {"strategic_fit": wa, "user_value": wb, "revenue_cost": wc}
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)
    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can switch mode"), 403
        sess["active_mode"] = mode
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)
    if wa < 0 or wb < 0 or wc < 0 or (wa + wb + wc) != 100:
        return jsonify(status="error", message="Weights must be non-negative and sum to 100%"), 400

    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can update weights"), 403
        sess["weighted_scoring_weights"] = {"strategic_fit": wa, "user_value": wb, "revenue_cost": wc}
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)


@roadmap_bp.route('/api/planning-sessions/<board_dir>/<slug>/highlight', methods=['POST'])
def api_highlight_planning_card(board_dir, slug):
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    card_id = str(data.get("card_id") or "").strip()
    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can select cards"), 403
        if sess.get("active_card_id") != card_id:
            sess["active_card_id"] = card_id
            sess["revealed"] = False
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)
    if wa < 0 or wb < 0 or wc < 0 or (wa + wb + wc) != 100:
        return jsonify(status="error", message="Weights must be non-negative and sum to 100%"), 400

    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can update weights"), 403
        sess["weighted_scoring_weights"] = {"strategic_fit": wa, "user_value": wb, "revenue_cost": wc}
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)
    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can switch mode"), 403
        sess["active_mode"] = mode
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)
    if wa < 0 or wb < 0 or wc < 0 or (wa + wb + wc) != 100:
        return jsonify(status="error", message="Weights must be non-negative and sum to 100%"), 400

    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can update weights"), 403
        sess["weighted_scoring_weights"] = {"strategic_fit": wa, "user_value": wb, "revenue_cost": wc}
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)


@roadmap_bp.route('/api/planning-sessions/<board_dir>/<slug>/poker/vote', methods=['POST'])
def api_poker_vote(board_dir, slug):
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    card_id = str(data.get("card_id") or "").strip()
    value = str(data.get("value") or "").strip()
    if not user_name or not card_id or not value:
        return jsonify(status="error", message="Missing vote parameters"), 400
    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        pv = sess.setdefault("poker_votes", {})
        cv = pv.setdefault(card_id, {})
        cv[user_name] = {"value": value, "updated_at": datetime.utcnow().isoformat() + "Z"}
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)
    if wa < 0 or wb < 0 or wc < 0 or (wa + wb + wc) != 100:
        return jsonify(status="error", message="Weights must be non-negative and sum to 100%"), 400

    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can update weights"), 403
        sess["weighted_scoring_weights"] = {"strategic_fit": wa, "user_value": wb, "revenue_cost": wc}
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)
    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can switch mode"), 403
        sess["active_mode"] = mode
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)
    if wa < 0 or wb < 0 or wc < 0 or (wa + wb + wc) != 100:
        return jsonify(status="error", message="Weights must be non-negative and sum to 100%"), 400

    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can update weights"), 403
        sess["weighted_scoring_weights"] = {"strategic_fit": wa, "user_value": wb, "revenue_cost": wc}
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)


@roadmap_bp.route('/api/planning-sessions/<board_dir>/<slug>/poker/reveal', methods=['POST'])
def api_poker_reveal(board_dir, slug):
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    redeal = bool(data.get("redeal", False))
    card_id = str(data.get("card_id") or "").strip()
    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can reveal or redeal"), 403
        if redeal:
            sess["revealed"] = False
            if card_id and card_id in sess.get("poker_votes", {}):
                sess["poker_votes"][card_id] = {}
        else:
            sess["revealed"] = True
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)
    if wa < 0 or wb < 0 or wc < 0 or (wa + wb + wc) != 100:
        return jsonify(status="error", message="Weights must be non-negative and sum to 100%"), 400

    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can update weights"), 403
        sess["weighted_scoring_weights"] = {"strategic_fit": wa, "user_value": wb, "revenue_cost": wc}
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)
    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can switch mode"), 403
        sess["active_mode"] = mode
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)
    if wa < 0 or wb < 0 or wc < 0 or (wa + wb + wc) != 100:
        return jsonify(status="error", message="Weights must be non-negative and sum to 100%"), 400

    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can update weights"), 403
        sess["weighted_scoring_weights"] = {"strategic_fit": wa, "user_value": wb, "revenue_cost": wc}
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)


@roadmap_bp.route('/api/planning-sessions/<board_dir>/<slug>/poker/accept', methods=['POST'])
def api_poker_accept(board_dir, slug):
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    card_id = str(data.get("card_id") or "").strip()
    effort_raw = str(data.get("effort_value") or "").strip()
    if not card_id or not effort_raw:
        return jsonify(status="error", message="Missing card_id or effort_value"), 400

    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can accept estimates"), 403

        fp = _find_board_card_path(board_dir, card_id)
        if not fp:
            return jsonify(status="error", message="Card not found"), 404

        post = frontmatter.load(fp)
        p_meta = dict(post.metadata.get("planning", {})) if isinstance(post.metadata.get("planning"), dict) else {}
        upper_val = effort_raw.upper()
        if upper_val in TSHIRT_POINTS_MAP:
            p_meta["effort_tshirt"] = upper_val
            p_meta["effort_points"] = TSHIRT_POINTS_MAP[upper_val]
        else:
            try:
                num_val = 0.5 if effort_raw == "½" else float(effort_raw)
                p_meta["effort_points"] = int(num_val) if num_val.is_integer() else round(num_val, 2)
            except (ValueError, TypeError):
                return jsonify(status="error", message="Invalid numeric effort value"), 400
            p_meta["effort_tshirt"] = ""
        post.metadata["planning"] = p_meta
        with open(fp, "w", encoding="utf-8") as f:
            frontmatter.dump(post, f, sort_keys=False)

        sess["cards_version"] = int(sess.get("cards_version") or 0) + 1
        sess = _save_planning_session(board_dir, slug, sess)
    list_dir = os.path.basename(os.path.dirname(fp))
    l_meta_path = os.path.join(os.path.dirname(fp), ".list_metadata.md")
    l_meta = _read_frontmatter_only(l_meta_path) if os.path.exists(l_meta_path) else {}
    updated_card = _build_card_summary(
        dict(post.metadata or {}),
        list_dir,
        l_meta.get("title", list_dir.rsplit("-", 1)[0]),
        int(l_meta.get("order", 0) or 0),
        os.path.basename(fp),
    )
    return jsonify(status="ok", session=sess, card=updated_card)


@roadmap_bp.route('/api/planning-sessions/<board_dir>/<slug>/priority/vote', methods=['POST'])
def api_priority_vote(board_dir, slug):
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    card_id = str(data.get("card_id") or "").strip()
    vote_data = data.get("vote_data") or {}
    try:
        score = max(0.0, min(100.0, round(float(data.get("normalized_score") or 0), 1)))
    except (ValueError, TypeError):
        score = 0.0
    label = str(data.get("label") or "").strip()
    reason = str(data.get("reason") or "").strip()

    if not user_name or not card_id:
        return jsonify(status="error", message="Missing vote parameters"), 400

    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        pv = sess.setdefault("priority_votes", {})
        if sess.get("framework") == "buy_a_feature":
            req_tokens = int(vote_data.get("tokens", 0) or 0)
            if req_tokens < 0:
                return jsonify(status="error", message="Tokens cannot be negative"), 400
            spent_other = sum(
                int((voters.get(user_name, {}).get("data") or {}).get("tokens", 0) or 0)
                for cid, voters in pv.items() if cid != card_id
            )
            if spent_other + req_tokens > 100:
                return jsonify(status="error", message=f"Exceeds 100-token budget (remaining: {max(0, 100 - spent_other)})"), 400
        cv = pv.setdefault(card_id, {})
        cv[user_name] = {
            "score": score,
            "label": label,
            "reason": reason,
            "data": vote_data,
            "updated_at": datetime.utcnow().isoformat() + "Z",
        }
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)
    if wa < 0 or wb < 0 or wc < 0 or (wa + wb + wc) != 100:
        return jsonify(status="error", message="Weights must be non-negative and sum to 100%"), 400

    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can update weights"), 403
        sess["weighted_scoring_weights"] = {"strategic_fit": wa, "user_value": wb, "revenue_cost": wc}
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)


@roadmap_bp.route('/api/planning-sessions/<board_dir>/<slug>/mode', methods=['POST'])
def api_set_planning_mode(board_dir, slug):
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    mode = str(data.get("mode") or "").strip().lower()
    if mode not in ("poker", "priority"):
        return jsonify(status="error", message="Invalid mode"), 400
    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can switch mode"), 403
        sess["active_mode"] = mode
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)


@roadmap_bp.route('/api/planning-sessions/<board_dir>/<slug>/weights', methods=['POST'])
def api_set_weighted_scoring_weights(board_dir, slug):
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    try:
        wa = int(data.get("strategic_fit", 0))
        wb = int(data.get("user_value", 0))
        wc = int(data.get("revenue_cost", 0))
    except (ValueError, TypeError):
        return jsonify(status="error", message="Invalid weight values"), 400
    if wa < 0 or wb < 0 or wc < 0 or (wa + wb + wc) != 100:
        return jsonify(status="error", message="Weights must be non-negative and sum to 100%"), 400

    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can update weights"), 403
        sess["weighted_scoring_weights"] = {"strategic_fit": wa, "user_value": wb, "revenue_cost": wc}
        sess = _save_planning_session(board_dir, slug, sess)
    return jsonify(status="ok", session=sess)


@roadmap_bp.route('/api/planning-sessions/<board_dir>/<slug>/priority/finalize', methods=['POST'])
def api_priority_finalize(board_dir, slug):
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    card_id = str(data.get("card_id") or "").strip()
    try:
        score = max(0.0, min(100.0, round(float(data.get("priority_score") or 0), 1)))
    except (ValueError, TypeError):
        score = 0.0
    framework = str(data.get("framework") or "").strip()
    label = str(data.get("label") or "").strip()
    reason = str(data.get("reason") or "").strip()

    if not card_id:
        return jsonify(status="error", message="Missing card_id"), 400

    with _PLANNING_SESSION_LOCK:
        sess = _load_planning_session(board_dir, slug)
        if not sess:
            return jsonify(status="error", message="Session not found"), 404
        if sess.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if sess.get("owner") and sess["owner"] != user_name:
            return jsonify(status="error", message="Only the session owner can finalize priority"), 403

        fp = _find_board_card_path(board_dir, card_id)
        if not fp:
            return jsonify(status="error", message="Card not found"), 404

        post = frontmatter.load(fp)
        p_meta = dict(post.metadata.get("planning", {})) if isinstance(post.metadata.get("planning"), dict) else {}
        p_meta["priority_score"] = score
        p_meta["priority_framework"] = framework or sess.get("framework", "rice")
        p_meta["priority_label"] = label
        p_meta["priority_reason"] = reason
        post.metadata["planning"] = p_meta
        with open(fp, "w", encoding="utf-8") as f:
            frontmatter.dump(post, f, sort_keys=False)

        sess["cards_version"] = int(sess.get("cards_version") or 0) + 1
        sess = _save_planning_session(board_dir, slug, sess)
    list_dir = os.path.basename(os.path.dirname(fp))
    l_meta_path = os.path.join(os.path.dirname(fp), ".list_metadata.md")
    l_meta = _read_frontmatter_only(l_meta_path) if os.path.exists(l_meta_path) else {}
    updated_card = _build_card_summary(
        dict(post.metadata or {}),
        list_dir,
        l_meta.get("title", list_dir.rsplit("-", 1)[0]),
        int(l_meta.get("order", 0) or 0),
        os.path.basename(fp),
    )
    return jsonify(status="ok", session=sess, card=updated_card)
