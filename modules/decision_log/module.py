import os
import json
import uuid
import shutil
import frontmatter
from flask import Blueprint, render_template, redirect, url_for, abort

MODULE_DIR = os.path.abspath(os.path.dirname(__file__))
TEMPLATE_FILE = os.path.join(MODULE_DIR, "template.json")
BASE_DIR = os.path.abspath("Boards")
MODULE_ID = "decision_log"

decision_log_bp = Blueprint(
    "decision_log",
    __name__,
    root_path=MODULE_DIR,
)


def is_safe_path(base_dir: str, path: str) -> bool:
    """Confines path to base_dir to prevent path traversal."""
    resolved_base = os.path.abspath(base_dir)
    resolved_target = os.path.abspath(path)
    return os.path.commonpath([resolved_base]) == os.path.commonpath([resolved_base, resolved_target])


def _slugify(name: str) -> str:
    safe = str(name).replace(" ", "-")
    return "".join(c if c.isalnum() or c == "-" else "_" for c in safe).strip("_") or "list"


def _seed_decision_log_tags(log_dir: str, decision_cat_id: str):
    """Copies global_tags.json and creates custom_tags.json hiding all non-Decision categories."""
    global_tags_src = os.path.join(BASE_DIR, "global_tags.json")
    local_global_tags = os.path.join(log_dir, "global_tags.json")
    hidden_categories = []
    category_order = []

    if os.path.exists(global_tags_src):
        if not os.path.exists(local_global_tags):
            shutil.copy2(global_tags_src, local_global_tags)
        try:
            with open(local_global_tags, "r", encoding="utf-8") as f:
                gtag_data = json.load(f)
            for cat in gtag_data.get("categories", []):
                cid = cat.get("id")
                cname = str(cat.get("name", "")).strip().lower()
                if not cid:
                    continue
                category_order.append(cid)
                if cid != decision_cat_id and cname != "decision":
                    hidden_categories.append(cid)
        except Exception:
            pass

    custom_tags_path = os.path.join(log_dir, "custom_tags.json")
    if not os.path.exists(custom_tags_path):
        custom_tags_payload = {
            "categories": [],
            "global_cat_extra_tags": {},
            "hidden_categories": hidden_categories,
            "hidden_tags": [],
            "category_order": category_order,
        }
        with open(custom_tags_path, "w", encoding="utf-8") as f:
            json.dump(custom_tags_payload, f, indent=4)


def seed_decision_log(log_dir: str, parent_name: str):
    """Creates .decision_log/ with .board_metadata.md, the 5 decision lists, and Decision-only tag visibility."""
    os.makedirs(log_dir, exist_ok=True)
    with open(TEMPLATE_FILE, "r", encoding="utf-8") as f:
        tpl = json.load(f)

    board_meta = dict(tpl.get("board_meta", {}))
    board_meta["id"] = uuid.uuid4().hex[:4]
    board_meta["display_name"] = f"{parent_name} - Decision Log"
    b_post = frontmatter.Post("", **board_meta)
    with open(os.path.join(log_dir, ".board_metadata.md"), "w", encoding="utf-8") as f:
        frontmatter.dump(b_post, f, sort_keys=False)

    for l_tpl in tpl.get("lists", []):
        l_meta = dict(l_tpl.get("meta", {}))
        l_id = uuid.uuid4().hex[:4]
        l_meta["id"] = l_id
        l_title = l_meta.get("title", "List")
        list_folder = f"{_slugify(l_title)}-{l_id}"
        list_path = os.path.join(log_dir, list_folder)
        os.makedirs(list_path, exist_ok=True)

        l_post = frontmatter.Post("", **l_meta)
        with open(os.path.join(list_path, ".list_metadata.md"), "w", encoding="utf-8") as f:
            frontmatter.dump(l_post, f, sort_keys=False)

    decision_cat_id = tpl.get("decision_category_id", "cat-1796891785397")
    _seed_decision_log_tags(log_dir, decision_cat_id)


@decision_log_bp.route("/board/<board_dir>")
def decision_log_board(board_dir):
    clean_dir = os.path.basename(str(board_dir).strip())
    board_path = os.path.join(BASE_DIR, clean_dir)
    if not clean_dir or not is_safe_path(BASE_DIR, board_path) or not os.path.isdir(board_path):
        abort(404)

    log_dir = os.path.join(board_path, f".{MODULE_ID}")
    if not is_safe_path(board_path, log_dir):
        abort(400)

    parent_name = clean_dir.rsplit("-", 1)[0]
    if not os.path.exists(os.path.join(log_dir, ".board_metadata.md")):
        seed_decision_log(log_dir, parent_name)

    from app import get_board_context
    ctx = get_board_context(f"{clean_dir}/.{MODULE_ID}")
    if not ctx:
        return redirect(url_for("board", dir_name=clean_dir))

    ctx["board_name"] = f"{parent_name} — Decision Log"
    ctx["parent_board_dir"] = clean_dir
    ctx["is_module_subboard"] = True
    return render_template("board.html", **ctx)
