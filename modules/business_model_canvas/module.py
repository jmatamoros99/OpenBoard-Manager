import os
import re
import json
import uuid
import frontmatter
from flask import Blueprint, render_template, redirect, url_for, abort

MODULE_DIR = os.path.abspath(os.path.dirname(__file__))
TEMPLATE_FILE = os.path.join(MODULE_DIR, "template.json")
BASE_DIR = os.path.abspath("Boards")
MODULE_ID = "business_model_canvas"

business_model_canvas_bp = Blueprint(
    'business_model_canvas',
    __name__,
    root_path=MODULE_DIR
)


def is_safe_path(base_dir: str, path: str) -> bool:
    """Confines path to base_dir to prevent path traversal."""
    resolved_base = os.path.abspath(base_dir)
    resolved_target = os.path.abspath(path)
    return os.path.commonpath([resolved_base]) == os.path.commonpath([resolved_base, resolved_target])


def _slugify(name: str) -> str:
    safe = str(name).replace(" ", "-")
    return "".join(c if c.isalnum() or c == "-" else "_" for c in safe).strip("_") or "list"


def seed_business_model_canvas(canvas_dir: str, parent_name: str):
    """Dynamically creates .business_model_canvas/ with .board_metadata.md, lists, and starter cards."""
    os.makedirs(canvas_dir, exist_ok=True)
    with open(TEMPLATE_FILE, "r", encoding="utf-8") as f:
        tpl = json.load(f)

    board_meta = dict(tpl.get("board_meta", {}))
    board_meta["id"] = uuid.uuid4().hex[:4]
    board_meta["display_name"] = f"{parent_name} - Business Model Canvas"
    b_post = frontmatter.Post("", **board_meta)
    with open(os.path.join(canvas_dir, ".board_metadata.md"), "w", encoding="utf-8") as f:
        frontmatter.dump(b_post, f, sort_keys=False)

    for l_tpl in tpl.get("lists", []):
        l_meta = dict(l_tpl.get("meta", {}))
        l_id = uuid.uuid4().hex[:4]
        l_meta["id"] = l_id
        l_title = l_meta.get("title", "List")
        list_folder = f"{_slugify(l_title)}-{l_id}"
        list_path = os.path.join(canvas_dir, list_folder)
        os.makedirs(list_path, exist_ok=True)

        l_post = frontmatter.Post("", **l_meta)
        with open(os.path.join(list_path, ".list_metadata.md"), "w", encoding="utf-8") as f:
            frontmatter.dump(l_post, f, sort_keys=False)

        for c_tpl in l_tpl.get("cards", []):
            c_meta = dict(c_tpl.get("meta", {}))
            c_id = uuid.uuid4().hex[:6]
            c_meta["id"] = c_id
            c_title = str(c_meta.get("title", "Untitled")).strip()
            safe_title = re.sub(r"[<>:\"/\\|?*'`]", "", c_title).strip() or "untitled"
            card_filename = f"{safe_title}-{c_id}.md"
            c_post = frontmatter.Post(c_tpl.get("content", ""), **c_meta)
            with open(os.path.join(list_path, card_filename), "w", encoding="utf-8") as f:
                frontmatter.dump(c_post, f, sort_keys=False)


@business_model_canvas_bp.route('/board/<board_dir>')
def bmc_board(board_dir):
    clean_dir = os.path.basename(str(board_dir).strip())
    board_path = os.path.join(BASE_DIR, clean_dir)
    if not clean_dir or not is_safe_path(BASE_DIR, board_path) or not os.path.isdir(board_path):
        abort(404)

    canvas_dir = os.path.join(board_path, f".{MODULE_ID}")
    if not is_safe_path(board_path, canvas_dir):
        abort(400)

    parent_name = clean_dir.rsplit('-', 1)[0]
    if not os.path.exists(os.path.join(canvas_dir, ".board_metadata.md")):
        seed_business_model_canvas(canvas_dir, parent_name)

    from app import get_board_context
    ctx = get_board_context(f"{clean_dir}/.{MODULE_ID}")
    if not ctx:
        return redirect(url_for('board', dir_name=clean_dir))

    ctx["board_name"] = f"{parent_name} — Business Model Canvas"
    ctx["parent_board_dir"] = clean_dir
    return render_template('board.html', **ctx)
