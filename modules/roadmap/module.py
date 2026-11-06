import os
import json
import re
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
