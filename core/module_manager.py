import os
import json
import hashlib
import time
import shutil
import re
import importlib.util
from flask import Blueprint, send_from_directory, abort

MODULES_DIR = os.path.abspath("modules")
REGISTRY_FILE = os.path.join(MODULES_DIR, "modules.json")
BASE_DIR = os.path.abspath("Boards")

_scan_cache = {
    'timestamp': 0,
    'data': {}
}
SCAN_CACHE_TTL = 5  # seconds

def is_safe_path(base_dir: str, path: str) -> bool:
    """Verifies that path stays strictly within base_dir to prevent path traversal."""
    resolved_base = os.path.abspath(base_dir)
    resolved_target = os.path.abspath(path)
    return os.path.commonpath([resolved_base]) == os.path.commonpath([resolved_base, resolved_target])

def sanitize_ui_extensions(ui_extensions: dict) -> dict:
    """Sanitizes manifest UI extensions against path traversal and dangerous script protocols."""
    if not isinstance(ui_extensions, dict):
        return {}

    sanitized = {}

    # Sanitize script URLs
    scripts = []
    for s in ui_extensions.get("scripts", []):
        if isinstance(s, str) and not any(p in s.lower() for p in ["javascript:", "data:", "vbscript:", ".."]):
            scripts.append(s)
    sanitized["scripts"] = scripts

    # Sanitize style URLs
    styles = []
    for s in ui_extensions.get("styles", []):
        if isinstance(s, str) and not any(p in s.lower() for p in ["javascript:", "data:", "vbscript:", ".."]):
            styles.append(s)
    sanitized["styles"] = styles

    # Sanitize template paths (must not contain ..)
    modals = []
    for m in ui_extensions.get("modals", []):
        if isinstance(m, str) and ".." not in m:
            modals.append(m)
    sanitized["modals"] = modals

    card_props = []
    for cp in ui_extensions.get("card_properties", []):
        if isinstance(cp, str) and ".." not in cp:
            card_props.append(cp)
    sanitized["card_properties"] = card_props

    # Sanitize buttons
    buttons = []
    for b in ui_extensions.get("buttons", []):
        if not isinstance(b, dict):
            continue
        btn = dict(b)
        if btn.get("action_type") == "link":
            url = btn.get("url_template", "")
            if not isinstance(url, str) or any(p in url.lower() for p in ["javascript:", "data:", "vbscript:"]):
                continue
        elif btn.get("action_type") == "modal":
            target_id = btn.get("target_modal_id", "")
            if not isinstance(target_id, str) or not re.match(r'^[a-zA-Z0-9_\-]+$', target_id):
                continue
        buttons.append(btn)
    sanitized["buttons"] = buttons

    return sanitized

def ensure_modules_dir():
    """Ensures the /modules directory exists."""
    if not os.path.exists(MODULES_DIR):
        os.makedirs(MODULES_DIR, exist_ok=True)

def load_modules_registry():
    """Reads modules.json safely or returns an empty registry."""
    ensure_modules_dir()
    if not os.path.exists(REGISTRY_FILE):
        return {"last_scanned": "", "modules": {}}
    try:
        with open(REGISTRY_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        print(f"[ModuleManager] Failed to read {REGISTRY_FILE}: {e}")
        return {"last_scanned": "", "modules": {}}

def save_modules_registry(registry):
    """Saves modules.json atomically."""
    ensure_modules_dir()
    temp_file = REGISTRY_FILE + ".tmp"
    try:
        with open(temp_file, "w", encoding="utf-8") as f:
            json.dump(registry, f, indent=2, ensure_ascii=False)
        if os.path.exists(REGISTRY_FILE):
            os.replace(temp_file, REGISTRY_FILE)
        else:
            os.rename(temp_file, REGISTRY_FILE)
    except Exception as e:
        print(f"[ModuleManager] Failed to write {REGISTRY_FILE}: {e}")
        if os.path.exists(temp_file):
            try:
                os.remove(temp_file)
            except Exception:
                pass

def calculate_manifest_hash(manifest_path):
    """Calculates SHA-256 hash of a module.json file."""
    try:
        with open(manifest_path, "rb") as f:
            return hashlib.sha256(f.read()).hexdigest()
    except Exception:
        return None

def scan_modules(force=False):
    """
    Scans /modules directory for valid modules.
    Throttled by 5-second in-memory cache to prevent Windows file-locking.
    """
    now = time.time()
    if not force and (now - _scan_cache['timestamp'] < SCAN_CACHE_TTL) and _scan_cache['data']:
        return _scan_cache['data']

    ensure_modules_dir()
    registry = load_modules_registry()
    stored_modules = registry.get("modules", {})
    discovered_ids = set()

    # Scan directory
    for item in os.listdir(MODULES_DIR):
        item_path = os.path.join(MODULES_DIR, item)
        if not os.path.isdir(item_path) or item.startswith(".") or item == "__pycache__":
            continue

        manifest_path = os.path.join(item_path, "module.json")
        if not os.path.isfile(manifest_path):
            continue

        discovered_ids.add(item)
        file_hash = calculate_manifest_hash(manifest_path)

        try:
            with open(manifest_path, "r", encoding="utf-8") as f:
                manifest_data = json.load(f)
        except Exception as e:
            print(f"[ModuleManager] Error parsing {manifest_path}: {e}")
            continue

        module_id = manifest_data.get("id", item)
        is_active = False

        if module_id in stored_modules:
            existing = stored_modules[module_id]
            is_active = existing.get("is_active", False)
            if existing.get("manifest_hash") == file_hash and not force:
                continue

        stored_modules[module_id] = {
            "id": module_id,
            "name": manifest_data.get("name", module_id),
            "description": manifest_data.get("description", ""),
            "icon": manifest_data.get("icon", ""),
            "button_text": manifest_data.get("button_text", "Open"),
            "target_url": manifest_data.get("target_url", f"/modules/{module_id}/module.html"),
            "scope": manifest_data.get("scope", "global"),
            "version": manifest_data.get("version", "1.0.0"),
            "author": manifest_data.get("author", ""),
            "is_active": is_active,
            "manifest_hash": file_hash,
            "folder_path": f"modules/{item}",
            "ui_extensions": sanitize_ui_extensions(manifest_data.get("ui_extensions", {})),
            "dependencies": manifest_data.get("dependencies", []),
            "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        }
        if "created_at" not in stored_modules[module_id]:
            stored_modules[module_id]["created_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

    # Prune modules removed from disk
    removed_ids = [m_id for m_id in stored_modules if m_id not in discovered_ids]
    for m_id in removed_ids:
        del stored_modules[m_id]

    registry["last_scanned"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    registry["modules"] = stored_modules
    save_modules_registry(registry)

    _scan_cache['timestamp'] = now
    _scan_cache['data'] = list(stored_modules.values())
    return _scan_cache['data']

def get_active_module_ui():
    """
    Compiles active UI extensions across all active modules.
    Returns categorized slots, scripts, styles, and modals.
    """
    registry = load_modules_registry()
    modules = registry.get("modules", {})
    
    slots = {
        'board_header_actions': [],
        'board_menu': []
    }
    scripts = []
    styles = []
    modals = []
    card_properties = []

    for mod_id, mod in modules.items():
        if not mod.get("is_active", False):
            continue
        ext = mod.get("ui_extensions", {})
        
        # Buttons
        for btn in ext.get("buttons", []):
            slot_name = btn.get("slot")
            if slot_name in slots:
                btn_copy = dict(btn)
                btn_copy["module_id"] = mod_id
                slots[slot_name].append(btn_copy)
                
        # Assets, Modals & Card Properties
        scripts.extend(ext.get("scripts", []))
        styles.extend(ext.get("styles", []))
        modals.extend(ext.get("modals", []))
        card_properties.extend(ext.get("card_properties", []))

    # Sort buttons by defined order
    for slot_name in slots:
        slots[slot_name].sort(key=lambda b: b.get("order", 99))

    return {
        "slots": slots,
        "scripts": list(dict.fromkeys(scripts)),
        "styles": list(dict.fromkeys(styles)),
        "modals": list(dict.fromkeys(modals)),
        "card_properties": list(dict.fromkeys(card_properties))
    }

def register_blueprint_for_module(flask_app, module_id):
    """Dynamically imports and registers a module's Flask blueprint."""
    module_folder = os.path.join(MODULES_DIR, module_id)
    blueprint_file = os.path.join(module_folder, "module.py")

    if not os.path.isfile(blueprint_file):
        return False

    try:
        spec = importlib.util.spec_from_file_location(f"openboard_module_{module_id}", blueprint_file)
        mod_pkg = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod_pkg)

        # Look for blueprint instance
        bp = None
        expected_bp_name = f"{module_id}_bp"
        if hasattr(mod_pkg, expected_bp_name) and isinstance(getattr(mod_pkg, expected_bp_name), Blueprint):
            bp = getattr(mod_pkg, expected_bp_name)
        else:
            for attr in dir(mod_pkg):
                val = getattr(mod_pkg, attr)
                if isinstance(val, Blueprint):
                    bp = val
                    break

        if bp and bp.name not in flask_app.blueprints:
            if not bp.root_path or os.path.abspath(bp.root_path) == os.path.abspath('.'):
                bp.root_path = os.path.abspath(module_folder)
            flask_app.register_blueprint(bp, url_prefix=f"/modules/{module_id}")
            print(f"[ModuleManager] Registered blueprint for module '{module_id}' under /modules/{module_id}")
            return True
    except Exception as e:
        print(f"[ModuleManager] Failed to register blueprint for '{module_id}': {e}")
    return False

def register_active_blueprints(flask_app):
    """
    Discovers all modules and registers their Flask blueprints at startup
    (before the first request), gating access at runtime by `is_active` so
    modules can be activated or deactivated without restarting the server.
    """
    from flask import request
    discovered = scan_modules(force=True)
    for mod in discovered:
        mod_id = mod.get("id")
        if mod_id:
            register_blueprint_for_module(flask_app, mod_id)

    @flask_app.before_request
    def _enforce_module_active_state():
        path = request.path or ""
        if not path.startswith("/modules/"):
            return None
        parts = path.split("/")
        if len(parts) < 3 or not parts[2]:
            return None
        mod_id = parts[2]
        registry = load_modules_registry()
        mod_info = registry.get("modules", {}).get(mod_id)
        if not mod_info or not mod_info.get("is_active", False):
            abort(404)
        return None

def toggle_module(flask_app, module_id, is_active, drop_data=False):
    """
    Activates or deactivates a module.
    If deactivating with drop_data=True, permanently removes /Boards/*/.<module_id>
    """
    if not re.match(r'^[a-zA-Z0-9_]+$', module_id):
        return False, "Invalid module ID."

    registry = load_modules_registry()
    modules = registry.get("modules", {})

    if module_id not in modules:
        return False, f"Module '{module_id}' not found."

    target_module = modules[module_id]

    if is_active:
        # Check dependencies
        deps = target_module.get("dependencies", [])
        for dep_id in deps:
            if dep_id not in modules or not modules[dep_id].get("is_active", False):
                dep_name = modules.get(dep_id, {}).get("name", dep_id)
                return False, f"Prerequisite required: Module '{dep_name}' must be active."

        # Register blueprint
        register_blueprint_for_module(flask_app, module_id)
        target_module["is_active"] = True
        save_modules_registry(registry)
        _scan_cache['timestamp'] = 0  # Invalidate scan cache
        return True, f"Module '{target_module.get('name', module_id)}' activated successfully."

    else:
        target_module["is_active"] = False
        save_modules_registry(registry)
        _scan_cache['timestamp'] = 0  # Invalidate scan cache

        # Handle data purge if requested
        if drop_data:
            purged_count = 0
            if os.path.exists(BASE_DIR):
                for board in os.listdir(BASE_DIR):
                    board_dir = os.path.join(BASE_DIR, board)
                    if os.path.isdir(board_dir):
                        mod_data_dir = os.path.join(board_dir, f".{module_id}")
                        if is_safe_path(board_dir, mod_data_dir) and os.path.isdir(mod_data_dir):
                            try:
                                shutil.rmtree(mod_data_dir)
                                purged_count += 1
                            except Exception as e:
                                print(f"[ModuleManager] Failed to remove {mod_data_dir}: {e}")
            return True, f"Module deactivated and purged from {purged_count} board(s)."

        return True, "Module deactivated (data preserved)."
