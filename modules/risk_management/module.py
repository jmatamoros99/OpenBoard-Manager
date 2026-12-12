import os
import io
import re
import json
import uuid
import time
import random
from datetime import date, datetime
import frontmatter
from flask import Blueprint, render_template, redirect, url_for, request, jsonify, abort, send_file

MODULE_DIR = os.path.abspath(os.path.dirname(__file__))
TEMPLATE_FILE = os.path.join(MODULE_DIR, "template.json")
DEFAULT_CONFIG_FILE = os.path.join(MODULE_DIR, "default_config.json")
BASE_DIR = os.path.abspath("Boards")
MODULE_ID = "risk_management"

risk_management_bp = Blueprint(
    'risk_management',
    __name__,
    root_path=MODULE_DIR,
    template_folder='templates',
    static_folder='static'
)


def is_safe_path(base_dir: str, path: str) -> bool:
    """Confines path to base_dir to prevent path traversal."""
    resolved_base = os.path.abspath(base_dir)
    resolved_target = os.path.abspath(path)
    return os.path.commonpath([resolved_base]) == os.path.commonpath([resolved_base, resolved_target])


def _slugify(name: str) -> str:
    safe = str(name).replace(" ", "-")
    return "".join(c if c.isalnum() or c == "-" else "_" for c in safe).strip("_") or "list"


def _load_default_config() -> dict:
    with open(DEFAULT_CONFIG_FILE, "r", encoding="utf-8") as f:
        return json.load(f)


_TEMPLATE_LOOKUP_CACHE = None


def _normalize_plain_text(raw: str) -> str:
    txt = re.sub(r"<[^>]+>", " ", raw or "")
    return re.sub(r"\s+", " ", txt).strip()


def _get_template_card_lookup() -> tuple:
    """Returns (hints_by_title, default_plain_by_title) cached from template.json."""
    global _TEMPLATE_LOOKUP_CACHE
    if _TEMPLATE_LOOKUP_CACHE is not None:
        return _TEMPLATE_LOOKUP_CACHE
    hints = {}
    defaults = {}
    try:
        with open(TEMPLATE_FILE, "r", encoding="utf-8") as f:
            tpl = json.load(f)
        for lst in tpl.get("lists", []):
            for c in lst.get("cards", []):
                meta = c.get("meta") or {}
                title_key = str(meta.get("title") or "").strip().lower()
                if not title_key:
                    continue
                if meta.get("hint"):
                    hints[title_key] = str(meta["hint"])
                defaults[title_key] = _normalize_plain_text(c.get("content", ""))
    except Exception as e:
        print(f"Error loading template card lookup: {e}")
    _TEMPLATE_LOOKUP_CACHE = (hints, defaults)
    return _TEMPLATE_LOOKUP_CACHE


def _resolve_parent_board(board_dir: str):
    """Extracts parent board directory even if called with '<board_dir>/.risk_management'."""
    norm = str(board_dir or "").strip().replace("\\", "/").strip("/")
    parent_dir = os.path.basename(norm.split("/")[0]) if norm else ""
    if not parent_dir:
        return None, None
    board_path = os.path.join(BASE_DIR, parent_dir)
    if not is_safe_path(BASE_DIR, board_path) or not os.path.isdir(board_path):
        return None, None
    return parent_dir, board_path


def seed_risk_management(risk_dir: str, parent_name: str):
    """Dynamically creates .risk_management/ with .board_metadata.md, risk_config.json, lists, and 40 starter risks."""
    os.makedirs(risk_dir, exist_ok=True)
    with open(TEMPLATE_FILE, "r", encoding="utf-8") as f:
        tpl = json.load(f)

    board_meta = dict(tpl.get("board_meta", {}))
    board_meta["id"] = uuid.uuid4().hex[:4]
    board_meta["display_name"] = f"{parent_name} - Risk Register"
    b_post = frontmatter.Post("", **board_meta)
    with open(os.path.join(risk_dir, ".board_metadata.md"), "w", encoding="utf-8") as f:
        frontmatter.dump(b_post, f, sort_keys=False)

    cfg_path = os.path.join(risk_dir, "risk_config.json")
    if not os.path.exists(cfg_path):
        cfg = _load_default_config()
        cfg["sample_wizard_dismissed"] = False
        with open(cfg_path, "w", encoding="utf-8") as f:
            json.dump(cfg, f, indent=2)

    for l_tpl in tpl.get("lists", []):
        l_meta = dict(l_tpl.get("meta", {}))
        l_id = uuid.uuid4().hex[:4]
        l_meta["id"] = l_id
        l_title = l_meta.get("title", "Risk List")
        list_folder = f"{_slugify(l_title)}-{l_id}"
        list_path = os.path.join(risk_dir, list_folder)
        os.makedirs(list_path, exist_ok=True)

        l_post = frontmatter.Post("", **l_meta)
        with open(os.path.join(list_path, ".list_metadata.md"), "w", encoding="utf-8") as f:
            frontmatter.dump(l_post, f, sort_keys=False)


@risk_management_bp.route('/board/<board_dir>')
@risk_management_bp.route('/board/<board_dir>/card/<card_id>')
def risk_register_board(board_dir, card_id=None):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        abort(404)

    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    if not is_safe_path(board_path, risk_dir):
        abort(400)

    parent_name = clean_dir.rsplit('-', 1)[0]
    if not os.path.exists(os.path.join(risk_dir, ".board_metadata.md")):
        seed_risk_management(risk_dir, parent_name)

    from app import get_board_context
    ctx = get_board_context(f"{clean_dir}/.{MODULE_ID}")
    if not ctx:
        return redirect(url_for('board', dir_name=clean_dir))

    ctx["board_name"] = f"{parent_name} — Risk Register"
    ctx["parent_board_dir"] = clean_dir
    return render_template('board.html', **ctx, initial_card_id=card_id or request.args.get('card'))


def _load_template_sources(risk_dir: str):
    """Loads built-in sample, global shared, and project-local template catalogs."""
    sources = []
    if os.path.exists(TEMPLATE_FILE):
        with open(TEMPLATE_FILE, "r", encoding="utf-8") as f:
            sources.append(("sample", json.load(f)))

    global_tpl = os.path.join(BASE_DIR, ".risk_management", "template.json")
    if is_safe_path(BASE_DIR, global_tpl) and os.path.exists(global_tpl):
        try:
            with open(global_tpl, "r", encoding="utf-8") as f:
                sources.append(("global", json.load(f)))
        except Exception:
            pass

    project_tpl = os.path.join(risk_dir, "template.json")
    if is_safe_path(risk_dir, project_tpl) and os.path.exists(project_tpl):
        try:
            with open(project_tpl, "r", encoding="utf-8") as f:
                sources.append(("project", json.load(f)))
        except Exception:
            pass
    return sources


@risk_management_bp.route('/api/templates/<path:board_dir>', methods=['GET'])
def get_risk_templates(board_dir):
    """Returns sample, global, and project risk templates with import status."""
    clean_dir, board_path, risk_dir, _, cfg = _load_board_risk_context(board_dir.split('/')[0])
    existing_cards = _collect_risk_cards(risk_dir, cfg, board_path)
    existing_titles = {str(c.get("title") or "").strip().lower() for c in existing_cards}

    cat_map = {}
    cat_order_list = []
    for src_name, tpl in _load_template_sources(risk_dir):
        for l_tpl in tpl.get("lists", []):
            l_meta = l_tpl.get("meta", {})
            cat_title = str(l_meta.get("title") or "Risk List").strip()
            cat_key = cat_title.lower()
            if cat_key not in cat_map:
                cat_map[cat_key] = {
                    "title": cat_title,
                    "description": str(l_meta.get("description") or ""),
                    "order": int(l_meta.get("order", len(cat_order_list)) or 0),
                    "cards": [],
                }
                cat_order_list.append(cat_key)

            for c_tpl in l_tpl.get("cards", []):
                c_meta = c_tpl.get("meta", {})
                c_title = str(c_meta.get("title") or "Untitled").strip()
                cat_map[cat_key]["cards"].append({
                    "source": src_name,
                    "category": cat_map[cat_key]["title"],
                    "title": c_title,
                    "content": str(c_tpl.get("content") or ""),
                    "hint": str(c_meta.get("hint") or ""),
                    "already_imported": c_title.lower() in existing_titles,
                    "deletable": (src_name == "project"),
                })

    categories = [cat_map[k] for k in cat_order_list if cat_map[k]["cards"] or True]
    total_existing = len(existing_cards)
    should_auto_open = (total_existing == 0) and (not bool(cfg.get("sample_wizard_dismissed", False)))
    return jsonify(
        status="ok",
        categories=categories,
        total_existing_cards=total_existing,
        should_auto_open=should_auto_open
    )


@risk_management_bp.route('/api/templates/import/<path:board_dir>', methods=['POST'])
def import_risk_templates(board_dir):
    """Imports all or selected sample/global/project templates into .risk_management/."""
    clean_dir, board_path, risk_dir, _, cfg = _load_board_risk_context(board_dir.split('/')[0])
    data = request.get_json(force=True) or {}
    mode = str(data.get("mode") or "selected").strip().lower()

    cfg["sample_wizard_dismissed"] = True
    cfg_path = os.path.join(risk_dir, "risk_config.json")
    with open(cfg_path, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2)

    if mode == "dismiss":
        return jsonify(status="ok", imported_count=0, skipped_count=0)

    selected_exact = set()
    selected_fallback = set()
    if mode == "selected":
        for item in (data.get("items") or []):
            if isinstance(item, dict):
                src_k = str(item.get("source") or "").strip().lower()
                cat_k = str(item.get("category") or "").strip().lower()
                tit_k = str(item.get("title") or "").strip().lower()
                if cat_k and tit_k:
                    if src_k:
                        selected_exact.add((src_k, cat_k, tit_k))
                    else:
                        selected_fallback.add((cat_k, tit_k))

    existing_cards = _collect_risk_cards(risk_dir, cfg, board_path)
    existing_titles = {str(c.get("title") or "").strip().lower() for c in existing_cards}

    list_folders_by_title = {}
    max_order_by_folder = {}
    excluded = {"assets", ".archive", ".snapshots"}
    for d in os.listdir(risk_dir):
        lp = os.path.join(risk_dir, d)
        if not os.path.isdir(lp) or d.startswith(".") or d in excluded:
            continue
        l_meta_path = os.path.join(lp, ".list_metadata.md")
        l_meta = frontmatter.load(l_meta_path).metadata if os.path.exists(l_meta_path) else {}
        l_title = str(l_meta.get("title") or d.rsplit("-", 1)[0]).strip()
        list_folders_by_title[l_title.lower()] = lp
        existing_md = [f for f in os.listdir(lp) if f.endswith(".md") and not f.startswith(".")]
        max_order_by_folder[lp] = len(existing_md)

    imported_count = 0
    skipped_count = 0
    for src_name, tpl in _load_template_sources(risk_dir):
        for l_tpl in tpl.get("lists", []):
            l_meta = dict(l_tpl.get("meta", {}))
            l_title = str(l_meta.get("title") or "Risk List").strip()
            list_path = list_folders_by_title.get(l_title.lower())

            for c_tpl in l_tpl.get("cards", []):
                c_meta = dict(c_tpl.get("meta", {}))
                c_title = str(c_meta.get("title") or "Untitled").strip()
                if mode == "selected":
                    match_exact = (src_name, l_title.lower(), c_title.lower()) in selected_exact
                    match_fb = (l_title.lower(), c_title.lower()) in selected_fallback
                    if not (match_exact or match_fb):
                        continue
                elif c_title.lower() in existing_titles:
                    skipped_count += 1
                    continue

                if not list_path:
                    l_id = uuid.uuid4().hex[:4]
                    l_meta["id"] = l_id
                    list_folder = f"{_slugify(l_title)}-{l_id}"
                    list_path = os.path.join(risk_dir, list_folder)
                    if not is_safe_path(risk_dir, list_path):
                        continue
                    os.makedirs(list_path, exist_ok=True)
                    l_post = frontmatter.Post("", **l_meta)
                    with open(os.path.join(list_path, ".list_metadata.md"), "w", encoding="utf-8") as f:
                        frontmatter.dump(l_post, f, sort_keys=False)
                    list_folders_by_title[l_title.lower()] = list_path
                    max_order_by_folder[list_path] = 0

                c_id = uuid.uuid4().hex[:6]
                c_meta["id"] = c_id
                c_meta["order"] = max_order_by_folder.get(list_path, 0)
                max_order_by_folder[list_path] = c_meta["order"] + 1
                safe_title = re.sub(r"[<>:\"/\\|?*'`]", "", c_title).strip() or "untitled"
                card_filename = f"{safe_title}-{c_id}.md"
                fpath = os.path.join(list_path, card_filename)
                if not is_safe_path(list_path, fpath):
                    continue
                c_post = frontmatter.Post(c_tpl.get("content", ""), **c_meta)
                with open(fpath, "w", encoding="utf-8") as f:
                    frontmatter.dump(c_post, f, sort_keys=False)
                existing_titles.add(c_title.lower())
                imported_count += 1

    return jsonify(status="ok", imported_count=imported_count, skipped_count=skipped_count)


@risk_management_bp.route('/api/templates/convert/<path:board_dir>', methods=['POST'])
def convert_card_to_risk_template(board_dir):
    """Saves a risk card as a reusable Global or Project template (resetting assessment fields)."""
    clean_dir, board_path, risk_dir, _, _ = _load_board_risk_context(board_dir.split('/')[0])
    data = request.get_json(force=True) or {}
    scope = str(data.get("scope") or "").strip().lower()
    if scope not in ("global", "project"):
        return jsonify(status="error", message="Scope must be 'global' or 'project'."), 400

    category = str(data.get("category") or "").strip()
    title = str(data.get("title") or "").strip()
    hint = str(data.get("hint") or "").strip()
    content = str(data.get("content") or "")

    if not category:
        return jsonify(status="error", message="Category is required."), 400
    if not title:
        return jsonify(status="error", message="Template title is required."), 400
    if not hint:
        return jsonify(status="error", message="Signals / Hint is required."), 400

    if scope == "global":
        target_dir = os.path.join(BASE_DIR, ".risk_management")
        if not is_safe_path(BASE_DIR, target_dir):
            return jsonify(status="error", message="Invalid global template path."), 400
    else:
        target_dir = risk_dir
        if not is_safe_path(board_path, target_dir):
            return jsonify(status="error", message="Invalid project template path."), 400

    os.makedirs(target_dir, exist_ok=True)
    target_file = os.path.join(target_dir, "template.json")
    if not is_safe_path(target_dir, target_file):
        return jsonify(status="error", message="Invalid template file path."), 400

    if os.path.exists(target_file):
        with open(target_file, "r", encoding="utf-8") as f:
            tpl = json.load(f)
    else:
        tpl = {"lists": []}

    # Duplicate title check within target scope
    title_low = title.lower()
    for l_entry in tpl.get("lists", []):
        for c_entry in l_entry.get("cards", []):
            if str(c_entry.get("meta", {}).get("title") or "").strip().lower() == title_low:
                return jsonify(
                    status="error",
                    message=f'A template titled "{title}" already exists in this scope. Please choose a different title.'
                ), 409

    # Find or create category list in target template.json
    target_list = None
    for l_entry in tpl.get("lists", []):
        if str(l_entry.get("meta", {}).get("title") or "").strip().lower() == category.lower():
            target_list = l_entry
            break
    if target_list is None:
        target_list = {
            "meta": {
                "title": category,
                "description": "",
                "order": len(tpl.get("lists", [])),
                "collapsed": False,
            },
            "cards": []
        }
        tpl.setdefault("lists", []).append(target_list)

    new_card = {
        "meta": {
            "title": title,
            "order": len(target_list.get("cards", [])),
            "depends_on": [],
            "progress": "0",
            "labels": [],
            "deadline": "",
            "start_date": "",
            "duration": "",
            "delay": "0d",
            "workstream_id": "",
            "risk": {
                "likelihood": "",
                "impact": "",
                "time_impact": "",
                "cost_impact": "",
                "requires_mitigation": False
            },
            "hint": hint
        },
        "content": content
    }
    target_list.setdefault("cards", []).append(new_card)

    with open(target_file, "w", encoding="utf-8") as f:
        json.dump(tpl, f, indent=2, ensure_ascii=False)

    return jsonify(status="ok", scope=scope, category=category, title=title)


@risk_management_bp.route('/api/templates/delete/<path:board_dir>', methods=['POST'])
def delete_project_risk_template(board_dir):
    """Deletes a project-local custom risk template (Global and Built-in templates cannot be deleted)."""
    _, board_path, risk_dir, _, _ = _load_board_risk_context(board_dir.split('/')[0])
    data = request.get_json(force=True) or {}
    category = str(data.get("category") or "").strip().lower()
    title = str(data.get("title") or "").strip().lower()
    if not category or not title:
        return jsonify(status="error", message="Category and title are required."), 400

    project_tpl = os.path.join(risk_dir, "template.json")
    if not is_safe_path(risk_dir, project_tpl) or not os.path.exists(project_tpl):
        return jsonify(status="error", message="Project template not found."), 404

    with open(project_tpl, "r", encoding="utf-8") as f:
        tpl = json.load(f)

    removed = False
    new_lists = []
    for l_entry in tpl.get("lists", []):
        l_title = str(l_entry.get("meta", {}).get("title") or "").strip().lower()
        if l_title == category:
            kept_cards = []
            for c_entry in l_entry.get("cards", []):
                c_title = str(c_entry.get("meta", {}).get("title") or "").strip().lower()
                if not removed and c_title == title:
                    removed = True
                    continue
                kept_cards.append(c_entry)
            l_entry["cards"] = kept_cards
        if l_entry.get("cards"):
            new_lists.append(l_entry)

    if not removed:
        return jsonify(status="error", message="Project template not found."), 404

    tpl["lists"] = new_lists
    with open(project_tpl, "w", encoding="utf-8") as f:
        json.dump(tpl, f, indent=2, ensure_ascii=False)

    return jsonify(status="ok")


VALID_STRATEGIES = ("avoid", "mitigate", "transfer", "accept")

STRATEGY_CARD_TEMPLATES = {
    "avoid": {
        "prefix": "Risk Avoid",
        "heading": "Risk Avoid",
        "body": "The original requirement causing Risk <strong>#{id}</strong> ({title}) must be cancelled or removed from scope. Update this card's completion percentage to <strong>100%</strong> once cancelled to exclude the risk from calculations."
    },
    "mitigate": {
        "prefix": "Risk Mitigation",
        "heading": "Risk Mitigation",
        "body": "Remediation plan to mitigate Risk <strong>#{id}</strong> ({title}). Update this card's completion percentage to drive residual risk."
    },
    "transfer": {
        "prefix": "Risk Transfer",
        "heading": "Risk Transfer",
        "body": "Action plan to transfer Risk <strong>#{id}</strong> ({title}) liability or operational responsibility to a third party. Update this card's completion percentage to drive residual risk."
    }
}


def _normalize_response_strategy(risk_meta: dict) -> str:
    """Returns normalized risk response strategy ('undefined' when not yet assessed)."""
    strat = str((risk_meta or {}).get("response_strategy") or "").strip().lower()
    if strat in VALID_STRATEGIES:
        return strat
    return "mitigate" if (risk_meta or {}).get("requires_mitigation") else "undefined"


def _is_avoided_complete(strategy: str, mitigation: dict = None) -> bool:
    """Returns True only when an Avoid risk has a linked Risk Avoid card at 100%."""
    if strategy != "avoid" or not isinstance(mitigation, dict):
        return False
    return bool(mitigation.get("linked") and not mitigation.get("missing") and int(mitigation.get("progress", 0) or 0) >= 100)


def _compute_risk_metrics(risk_meta: dict, cfg: dict, mitigation: dict = None) -> dict:
    """Computes probability, expected time/cost impact, weighted score, and matrix tier."""
    try:
        lk = int(risk_meta.get("likelihood") or 0)
        imp = int(risk_meta.get("impact") or 0)
    except (ValueError, TypeError):
        lk, imp = 0, 0

    if lk < 1 or lk > 5 or imp < 1 or imp > 5:
        return {"classified": False, "tier": "Unassigned", "score": 0, "exp_days": 0, "exp_cost_pct": 0}

    t_imp = int(risk_meta.get("time_impact") or imp)
    c_imp = int(risk_meta.get("cost_impact") or imp)
    t_imp = max(1, min(5, t_imp))
    c_imp = max(1, min(5, c_imp))

    prob_pct = cfg["likelihood_levels"][lk - 1]["probability_pct"]
    prob = prob_pct / 100.0
    imp_cfg = cfg["impact_levels"][t_imp - 1]
    cost_cfg = cfg["impact_levels"][c_imp - 1]
    time_days = imp_cfg["time_days"]
    cost_pct = cost_cfg["cost_pct"]
    cost_amount = cost_cfg.get("cost_amount", 0)
    cost_mode = cfg.get("cost_mode", "pct")

    tw = cfg.get("objective_weights", {}).get("time_weight", 50) / 100.0
    cw = cfg.get("objective_weights", {}).get("cost_weight", 50) / 100.0

    max_days = max(1, cfg["impact_levels"][-1]["time_days"])
    max_cost_pct = max(1, cfg["impact_levels"][-1]["cost_pct"])
    max_cost_amt = max(1, cfg["impact_levels"][-1].get("cost_amount", 1))
    norm_time = time_days / max_days
    norm_cost = (cost_amount / max_cost_amt) if cost_mode == "amount" else (cost_pct / max_cost_pct)
    weighted_score = round(prob * (tw * norm_time + cw * norm_cost) * 100, 1)

    tier = cfg.get("matrix_tiers", {}).get(str(lk), ["Low"] * 5)[imp - 1]
    strategy = _normalize_response_strategy(risk_meta)
    if _is_avoided_complete(strategy, mitigation):
        return {
            "classified": True,
            "avoided": True,
            "tier": tier,
            "score": 0,
            "prob_pct": 0,
            "exp_days": 0,
            "exp_cost_pct": 0,
            "exp_cost_amount": 0,
            "time_impact": t_imp,
            "cost_impact": c_imp
        }

    return {
        "classified": True,
        "avoided": False,
        "tier": tier,
        "score": weighted_score,
        "prob_pct": prob_pct,
        "exp_days": round(prob * time_days, 2),
        "exp_cost_pct": round(prob * cost_pct, 2),
        "exp_cost_amount": round(prob * cost_amount, 2),
        "time_impact": t_imp,
        "cost_impact": c_imp
    }


def _scan_parent_board(board_path: str, include_content: bool = False):
    """Scans parent board lists and cards for mitigation linking and live progress lookup."""
    lists = []
    cards_by_id = {}
    if not board_path or not os.path.isdir(board_path):
        return lists, cards_by_id

    render_fn = None
    if include_content:
        from app import render_card_content
        render_fn = render_card_content

    excluded = {"assets", ".archive"}
    for d in sorted(os.listdir(board_path)):
        lp = os.path.join(board_path, d)
        if not os.path.isdir(lp) or d.startswith(".") or d in excluded:
            continue
        l_meta_path = os.path.join(lp, ".list_metadata.md")
        l_meta = frontmatter.load(l_meta_path).metadata if os.path.exists(l_meta_path) else {}
        l_title = l_meta.get("title", d.rsplit("-", 1)[0])
        l_desc = str(l_meta.get("description", "") or "")
        l_order = int(l_meta.get("order", 0) or 0)
        card_count = 0
        for f in sorted(os.listdir(lp)):
            if not f.endswith(".md") or f.startswith("."):
                continue
            card_count += 1
            fp = os.path.join(lp, f)
            try:
                post = frontmatter.load(fp)
                meta = dict(post.metadata) if post.metadata else {}
                cid = str(meta.get("id") or f.rsplit("-", 1)[-1].replace(".md", ""))
                try:
                    prog = max(0, min(100, int(float(meta.get("progress", 0) or 0))))
                except (ValueError, TypeError):
                    prog = 0
                c_obj = {
                    "id": cid,
                    "title": meta.get("title", f.rsplit("-", 1)[0]),
                    "list_dir": d,
                    "list_title": l_title,
                    "list_order": l_order,
                    "progress": prog,
                    "filename": f,
                }
                if include_content:
                    c_obj["content"] = post.content or ""
                    c_obj["html"] = render_fn(post.content or "")
                cards_by_id[cid] = c_obj
            except Exception:
                pass
        lists.append({"dir": d, "title": l_title, "description": l_desc, "order": l_order, "card_count": card_count})
    lists.sort(key=lambda x: x["order"])
    return lists, cards_by_id


def _resolve_mitigation_info(r_meta: dict, parent_cards_map: dict) -> dict:
    """Computes live mitigation status from a linked parent-board card."""
    link = r_meta.get("mitigation_link")
    if not link:
        return {"linked": False, "card_id": "", "title": "", "list_dir": "", "list_title": "", "progress": 0, "status": "Unlinked"}

    cid = str(link.get("card_id", "") if isinstance(link, dict) else link).strip()
    saved_title = link.get("title", "") if isinstance(link, dict) else ""
    saved_list = link.get("list_dir", "") if isinstance(link, dict) else ""
    parent_card = parent_cards_map.get(cid)
    if not parent_card:
        return {
            "linked": True,
            "missing": True,
            "card_id": cid,
            "title": saved_title or f"Card #{cid}",
            "list_dir": saved_list,
            "list_title": "Missing / Archived",
            "progress": 0,
            "status": "Missing",
        }

    prog = parent_card["progress"]
    status = "Completed" if prog >= 100 else ("In Progress" if prog > 0 else "Planned")
    return {
        "linked": True,
        "missing": False,
        "card_id": cid,
        "title": parent_card["title"],
        "list_dir": parent_card["list_dir"],
        "list_title": parent_card["list_title"],
        "progress": prog,
        "status": status,
    }


def _collect_risk_cards(risk_dir: str, cfg: dict, board_path: str = None) -> list:
    """Loads all risk cards inside .risk_management/ with computed metrics."""
    from app import render_card_content
    _, parent_cards_map = _scan_parent_board(board_path) if board_path else ([], {})
    hints_by_title, defaults_by_title = _get_template_card_lookup()
    cards = []
    excluded = {"assets", ".archive"}
    for d in sorted(os.listdir(risk_dir)):
        lp = os.path.join(risk_dir, d)
        if not os.path.isdir(lp) or d.startswith(".") or d in excluded:
            continue
        l_meta_path = os.path.join(lp, ".list_metadata.md")
        l_meta = frontmatter.load(l_meta_path).metadata if os.path.exists(l_meta_path) else {}
        cat_title = l_meta.get("title", d.rsplit("-", 1)[0])
        cat_order = int(l_meta.get("order", 0) or 0)

        for f in sorted(os.listdir(lp)):
            if not f.endswith(".md") or f.startswith("."):
                continue
            fp = os.path.join(lp, f)
            try:
                post = frontmatter.load(fp)
                meta = dict(post.metadata) if post.metadata else {}
                r_meta = dict(meta.get("risk", {})) if isinstance(meta.get("risk"), dict) else {}
                mitigation = _resolve_mitigation_info(r_meta, parent_cards_map)
                metrics = _compute_risk_metrics(r_meta, cfg, mitigation)
                strat = _normalize_response_strategy(r_meta)
                card_title = meta.get("title", f.rsplit("-", 1)[0])
                title_key = str(card_title).strip().lower()
                hint_text = meta.get("hint") or r_meta.get("hint") or hints_by_title.get(title_key, "")
                plain_content = _normalize_plain_text(post.content or "")
                default_plain = defaults_by_title.get(title_key, "")
                is_prepared = bool(plain_content) and (plain_content != default_plain)
                try:
                    card_progress = int(float(str(meta.get("progress", 0) or 0).replace("%", "").strip()))
                except Exception:
                    card_progress = 0
                card_progress = max(0, min(100, card_progress))
                cards.append({
                    "id": meta.get("id") or f.rsplit("-", 1)[-1].replace(".md", ""),
                    "filename": f,
                    "list_dir": d,
                    "category": cat_title,
                    "cat_order": cat_order,
                    "title": card_title,
                    "progress": card_progress,
                    "content": post.content or "",
                    "html": render_card_content(post.content or ""),
                    "hint": hint_text,
                    "is_prepared": is_prepared,
                    "risk": {
                        "likelihood": r_meta.get("likelihood", ""),
                        "impact": r_meta.get("impact", ""),
                        "time_impact": r_meta.get("time_impact", ""),
                        "cost_impact": r_meta.get("cost_impact", ""),
                        "matrix_reason": str(r_meta.get("matrix_reason") or "").strip(),
                        "response_strategy": strat,
                        "response_reason": str(r_meta.get("response_reason") or "").strip(),
                        "requires_mitigation": strat in ("avoid", "mitigate", "transfer"),
                        "mitigation_link": r_meta.get("mitigation_link")
                    },
                    "mitigation": mitigation,
                    "metrics": metrics
                })
            except Exception as e:
                print(f"Error loading risk card {fp}: {e}")
    cards.sort(key=lambda c: (c["cat_order"], c["title"]))
    return cards


def _load_board_risk_context(board_dir: str):
    """Resolves parent board, ensures .risk_management/ is seeded, and loads config."""
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        abort(404)

    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    if not is_safe_path(board_path, risk_dir):
        abort(400)

    parent_name = clean_dir.rsplit('-', 1)[0]
    if not os.path.exists(os.path.join(risk_dir, ".board_metadata.md")):
        seed_risk_management(risk_dir, parent_name)

    cfg_path = os.path.join(risk_dir, "risk_config.json")
    if os.path.exists(cfg_path):
        with open(cfg_path, "r", encoding="utf-8") as f:
            cfg = json.load(f)
    else:
        cfg = _load_default_config()

    return clean_dir, board_path, risk_dir, parent_name, cfg


@risk_management_bp.route('/matrix/<board_dir>')
def risk_matrix_view(board_dir):
    clean_dir, board_path, risk_dir, parent_name, cfg = _load_board_risk_context(board_dir)
    cards = _collect_risk_cards(risk_dir, cfg, board_path)
    with _MATRIX_SESSION_LOCK:
        session = _load_matrix_session(risk_dir)
    return render_template(
        'risk_matrix.html',
        board_dir=clean_dir,
        board_name=f"{parent_name} — Risk Matrix",
        risk_config=cfg,
        risk_cards=cards,
        matrix_session=session
    )


@risk_management_bp.route('/report/<board_dir>')
def risk_report_view(board_dir):
    clean_dir, _, _, parent_name, cfg = _load_board_risk_context(board_dir)
    return render_template(
        'risk_report.html',
        board_dir=clean_dir,
        board_name=f"{parent_name} — Risk Report",
        risk_config=cfg
    )


@risk_management_bp.route('/api/card/classify', methods=['POST'])
def classify_risk_card():
    data = request.get_json(force=True) or {}
    clean_dir, board_path = _resolve_parent_board(data.get("board_dir", ""))
    list_dir = os.path.basename(str(data.get("list_dir", "")).strip())
    filename = os.path.basename(str(data.get("filename", "")).strip())
    if not clean_dir or not board_path or not list_dir or not filename:
        return jsonify(status="error", message="Missing parameters"), 400

    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    card_path = os.path.join(risk_dir, list_dir, filename)
    if not is_safe_path(risk_dir, card_path) or not os.path.exists(card_path):
        return jsonify(status="error", message="Risk card not found"), 404

    post = frontmatter.load(card_path)
    r_meta = dict(post.metadata.get("risk", {})) if isinstance(post.metadata.get("risk"), dict) else {}

    lk = data.get("likelihood", "")
    imp = data.get("impact", "")
    if lk in ("", None) or imp in ("", None):
        r_meta["likelihood"] = ""
        r_meta["impact"] = ""
        r_meta["time_impact"] = ""
        r_meta["cost_impact"] = ""
    else:
        lk_i = max(1, min(5, int(lk)))
        imp_i = max(1, min(5, int(imp)))
        r_meta["likelihood"] = lk_i
        r_meta["impact"] = imp_i
        r_meta["time_impact"] = max(1, min(5, int(data.get("time_impact") or r_meta.get("time_impact") or imp_i)))
        r_meta["cost_impact"] = max(1, min(5, int(data.get("cost_impact") or r_meta.get("cost_impact") or imp_i)))

    if "response_strategy" in data:
        strat = str(data.get("response_strategy") or "").strip().lower()
        if strat in VALID_STRATEGIES or strat == "undefined":
            r_meta["response_strategy"] = strat
            r_meta["requires_mitigation"] = strat in ("avoid", "mitigate", "transfer")
    elif "requires_mitigation" in data:
        req = bool(data["requires_mitigation"])
        r_meta["requires_mitigation"] = req
        r_meta["response_strategy"] = "mitigate" if req else "accept"

    post.metadata["risk"] = r_meta
    with open(card_path, "w", encoding="utf-8") as f:
        frontmatter.dump(post, f, sort_keys=False)

    with _MATRIX_SESSION_LOCK:
        _save_matrix_session(risk_dir, _load_matrix_session(risk_dir))
    with _RESPONSE_SESSION_LOCK:
        _save_response_session(risk_dir, _load_response_session(risk_dir))

    cfg_path = os.path.join(risk_dir, "risk_config.json")
    cfg = json.load(open(cfg_path, "r", encoding="utf-8")) if os.path.exists(cfg_path) else _load_default_config()
    _, parent_cards_map = _scan_parent_board(board_path)
    mitigation = _resolve_mitigation_info(r_meta, parent_cards_map)
    metrics = _compute_risk_metrics(r_meta, cfg, mitigation)
    return jsonify(status="ok", risk=r_meta, metrics=metrics, mitigation=mitigation)


@risk_management_bp.route('/api/config/<path:board_dir>', methods=['GET'])
def get_risk_config(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400

    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    cfg_path = os.path.join(risk_dir, "risk_config.json")
    if not is_safe_path(board_path, cfg_path):
        return jsonify(status="error", message="Invalid path"), 400

    if os.path.exists(cfg_path):
        with open(cfg_path, "r", encoding="utf-8") as f:
            return jsonify(status="ok", config=json.load(f))
    return jsonify(status="ok", config=_load_default_config())


@risk_management_bp.route('/api/hints', methods=['GET'])
def get_risk_hints():
    hints_by_title, _ = _get_template_card_lookup()
    return jsonify(status="ok", hints_by_title=hints_by_title)


@risk_management_bp.route('/api/config/<path:board_dir>', methods=['POST'])
def save_risk_config(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400

    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    cfg_path = os.path.join(risk_dir, "risk_config.json")
    if not is_safe_path(board_path, cfg_path):
        return jsonify(status="error", message="Invalid path"), 400

    os.makedirs(risk_dir, exist_ok=True)
    data = request.get_json(force=True) or {}

    if data.get("reset"):
        cfg = _load_default_config()
    else:
        cfg = _load_default_config()
        if os.path.exists(cfg_path):
            try:
                with open(cfg_path, "r", encoding="utf-8") as f:
                    cfg = json.load(f)
            except Exception:
                pass

        incoming = data.get("config", data)
        if "cost_currency" in incoming:
            cur = str(incoming["cost_currency"]).strip()[:6]
            if cur:
                cfg["cost_currency"] = cur
        if incoming.get("cost_mode") in ("pct", "amount"):
            cfg["cost_mode"] = incoming["cost_mode"]
        if "project_budget" in incoming:
            cfg["project_budget"] = max(0, float(incoming.get("project_budget") or 0))

        if isinstance(incoming.get("objective_weights"), dict):
            tw = max(0, min(100, int(incoming["objective_weights"].get("time_weight", 50))))
            cw = max(0, min(100, int(incoming["objective_weights"].get("cost_weight", 50))))
            cfg["objective_weights"] = {"time_weight": tw, "cost_weight": cw}

        if isinstance(incoming.get("likelihood_levels"), list) and len(incoming["likelihood_levels"]) == 5:
            for i, item in enumerate(incoming["likelihood_levels"]):
                if isinstance(item, dict):
                    cfg["likelihood_levels"][i]["probability_pct"] = max(1, min(100, int(item.get("probability_pct", cfg["likelihood_levels"][i]["probability_pct"]))))

        if isinstance(incoming.get("impact_levels"), list) and len(incoming["impact_levels"]) == 5:
            for i, item in enumerate(incoming["impact_levels"]):
                if isinstance(item, dict):
                    cfg["impact_levels"][i]["time_days"] = max(0, int(item.get("time_days", cfg["impact_levels"][i]["time_days"])))
                    cfg["impact_levels"][i]["cost_pct"] = round(max(0, float(item.get("cost_pct", cfg["impact_levels"][i]["cost_pct"]))), 2)
                    cfg["impact_levels"][i]["cost_amount"] = round(max(0, float(item.get("cost_amount", cfg["impact_levels"][i].get("cost_amount", 0)))), 2)

    with open(cfg_path, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2)

    return jsonify(status="ok", config=cfg)


@risk_management_bp.route('/api/parent_lists/<path:board_dir>', methods=['GET'])
def get_parent_board_lists(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    lists, cards_by_id = _scan_parent_board(board_path)
    parent_cards = sorted(cards_by_id.values(), key=lambda c: (c["list_title"], c["title"]))
    return jsonify(status="ok", lists=lists, cards=parent_cards)


@risk_management_bp.route('/api/mitigation/create', methods=['POST'])
def create_or_link_mitigation():
    data = request.get_json(force=True) or {}
    clean_dir, board_path = _resolve_parent_board(data.get("board_dir", ""))
    risk_list_dir = os.path.basename(str(data.get("risk_list_dir", "")).strip())
    risk_filename = os.path.basename(str(data.get("risk_filename", "")).strip())
    if not clean_dir or not board_path or not risk_list_dir or not risk_filename:
        return jsonify(status="error", message="Missing parameters"), 400

    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    risk_card_path = os.path.join(risk_dir, risk_list_dir, risk_filename)
    if not is_safe_path(risk_dir, risk_card_path) or not os.path.exists(risk_card_path):
        return jsonify(status="error", message="Risk card not found"), 404

    risk_post = frontmatter.load(risk_card_path)
    risk_meta = dict(risk_post.metadata) if risk_post.metadata else {}
    r_meta = dict(risk_meta.get("risk", {})) if isinstance(risk_meta.get("risk"), dict) else {}
    risk_id = str(risk_meta.get("id") or risk_filename.rsplit("-", 1)[-1].replace(".md", ""))
    risk_title = str(risk_meta.get("title") or risk_filename.rsplit("-", 1)[0])

    req_strat = str(data.get("response_strategy") or _normalize_response_strategy(r_meta)).strip().lower()
    if req_strat not in ("avoid", "mitigate", "transfer"):
        req_strat = "mitigate"
    tpl_info = STRATEGY_CARD_TEMPLATES[req_strat]

    existing_card_id = str(data.get("existing_card_id") or "").strip()
    _, parent_cards_map = _scan_parent_board(board_path)

    if existing_card_id:
        target = parent_cards_map.get(existing_card_id)
        if not target:
            return jsonify(status="error", message="Selected parent card not found"), 404
        link_obj = {"card_id": target["id"], "list_dir": target["list_dir"], "title": target["title"]}
    else:
        target_list_dir = os.path.basename(str(data.get("target_list_dir", "")).strip())
        if not target_list_dir:
            return jsonify(status="error", message="Target list is required"), 400
        target_list_path = os.path.join(board_path, target_list_dir)
        if not is_safe_path(board_path, target_list_path) or not os.path.isdir(target_list_path):
            return jsonify(status="error", message="Target list not found on parent board"), 404

        new_id = uuid.uuid4().hex[:6]
        mit_title = str(data.get("title") or f"{tpl_info['prefix']}: {risk_title}").strip()[:120]
        safe_slug = "".join(c if c.isalnum() or c in (" ", "-", "_") else "_" for c in mit_title).strip()[:48] or "Risk_Action"
        new_filename = f"{safe_slug}-{new_id}.md"
        new_card_path = os.path.join(target_list_path, new_filename)
        if not is_safe_path(target_list_path, new_card_path):
            return jsonify(status="error", message="Invalid card path"), 400

        existing_files = [f for f in os.listdir(target_list_path) if f.endswith(".md") and not f.startswith(".")]
        safe_risk_title = risk_title.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        safe_risk_id = risk_id.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        body = (
            f"<h1>{tpl_info['heading']}</h1>"
            f"<p>{tpl_info['body'].format(id=safe_risk_id, title=safe_risk_title)}</p>"
        )
        new_post = frontmatter.Post(
            body,
            title=mit_title,
            id=new_id,
            order=len(existing_files),
            depends_on=[],
            progress="0",
            labels=[],
            deadline="",
            start_date=date.today().isoformat(),
            duration="",
            delay="0d",
        )
        with open(new_card_path, "w", encoding="utf-8") as f:
            frontmatter.dump(new_post, f, sort_keys=False)

        link_obj = {"card_id": new_id, "list_dir": target_list_dir, "title": mit_title}
        _, parent_cards_map = _scan_parent_board(board_path)

    r_meta["response_strategy"] = req_strat
    r_meta["requires_mitigation"] = True
    r_meta["mitigation_link"] = link_obj
    risk_post.metadata["risk"] = r_meta
    with open(risk_card_path, "w", encoding="utf-8") as f:
        frontmatter.dump(risk_post, f, sort_keys=False)

    mitigation = _resolve_mitigation_info(r_meta, parent_cards_map)
    return jsonify(status="ok", risk=r_meta, mitigation=mitigation)


@risk_management_bp.route('/api/mitigation/unlink', methods=['POST'])
def unlink_mitigation():
    data = request.get_json(force=True) or {}
    clean_dir, board_path = _resolve_parent_board(data.get("board_dir", ""))
    risk_list_dir = os.path.basename(str(data.get("risk_list_dir", "")).strip())
    risk_filename = os.path.basename(str(data.get("risk_filename", "")).strip())
    if not clean_dir or not board_path or not risk_list_dir or not risk_filename:
        return jsonify(status="error", message="Missing parameters"), 400

    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    risk_card_path = os.path.join(risk_dir, risk_list_dir, risk_filename)
    if not is_safe_path(risk_dir, risk_card_path) or not os.path.exists(risk_card_path):
        return jsonify(status="error", message="Risk card not found"), 404

    post = frontmatter.load(risk_card_path)
    r_meta = dict(post.metadata.get("risk", {})) if isinstance(post.metadata.get("risk"), dict) else {}
    r_meta.pop("mitigation_link", None)
    post.metadata["risk"] = r_meta
    with open(risk_card_path, "w", encoding="utf-8") as f:
        frontmatter.dump(post, f, sort_keys=False)

    return jsonify(status="ok", risk=r_meta, mitigation=_resolve_mitigation_info(r_meta, {}))


def _summarize_samples(samples: list, bins: int = 12) -> dict:
    """Computes percentiles and histogram bins for Monte Carlo output samples."""
    if not samples:
        return {"mean": 0, "p50": 0, "p80": 0, "p95": 0, "max": 0, "bins": []}
    s = sorted(samples)
    n = len(s)
    def pct(p):
        idx = min(n - 1, max(0, int(round((p / 100.0) * (n - 1)))))
        return round(s[idx], 2)

    lo, hi = s[0], s[-1]
    hist = []
    if hi <= lo:
        hist.append({"label": f"{round(lo, 1)}", "count": n})
    else:
        step = (hi - lo) / bins
        counts = [0] * bins
        for val in s:
            bi = min(bins - 1, int((val - lo) / step))
            counts[bi] += 1
        for i in range(bins):
            b_start = lo + i * step
            b_end = lo + (i + 1) * step
            hist.append({"start": round(b_start, 1), "end": round(b_end, 1), "count": counts[i]})

    return {
        "mean": round(sum(s) / n, 2),
        "p50": pct(50),
        "p80": pct(80),
        "p90": pct(90),
        "p95": pct(95),
        "max": round(hi, 2),
        "bins": hist,
    }


@risk_management_bp.route('/api/simulate/<path:board_dir>', methods=['POST'])
def run_monte_carlo(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400

    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    if not is_safe_path(board_path, risk_dir):
        return jsonify(status="error", message="Invalid path"), 400

    data = request.get_json(force=True) or {}
    iterations = max(200, min(10000, int(data.get("iterations", 3000) or 3000)))
    apply_mitigation = bool(data.get("apply_mitigation", True))

    cfg_path = os.path.join(risk_dir, "risk_config.json")
    cfg = json.load(open(cfg_path, "r", encoding="utf-8")) if os.path.exists(cfg_path) else _load_default_config()
    cards = _collect_risk_cards(risk_dir, cfg, board_path)
    classified = [c for c in cards if c["metrics"].get("classified")]
    avoided_cards = [c for c in classified if _is_avoided_complete(c["risk"].get("response_strategy", ""), c.get("mitigation"))]
    active_classified = [c for c in classified if not _is_avoided_complete(c["risk"].get("response_strategy", ""), c.get("mitigation"))]

    imp_map = {int(l["level"]): l for l in cfg.get("impact_levels", [])}
    cost_mode = cfg.get("cost_mode", "pct")

    sim_items = []
    for c in active_classified:
        m = c["metrics"]
        t_imp = imp_map.get(int(m["time_impact"]), {})
        c_imp = imp_map.get(int(m["cost_impact"]), {})
        base_prob = float(m.get("prob_pct", 0)) / 100.0
        strat = _normalize_response_strategy(c.get("risk"))
        card_prog = float(c.get("progress") or 0)
        linked_prog = float(c["mitigation"]["progress"] or 0) if (c["mitigation"]["linked"] and not c["mitigation"].get("missing")) else 0.0
        effective_prog = max(card_prog, linked_prog)
        if strat in ("avoid", "accept"):
            eff_prob = base_prob
        elif strat == "undefined":
            mit_prog = (card_prog / 100.0) if apply_mitigation else 0.0
            eff_prob = max(0.01, base_prob * (1.0 - 0.8 * mit_prog))
        else:
            mit_prog = (effective_prog / 100.0) if apply_mitigation else 0.0
            eff_prob = max(0.01, base_prob * (1.0 - 0.8 * mit_prog))
        t_days = float(t_imp.get("time_days", 0))
        c_pct = float(c_imp.get("cost_pct", 0))
        c_amt = float(c_imp.get("cost_amount", 0))
        sim_items.append({
            "card": c,
            "prob": eff_prob,
            "time_days": t_days,
            "cost_pct": c_pct,
            "cost_amount": c_amt,
            "exp_time": round(eff_prob * t_days, 2),
            "exp_cost_pct": round(eff_prob * c_pct, 2),
            "exp_cost_amount": round(eff_prob * c_amt, 2),
        })

    time_samples = []
    cost_pct_samples = []
    cost_amt_samples = []
    categories_present = sorted({str(item["card"].get("category") or "Uncategorized") for item in sim_items})
    cat_time_samples = {cat: [] for cat in categories_present}
    cat_cp_samples = {cat: [] for cat in categories_present}
    cat_ca_samples = {cat: [] for cat in categories_present}

    for _ in range(iterations):
        t_sum = 0.0
        cp_sum = 0.0
        ca_sum = 0.0
        cat_t = {cat: 0.0 for cat in categories_present}
        cat_cp = {cat: 0.0 for cat in categories_present}
        cat_ca = {cat: 0.0 for cat in categories_present}
        for item in sim_items:
            if random.random() <= item["prob"]:
                # Slight triangular spread (0.85x..1.15x) around calibrated impact
                factor = random.triangular(0.85, 1.15, 1.0)
                dt = item["time_days"] * factor
                dcp = item["cost_pct"] * factor
                dca = item["cost_amount"] * factor
                t_sum += dt
                cp_sum += dcp
                ca_sum += dca
                cat = str(item["card"].get("category") or "Uncategorized")
                cat_t[cat] += dt
                cat_cp[cat] += dcp
                cat_ca[cat] += dca
        time_samples.append(t_sum)
        cost_pct_samples.append(cp_sum)
        cost_amt_samples.append(ca_sum)
        for cat in categories_present:
            cat_time_samples[cat].append(cat_t[cat])
            cat_cp_samples[cat].append(cat_cp[cat])
            cat_ca_samples[cat].append(cat_ca[cat])

    by_category = {}
    for cat in categories_present:
        cat_count = sum(1 for item in sim_items if str(item["card"].get("category") or "Uncategorized") == cat)
        by_category[cat] = {
            "classified_count": cat_count,
            "time_stats": _summarize_samples(cat_time_samples[cat]),
            "cost_pct_stats": _summarize_samples(cat_cp_samples[cat]),
            "cost_amt_stats": _summarize_samples(cat_ca_samples[cat]),
        }

    ranking = []
    for item in sim_items:
        c = item["card"]
        strat = _normalize_response_strategy(c.get("risk"))
        card_prog = int(round(float(c.get("progress") or 0)))
        linked_prog = int(round(float(c["mitigation"]["progress"] or 0))) if (c["mitigation"]["linked"] and not c["mitigation"].get("missing")) else 0
        effective_prog = max(card_prog, linked_prog)
        if strat in ("avoid", "mitigate", "transfer"):
            if effective_prog >= 100:
                mit_status = "Completed"
            elif effective_prog > 0:
                mit_status = "In Progress"
            else:
                mit_status = c["mitigation"]["status"]
        elif strat == "undefined":
            mit_status = "Completed" if card_prog >= 100 else ("In Progress" if card_prog > 0 else "Undefined")
            effective_prog = card_prog
        else:
            mit_status = "Not Required"
            effective_prog = card_prog
        ranking.append({
            "id": c["id"],
            "title": c["title"],
            "category": c["category"],
            "tier": c["metrics"]["tier"],
            "score": c["metrics"]["score"],
            "eff_prob_pct": round(item["prob"] * 100, 1),
            "exp_time": item["exp_time"],
            "exp_cost_pct": item["exp_cost_pct"],
            "exp_cost_amount": item["exp_cost_amount"],
            "response_strategy": strat,
            "mitigation_status": mit_status,
            "mitigation_progress": effective_prog,
            "card_progress": card_prog,
        })
    ranking.sort(key=lambda r: (r["score"], r["exp_time"] + r["exp_cost_pct"]), reverse=True)

    return jsonify(
        status="ok",
        iterations=iterations,
        classified_count=len(active_classified),
        avoided_count=len(avoided_cards),
        apply_mitigation=apply_mitigation,
        currency=cfg.get("cost_currency", "€"),
        cost_mode=cost_mode,
        project_budget=cfg.get("project_budget", 0),
        time_stats=_summarize_samples(time_samples),
        cost_pct_stats=_summarize_samples(cost_pct_samples),
        cost_amt_stats=_summarize_samples(cost_amt_samples),
        by_category=by_category,
        ranking=ranking,
    )


def _load_roadmap_milestones(board_path: str) -> list:
    ms_path = os.path.join(board_path, ".roadmap", "milestones.json")
    if not os.path.exists(ms_path) or not is_safe_path(board_path, ms_path):
        return []
    try:
        with open(ms_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        raw = data.get("milestones", []) if isinstance(data, dict) else []
        out = []
        for m in raw:
            if isinstance(m, dict) and m.get("target_date"):
                out.append({
                    "id": str(m.get("unique_ID") or ""),
                    "name": str(m.get("milestone_name") or "Milestone"),
                    "target_date": str(m.get("target_date") or ""),
                    "description": str(m.get("description") or ""),
                })
        return sorted(out, key=lambda x: x["target_date"])
    except Exception:
        return []


@risk_management_bp.route('/api/report/snapshots/<path:board_dir>', methods=['GET'])
def list_report_snapshots(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400

    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    snap_dir = os.path.join(risk_dir, ".snapshots")
    legacy_snap_dir = os.path.join(risk_dir, "snapshots")
    if os.path.isdir(legacy_snap_dir) and not os.path.exists(snap_dir):
        try:
            os.rename(legacy_snap_dir, snap_dir)
        except Exception:
            pass
    if not is_safe_path(board_path, snap_dir):
        return jsonify(status="error", message="Invalid path"), 400

    snapshots = []
    if os.path.isdir(snap_dir):
        for fname in sorted(os.listdir(snap_dir)):
            if not fname.endswith(".json"):
                continue
            fpath = os.path.join(snap_dir, fname)
            if not is_safe_path(snap_dir, fpath):
                continue
            try:
                with open(fpath, "r", encoding="utf-8") as f:
                    snap = json.load(f)
                if isinstance(snap, dict):
                    snapshots.append(snap)
            except Exception:
                continue

    snapshots.sort(key=lambda s: (str(s.get("effective_date") or ""), str(s.get("created_at") or "")))
    milestones = _load_roadmap_milestones(board_path)
    return jsonify(status="ok", snapshots=snapshots, milestones=milestones)


@risk_management_bp.route('/api/report/snapshots/<path:board_dir>', methods=['POST'])
def save_report_snapshot(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400

    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    snap_dir = os.path.join(risk_dir, ".snapshots")
    legacy_snap_dir = os.path.join(risk_dir, "snapshots")
    if os.path.isdir(legacy_snap_dir) and not os.path.exists(snap_dir):
        try:
            os.rename(legacy_snap_dir, snap_dir)
        except Exception:
            pass
    if not is_safe_path(board_path, snap_dir):
        return jsonify(status="error", message="Invalid path"), 400

    data = request.get_json(force=True) or {}
    description = str(data.get("description") or "").strip()
    if not description:
        return jsonify(status="error", message="Snapshot description is required"), 400

    sim_data = data.get("sim_data")
    if not isinstance(sim_data, dict):
        return jsonify(status="error", message="Simulation data is required"), 400

    created_at = time.strftime("%Y-%m-%d %H:%M")
    raw_eff = str(data.get("effective_date") or "").strip()
    effective_date = raw_eff if raw_eff else created_at
    date_overridden = bool(data.get("date_overridden", False))

    os.makedirs(snap_dir, exist_ok=True)
    snap_id = uuid.uuid4().hex[:6]
    safe_ts = re.sub(r"[^0-9A-Za-z_-]+", "-", effective_date).strip("-") or "snap"
    fname = f"{safe_ts}_{snap_id}.json"
    fpath = os.path.join(snap_dir, fname)
    if not is_safe_path(snap_dir, fpath):
        return jsonify(status="error", message="Invalid snapshot path"), 400

    snapshot_obj = {
        "id": snap_id,
        "filename": fname,
        "created_at": created_at,
        "effective_date": effective_date,
        "date_overridden": date_overridden,
        "description": description,
        "iterations": sim_data.get("iterations", 3000),
        "apply_mitigation": bool(sim_data.get("apply_mitigation", True)),
        "classified_count": sim_data.get("classified_count", 0),
        "avoided_count": sim_data.get("avoided_count", 0),
        "currency": sim_data.get("currency", "€"),
        "cost_mode": sim_data.get("cost_mode", "pct"),
        "project_budget": sim_data.get("project_budget", 0),
        "time_stats": sim_data.get("time_stats", {}),
        "cost_pct_stats": sim_data.get("cost_pct_stats", {}),
        "cost_amt_stats": sim_data.get("cost_amt_stats", {}),
        "by_category": sim_data.get("by_category", {}),
        "ranking": sim_data.get("ranking", []),
    }

    with open(fpath, "w", encoding="utf-8") as f:
        json.dump(snapshot_obj, f, indent=2, ensure_ascii=False)

    return jsonify(status="ok", snapshot=snapshot_obj)


def _add_docx_hyperlink(paragraph, url: str, text: str):
    """Appends a native clickable hyperlink run to a python-docx paragraph."""
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    part = paragraph.part
    r_id = part.relate_to(
        url,
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        is_external=True
    )
    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), r_id)
    new_run = OxmlElement("w:r")
    r_pr = OxmlElement("w:rPr")
    color = OxmlElement("w:color")
    color.set(qn("w:val"), "0284C7")
    u = OxmlElement("w:u")
    u.set(qn("w:val"), "single")
    b = OxmlElement("w:b")
    r_pr.append(color)
    r_pr.append(u)
    r_pr.append(b)
    new_run.append(r_pr)
    t = OxmlElement("w:t")
    t.text = str(text)
    new_run.append(t)
    hyperlink.append(new_run)
    paragraph._p.append(hyperlink)


def _format_report_cost(val, pct, cur: str, is_amt: bool) -> str:
    amt_str = f"{cur}{round(float(val or 0)):,}"
    pct_str = f"{round(float(pct or 0), 2)}%"
    return f"{amt_str} ({pct_str})" if is_amt else f"{pct_str} ({amt_str})"


def _format_report_response(r: dict) -> str:
    strat = str(r.get("response_strategy") or "accept")
    label = strat.capitalize()
    prog = r.get("mitigation_progress") or 0
    if strat in ("avoid", "mitigate", "transfer"):
        prog_str = f" ({prog}%)" if prog else ""
        return f"{label} · {r.get('mitigation_status', 'Unlinked')}{prog_str}"
    if prog > 0:
        return f"{label} · {r.get('mitigation_status') or 'In Progress'} ({prog}%)"
    return label


def _set_docx_cell_shading(cell, fill_hex: str):
    from docx.oxml import parse_xml
    from docx.oxml.ns import nsdecls
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def _decode_png_data_url(data_url: str):
    if not data_url or not isinstance(data_url, str):
        return None
    import base64
    b64 = data_url.split(",", 1)[1] if "," in data_url else data_url
    try:
        return io.BytesIO(base64.b64decode(b64))
    except Exception:
        return None


def _set_docx_cell_margins(cell, top=55, bottom=55, left=85, right=85):
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = OxmlElement("w:tcMar")
    for side, val in (("top", top), ("bottom", bottom), ("left", left), ("right", right)):
        node = OxmlElement(f"w:{side}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        tcMar.append(node)
    tcPr.append(tcMar)


def _set_docx_row_cant_split(row):
    from docx.oxml import OxmlElement
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:cantSplit"))


def _set_docx_row_header(row):
    from docx.oxml import OxmlElement
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:tblHeader"))


def _build_comparison_docx(board_dir: str, origin: str, cmp: dict) -> io.BytesIO:
    from docx import Document
    from docx.shared import Inches, Pt, RGBColor
    from docx.oxml import parse_xml
    from docx.oxml.ns import nsdecls

    doc = Document()
    section = doc.sections[0]
    section.page_width, section.page_height = section.page_height, section.page_width
    section.top_margin = Inches(0.45)
    section.bottom_margin = Inches(0.45)
    section.left_margin = Inches(0.45)
    section.right_margin = Inches(0.45)

    cat_raw = cmp.get("category") or "ALL"
    cat_label = "All Categories" if cat_raw == "ALL" else cat_raw
    snapshots = cmp.get("snapshots") or []
    rows = cmp.get("rows") or []
    cur = cmp.get("currency") or "€"
    chart_images = cmp.get("chart_images") or {}
    insights = cmp.get("insights") or []
    guide = cmp.get("guide") or []

    title_p = doc.add_paragraph()
    title_p.paragraph_format.space_after = Pt(2)
    t_run = title_p.add_run(f"{board_dir} — Risk Snapshot Comparison")
    t_run.bold = True
    t_run.font.size = Pt(18)
    t_run.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

    sub = doc.add_paragraph()
    sub.paragraph_format.space_after = Pt(10)
    s_run = sub.add_run(f"Category: {cat_label}  ·  {len(snapshots)} Snapshots  ·  Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}")
    s_run.font.size = Pt(9)
    s_run.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

    time_buf = _decode_png_data_url(chart_images.get("time_png"))
    cost_buf = _decode_png_data_url(chart_images.get("cost_png"))
    if time_buf or cost_buf:
        c_tbl = doc.add_table(rows=1, cols=2)
        c_tbl.autofit = False
        # Remove borders on chart container table
        tblPr = c_tbl._tbl.tblPr
        tblPr.append(parse_xml(
            f'<w:tblBorders {nsdecls("w")}>'
            '<w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/>'
            '<w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/>'
            '</w:tblBorders>'
        ))
        cat_suffix = f" · {cat_label}" if cat_raw != "ALL" else ""
        chart_specs = [
            (0, f"Schedule Delay Evolution (Days){cat_suffix}", time_buf),
            (1, f"Cost Exposure Evolution ({cur}){cat_suffix}", cost_buf),
        ]
        for ci, c_title, c_buf in chart_specs:
            cell = c_tbl.rows[0].cells[ci]
            cell.width = Inches(5.05)
            p0 = cell.paragraphs[0]
            p0.paragraph_format.space_after = Pt(3)
            r0 = p0.add_run(c_title)
            r0.bold = True
            r0.font.size = Pt(9.5)
            r0.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
            if c_buf:
                p_img = cell.add_paragraph()
                p_img.paragraph_format.space_after = Pt(6)
                p_img.add_run().add_picture(c_buf, width=Inches(4.9))

    if insights:
        h_ins = doc.add_paragraph()
        h_ins.paragraph_format.space_before = Pt(6)
        h_ins.paragraph_format.space_after = Pt(3)
        ri_hdr = h_ins.add_run("Key Insights")
        ri_hdr.bold = True
        ri_hdr.font.size = Pt(11.5)
        ri_hdr.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
        for item in insights:
            p = doc.add_paragraph(style="List Bullet")
            p.paragraph_format.space_after = Pt(2)
            rb = p.add_run(f"{item.get('title', '')}: ")
            rb.bold = True
            rb.font.size = Pt(9)
            rt = p.add_run(str(item.get("text", "")))
            rt.font.size = Pt(9)

    headers = ["Risk", "Category", "Tier (Score)", "Eff. Prob", "Delay", "Cost", "Mitigation", "Snapshot"]
    col_widths = [Inches(2.15), Inches(1.25), Inches(0.95), Inches(0.65), Inches(0.62), Inches(1.18), Inches(1.80), Inches(1.50)]
    total_subrows = sum(len(r.get("entries") or []) for r in rows)
    e_tbl = doc.add_table(rows=total_subrows + 1, cols=8)
    e_tbl.style = "Table Grid"
    e_tbl.autofit = False

    _set_docx_row_header(e_tbl.rows[0])
    _set_docx_row_cant_split(e_tbl.rows[0])
    for idx, h in enumerate(headers):
        cell = e_tbl.rows[0].cells[idx]
        cell.width = col_widths[idx]
        _set_docx_cell_shading(cell, "F1F5F9")
        _set_docx_cell_margins(cell, top=65, bottom=65, left=80, right=80)
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        r = p.add_run(h)
        r.bold = True
        r.font.size = Pt(8.5)
        r.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

    row_cursor = 1
    for grp in rows:
        entries = grp.get("entries") or []
        if not entries:
            continue
        start_row = row_cursor
        for idx_e, ent in enumerate(entries):
            row_obj = e_tbl.rows[row_cursor]
            _set_docx_row_cant_split(row_obj)
            rc = row_obj.cells
            for ci, cw in enumerate(col_widths):
                rc[ci].width = cw
                _set_docx_cell_margins(rc[ci], top=50, bottom=50, left=80, right=80)

            alt_bg = "F8FAFC" if (idx_e % 2 == 1) else "FFFFFF"
            for ci in range(1, 8):
                _set_docx_cell_shading(rc[ci], alt_bg)
            _set_docx_cell_shading(rc[0], "FFFFFF")

            if idx_e == 0:
                p_risk = rc[0].paragraphs[0]
                p_risk.text = ""
                p_risk.paragraph_format.space_after = Pt(0)
                url = f"{origin}/modules/risk_management/board/{board_dir}/card/{grp.get('id', '')}"
                _add_docx_hyperlink(p_risk, url, grp.get("title", ""))
                id_run = p_risk.add_run(f" #{grp.get('id', '')}")
                id_run.font.size = Pt(7.5)
                id_run.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)
                for run in p_risk.runs:
                    if run.font.size is None:
                        run.font.size = Pt(8)
            else:
                rc[0].text = ""

            snap_txt = str(ent.get("date_label") or "")
            if ent.get("date_overridden"):
                snap_txt = f"{snap_txt} [Adjusted]"

            def _set_cell(ci, txt, fg_rgb=(0x0F, 0x17, 0x2A), bold=False):
                p = rc[ci].paragraphs[0]
                p.text = ""
                p.paragraph_format.space_after = Pt(0)
                r = p.add_run(str(txt))
                r.font.size = Pt(8)
                r.bold = bold
                r.font.color.rgb = RGBColor(*fg_rgb)

            if ent.get("missing"):
                for ci in range(1, 7):
                    _set_cell(ci, "—", fg_rgb=(0x94, 0xA3, 0xB8))
                _set_cell(7, snap_txt, fg_rgb=(0x64, 0x74, 0x8B))
            else:
                deltas = ent.get("deltas") or {}
                col_delta = {3: deltas.get("score"), 4: deltas.get("eff_prob"), 5: deltas.get("exp_time"), 6: deltas.get("exp_cost"), 7: None}
                # Note: mitigation delta applies to col 6 in new 8-col layout!
                vals = [
                    (1, str(ent.get("category") or ""), None),
                    (2, f"{ent.get('tier', '')} ({ent.get('score', 0)})", deltas.get("score")),
                    (3, f"{ent.get('eff_prob_pct', 0)}%", deltas.get("eff_prob")),
                    (4, f"{ent.get('exp_time', 0)}d", deltas.get("exp_time")),
                    (5, str(ent.get("exp_cost_label") or ""), deltas.get("exp_cost")),
                    (6, str(ent.get("mitigation_label") or ""), deltas.get("mitigation")),
                    (7, snap_txt, None),
                ]
                for ci, txt, d_state in vals:
                    if d_state == "improved":
                        _set_docx_cell_shading(rc[ci], "DCFCE7")
                        _set_cell(ci, txt, fg_rgb=(0x16, 0x65, 0x34), bold=True)
                    elif d_state == "worsened":
                        _set_docx_cell_shading(rc[ci], "FEE2E2")
                        _set_cell(ci, txt, fg_rgb=(0x99, 0x1B, 0x1B), bold=True)
                    else:
                        _set_cell(ci, txt)
            row_cursor += 1

        end_row = row_cursor - 1
        if end_row > start_row:
            e_tbl.rows[start_row].cells[0].merge(e_tbl.rows[end_row].cells[0])

    if guide:
        h_g = doc.add_paragraph()
        h_g.paragraph_format.space_before = Pt(10)
        h_g.paragraph_format.space_after = Pt(3)
        rg_hdr = h_g.add_run("How to Read This Report")
        rg_hdr.bold = True
        rg_hdr.font.size = Pt(11.5)
        rg_hdr.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
        for item in guide:
            p = doc.add_paragraph(style="List Bullet")
            p.paragraph_format.space_after = Pt(2)
            rb = p.add_run(f"{item.get('title', '')}: ")
            rb.bold = True
            rb.font.size = Pt(8.5)
            rt = p.add_run(str(item.get("text", "")))
            rt.font.size = Pt(8.5)

    buf = io.BytesIO()
    doc.save(buf)
    buf.seek(0)
    return buf


def _set_pptx_cell_borders(cell, border_color="CBD5E1", bottom_color=None, bottom_pt=0.75, regular_pt=0.75):
    from pptx.oxml import parse_xml
    from pptx.oxml.ns import nsdecls
    tcPr = cell._tc.get_or_add_tcPr()
    a_ns = "http://schemas.openxmlformats.org/drawingml/2006/main"
    for tag in ("lnL", "lnR", "lnT", "lnB"):
        existing = tcPr.find(f"{{{a_ns}}}{tag}")
        if existing is not None:
            tcPr.remove(existing)
    reg_w = int(regular_pt * 12700)
    bot_w = int(bottom_pt * 12700)
    b_col = bottom_color or border_color
    for tag, w, col in (("a:lnL", reg_w, border_color), ("a:lnR", reg_w, border_color), ("a:lnT", reg_w, border_color), ("a:lnB", bot_w, b_col)):
        ln = parse_xml(
            f'<{tag} {nsdecls("a")} w="{w}" cap="flat" cmpd="sng" algn="ctr">'
            f'<a:solidFill><a:srgbClr val="{col}"/></a:solidFill>'
            f'</{tag}>'
        )
        tcPr.append(ln)


def _build_comparison_pptx(board_dir: str, origin: str, cmp: dict) -> io.BytesIO:
    from pptx import Presentation
    from pptx.util import Inches, Pt
    from pptx.dml.color import RGBColor
    from pptx.enum.text import MSO_ANCHOR

    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    cat_raw = cmp.get("category") or "ALL"
    cat_label = "All Categories" if cat_raw == "ALL" else cat_raw
    snapshots = cmp.get("snapshots") or []
    rows = cmp.get("rows") or []
    cur = cmp.get("currency") or "€"
    chart_images = cmp.get("chart_images") or {}
    insights = cmp.get("insights") or []
    guide = cmp.get("guide") or []

    # Slide 1: Title + Side-by-Side Chart Images
    s1 = prs.slides.add_slide(blank)
    tb = s1.shapes.add_textbox(Inches(0.5), Inches(0.3), Inches(12.3), Inches(0.85))
    tf = tb.text_frame
    p = tf.paragraphs[0]
    p.text = f"{board_dir} — Risk Snapshot Comparison"
    p.font.size = Pt(22)
    p.font.bold = True
    p.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
    p2 = tf.add_paragraph()
    p2.text = f"Category: {cat_label}  ·  {len(snapshots)} Snapshots"
    p2.font.size = Pt(11)
    p2.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

    time_buf = _decode_png_data_url(chart_images.get("time_png"))
    cost_buf = _decode_png_data_url(chart_images.get("cost_png"))
    cat_suffix = f" · {cat_label}" if cat_raw != "ALL" else ""
    chart_specs = [
        (0.5, f"Schedule Delay Evolution (Days){cat_suffix}", time_buf),
        (6.78, f"Cost Exposure Evolution ({cur}){cat_suffix}", cost_buf),
    ]
    for x_pos, c_title, c_buf in chart_specs:
        ctb = s1.shapes.add_textbox(Inches(x_pos), Inches(1.25), Inches(6.05), Inches(0.4))
        cp = ctb.text_frame.paragraphs[0]
        cp.text = c_title
        cp.font.size = Pt(12)
        cp.font.bold = True
        cp.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
        if c_buf:
            s1.shapes.add_picture(c_buf, Inches(x_pos), Inches(1.7), width=Inches(6.05))

    if insights:
        si = prs.slides.add_slide(blank)
        tbi = si.shapes.add_textbox(Inches(0.5), Inches(0.28), Inches(12.3), Inches(0.6))
        pi_hdr = tbi.text_frame.paragraphs[0]
        ri_hdr = pi_hdr.add_run()
        ri_hdr.text = "Key Insights"
        ri_hdr.font.size = Pt(20)
        ri_hdr.font.bold = True
        ri_hdr.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
        ibox = si.shapes.add_textbox(Inches(0.5), Inches(1.05), Inches(12.3), Inches(5.9))
        itf = ibox.text_frame
        itf.word_wrap = True
        for idx, item in enumerate(insights):
            p = itf.paragraphs[0] if idx == 0 else itf.add_paragraph()
            p.space_before = Pt(8)
            rb = p.add_run()
            rb.text = f"• {item.get('title', '')}: "
            rb.font.bold = True
            rb.font.size = Pt(13)
            rb.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
            rt = p.add_run()
            rt.text = str(item.get("text", ""))
            rt.font.size = Pt(13)
            rt.font.color.rgb = RGBColor(0x1E, 0x29, 0x3B)

    # Paginate risks into slides (~10 sub-rows per slide, keeping each risk's sub-rows together)
    chunks = []
    cur_chunk = []
    cur_rows_cnt = 0
    for grp in rows:
        ents = grp.get("entries") or []
        if not ents:
            continue
        if cur_chunk and cur_rows_cnt + len(ents) > 10:
            chunks.append(cur_chunk)
            cur_chunk = []
            cur_rows_cnt = 0
        cur_chunk.append(grp)
        cur_rows_cnt += len(ents)
    if cur_chunk:
        chunks.append(cur_chunk)

    headers = ["Risk", "Category", "Tier (Score)", "Eff. Prob", "Delay", "Cost", "Mitigation", "Snapshot"]
    col_widths = [Inches(2.55), Inches(1.55), Inches(1.20), Inches(0.80), Inches(0.75), Inches(1.45), Inches(2.15), Inches(1.88)]

    def _style_cell(cell, text, bg_hex, fg_rgb, bold=False, font_size=9, url=None, suffix=None):
        cell.fill.solid()
        cell.fill.fore_color.rgb = RGBColor.from_string(bg_hex)
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        cell.margin_left = Inches(0.06)
        cell.margin_right = Inches(0.06)
        cell.margin_top = Inches(0.03)
        cell.margin_bottom = Inches(0.03)
        p = cell.text_frame.paragraphs[0]
        p.text = ""
        r = p.add_run()
        r.text = str(text)
        r.font.size = Pt(font_size)
        r.font.bold = bold
        r.font.color.rgb = RGBColor(*fg_rgb)
        if url:
            r.hyperlink.address = url
        if suffix:
            rs = p.add_run()
            rs.text = str(suffix)
            rs.font.size = Pt(max(7, font_size - 1))
            rs.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

    for page_idx, chunk in enumerate(chunks, start=1):
        sl = prs.slides.add_slide(blank)
        tb2 = sl.shapes.add_textbox(Inches(0.5), Inches(0.25), Inches(12.3), Inches(0.45))
        p_hdr = tb2.text_frame.paragraphs[0]
        p_hdr.text = f"Risk Evolution Grid ({page_idx}/{len(chunks)})" if len(chunks) > 1 else "Risk Evolution Grid"
        p_hdr.font.size = Pt(16)
        p_hdr.font.bold = True
        p_hdr.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

        total_r = sum(len(g.get("entries") or []) for g in chunk)
        tbl_shape = sl.shapes.add_table(total_r + 1, 8, Inches(0.5), Inches(0.8), Inches(12.33), Inches(0.45 * (total_r + 1)))
        t2 = tbl_shape.table
        for ci, cw in enumerate(col_widths):
            t2.columns[ci].width = cw
            _style_cell(t2.cell(0, ci), headers[ci], "F1F5F9", (0x0F, 0x17, 0x2A), bold=True, font_size=9.5)
            _set_pptx_cell_borders(t2.cell(0, ci), border_color="CBD5E1", bottom_color="64748B", bottom_pt=1.5)

        ri = 1
        for grp in chunk:
            ents = grp.get("entries") or []
            start_r = ri
            url = f"{origin}/modules/risk_management/board/{board_dir}/card/{grp.get('id', '')}"
            for idx_e, ent in enumerate(ents):
                is_last_in_group = (idx_e == len(ents) - 1)
                b_col = "64748B" if is_last_in_group else "CBD5E1"
                b_pt = 1.5 if is_last_in_group else 0.75
                alt_bg = "F8FAFC" if (idx_e % 2 == 1) else "FFFFFF"
                if idx_e == 0:
                    _style_cell(
                        t2.cell(ri, 0),
                        grp.get("title", ""),
                        "FFFFFF",
                        (0x02, 0x84, 0xC7),
                        bold=True,
                        font_size=9,
                        url=url,
                        suffix=f" #{grp.get('id', '')}"
                    )
                else:
                    _style_cell(t2.cell(ri, 0), "", "FFFFFF", (0x0F, 0x17, 0x2A))

                snap_txt = str(ent.get("date_label") or "")
                if ent.get("date_overridden"):
                    snap_txt = f"{snap_txt} [Adjusted]"

                if ent.get("missing"):
                    for ci in range(1, 7):
                        _style_cell(t2.cell(ri, ci), "—", alt_bg, (0x94, 0xA3, 0xB8))
                        _set_pptx_cell_borders(t2.cell(ri, ci), border_color="CBD5E1", bottom_color=b_col, bottom_pt=b_pt)
                    _style_cell(t2.cell(ri, 7), snap_txt, alt_bg, (0x64, 0x74, 0x8B))
                    _set_pptx_cell_borders(t2.cell(ri, 7), border_color="CBD5E1", bottom_color=b_col, bottom_pt=b_pt)
                else:
                    deltas = ent.get("deltas") or {}
                    vals = [
                        (1, str(ent.get("category") or ""), None),
                        (2, f"{ent.get('tier', '')} ({ent.get('score', 0)})", deltas.get("score")),
                        (3, f"{ent.get('eff_prob_pct', 0)}%", deltas.get("eff_prob")),
                        (4, f"{ent.get('exp_time', 0)}d", deltas.get("exp_time")),
                        (5, str(ent.get("exp_cost_label") or ""), deltas.get("exp_cost")),
                        (6, str(ent.get("mitigation_label") or ""), deltas.get("mitigation")),
                        (7, snap_txt, None),
                    ]
                    for ci, txt, d_state in vals:
                        if d_state == "improved":
                            _style_cell(t2.cell(ri, ci), txt, "DCFCE7", (0x16, 0x65, 0x34), bold=True)
                        elif d_state == "worsened":
                            _style_cell(t2.cell(ri, ci), txt, "FEE2E2", (0x99, 0x1B, 0x1B), bold=True)
                        else:
                            _style_cell(t2.cell(ri, ci), txt, alt_bg, (0x0F, 0x17, 0x2A))
                        _set_pptx_cell_borders(t2.cell(ri, ci), border_color="CBD5E1", bottom_color=b_col, bottom_pt=b_pt)
                ri += 1

            end_r = ri - 1
            if end_r > start_r:
                t2.cell(start_r, 0).merge(t2.cell(end_r, 0))
            _set_pptx_cell_borders(t2.cell(start_r, 0), border_color="CBD5E1", bottom_color="64748B", bottom_pt=1.5)

    if guide:
        sg = prs.slides.add_slide(blank)
        tbg = sg.shapes.add_textbox(Inches(0.5), Inches(0.28), Inches(12.3), Inches(0.6))
        pg_hdr = tbg.text_frame.paragraphs[0]
        rg_hdr = pg_hdr.add_run()
        rg_hdr.text = "How to Read This Report"
        rg_hdr.font.size = Pt(20)
        rg_hdr.font.bold = True
        rg_hdr.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
        gbox = sg.shapes.add_textbox(Inches(0.5), Inches(1.05), Inches(12.3), Inches(5.9))
        gtf = gbox.text_frame
        gtf.word_wrap = True
        for idx, item in enumerate(guide):
            p = gtf.paragraphs[0] if idx == 0 else gtf.add_paragraph()
            p.space_before = Pt(8)
            rb = p.add_run()
            rb.text = f"• {item.get('title', '')}: "
            rb.font.bold = True
            rb.font.size = Pt(12)
            rb.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
            rt = p.add_run()
            rt.text = str(item.get("text", ""))
            rt.font.size = Pt(12)
            rt.font.color.rgb = RGBColor(0x33, 0x41, 0x55)

    buf = io.BytesIO()
    prs.save(buf)
    buf.seek(0)
    return buf


def _build_docx_report(board_dir: str, origin: str, sim: dict, insights: list, guide: list) -> io.BytesIO:
    """Builds a native editable Word (.docx) report aligned with the PDF layout and chart images."""
    from docx import Document
    from docx.shared import Inches, Pt, RGBColor
    from docx.oxml import parse_xml
    from docx.oxml.ns import nsdecls

    doc = Document()
    section = doc.sections[0]
    section.page_width, section.page_height = section.page_height, section.page_width
    section.top_margin = Inches(0.45)
    section.bottom_margin = Inches(0.45)
    section.left_margin = Inches(0.45)
    section.right_margin = Inches(0.45)

    cur = sim.get("currency", "€")
    is_amt = sim.get("cost_mode") == "amount"
    t_stats = sim.get("time_stats", {})
    c_stats = sim.get("cost_amt_stats" if is_amt else "cost_pct_stats", {})
    cat_suffix = f" · {sim.get('selected_category')}" if sim.get("selected_category") else ""
    chart_images = sim.get("chart_images") or {}

    def fmt_c(v):
        return f"{cur}{round(float(v or 0)):,}" if is_amt else f"{round(float(v or 0), 2)}%"

    title_p = doc.add_paragraph()
    title_p.paragraph_format.space_after = Pt(2)
    t_run = title_p.add_run(f"Risk Management Simulation & Criticality Report — {board_dir}")
    t_run.bold = True
    t_run.font.size = Pt(17)
    t_run.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

    sub = doc.add_paragraph()
    sub.paragraph_format.space_after = Pt(8)
    s_run = sub.add_run(
        f"Iterations: {sim.get('iterations', 0)}  ·  "
        f"Mitigation Reduction: {'Enabled' if sim.get('apply_mitigation') else 'Disabled'}  ·  "
        f"Classified Risks: {sim.get('classified_count', 0)}{cat_suffix}  ·  "
        f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}"
    )
    s_run.font.size = Pt(9)
    s_run.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

    # 3 KPI Banner Cards
    kpi_tbl = doc.add_table(rows=1, cols=3)
    kpi_tbl.style = "Table Grid"
    kpi_tbl.autofit = False
    kpi_specs = [
        ("P50 (MEDIAN) EXPOSURE", f"{t_stats.get('p50', 0)}d  |  {fmt_c(c_stats.get('p50', 0))}", "F0F9FF", (0x03, 0x69, 0xA1)),
        ("P80 CONTINGENCY", f"{t_stats.get('p80', 0)}d  |  {fmt_c(c_stats.get('p80', 0))}", "FEFCE8", (0x85, 0x4D, 0x0E)),
        ("P95 WORST-CASE", f"{t_stats.get('p95', 0)}d  |  {fmt_c(c_stats.get('p95', 0))}", "FEF2F2", (0x99, 0x1B, 0x1B)),
    ]
    for ci, (lbl, val, bg_hex, fg_rgb) in enumerate(kpi_specs):
        cell = kpi_tbl.rows[0].cells[ci]
        cell.width = Inches(3.36)
        _set_docx_cell_shading(cell, bg_hex)
        _set_docx_cell_margins(cell, top=80, bottom=80, left=110, right=110)
        p1 = cell.paragraphs[0]
        p1.paragraph_format.space_after = Pt(2)
        r1 = p1.add_run(lbl)
        r1.bold = True
        r1.font.size = Pt(8)
        r1.font.color.rgb = RGBColor(*fg_rgb)
        p2 = cell.add_paragraph()
        p2.paragraph_format.space_after = Pt(0)
        r2 = p2.add_run(val)
        r2.bold = True
        r2.font.size = Pt(13)
        r2.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

    # Embedded Histogram Images (side-by-side)
    time_buf = _decode_png_data_url(chart_images.get("time_png"))
    cost_buf = _decode_png_data_url(chart_images.get("cost_png"))
    if time_buf or cost_buf:
        sp = doc.add_paragraph()
        sp.paragraph_format.space_before = Pt(4)
        sp.paragraph_format.space_after = Pt(2)
        c_tbl = doc.add_table(rows=1, cols=2)
        c_tbl.autofit = False
        c_tbl._tbl.tblPr.append(parse_xml(
            f'<w:tblBorders {nsdecls("w")}>'
            '<w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/>'
            '<w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/>'
            '</w:tblBorders>'
        ))
        for ci, buf_img in ((0, time_buf), (1, cost_buf)):
            cell = c_tbl.rows[0].cells[ci]
            cell.width = Inches(5.05)
            p_img = cell.paragraphs[0]
            p_img.paragraph_format.space_after = Pt(4)
            if buf_img:
                p_img.add_run().add_picture(buf_img, width=Inches(4.9))

    # Key Insights Box
    h_ins = doc.add_paragraph()
    h_ins.paragraph_format.space_before = Pt(6)
    h_ins.paragraph_format.space_after = Pt(3)
    ri_hdr = h_ins.add_run("Key Insights")
    ri_hdr.bold = True
    ri_hdr.font.size = Pt(11.5)
    ri_hdr.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
    for item in insights:
        p = doc.add_paragraph(style="List Bullet")
        p.paragraph_format.space_after = Pt(2)
        r_bold = p.add_run(f"{item.get('title', '')}: ")
        r_bold.bold = True
        r_bold.font.size = Pt(9)
        r_txt = p.add_run(str(item.get("text", "")))
        r_txt.font.size = Pt(9)

    # Criticality Ranking Table (Landscape 10.1 in)
    h_tbl = doc.add_paragraph()
    h_tbl.paragraph_format.space_before = Pt(8)
    h_tbl.paragraph_format.space_after = Pt(4)
    rt_hdr = h_tbl.add_run(f"Time vs. Cost Criticality Ranking ({sim.get('classified_count', 0)} Risks{cat_suffix})")
    rt_hdr.bold = True
    rt_hdr.font.size = Pt(11.5)
    rt_hdr.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

    ranking = sim.get("ranking", [])
    tbl = doc.add_table(rows=len(ranking) + 1, cols=8)
    tbl.style = "Table Grid"
    tbl.autofit = False
    headers = ["#", "Risk", "Category", "Tier (Score)", "Eff. Prob", "Expected delay", "Expected extra cost", "Mitigation"]
    col_widths = [Inches(0.38), Inches(2.42), Inches(1.35), Inches(0.95), Inches(0.65), Inches(0.85), Inches(1.30), Inches(2.20)]

    _set_docx_row_header(tbl.rows[0])
    _set_docx_row_cant_split(tbl.rows[0])
    for idx, h in enumerate(headers):
        cell = tbl.rows[0].cells[idx]
        cell.width = col_widths[idx]
        _set_docx_cell_shading(cell, "F1F5F9")
        _set_docx_cell_margins(cell, top=60, bottom=60, left=75, right=75)
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        r = p.add_run(h)
        r.bold = True
        r.font.size = Pt(8.5)
        r.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

    for i, r in enumerate(ranking, start=1):
        row_obj = tbl.rows[i]
        _set_docx_row_cant_split(row_obj)
        row = row_obj.cells
        bg_hex = "F8FAFC" if (i % 2 == 0) else "FFFFFF"
        for ci, cw in enumerate(col_widths):
            row[ci].width = cw
            _set_docx_cell_shading(row[ci], bg_hex)
            _set_docx_cell_margins(row[ci], top=50, bottom=50, left=75, right=75)

        def _set_c(ci, txt, bold=False):
            p = row[ci].paragraphs[0]
            p.text = ""
            p.paragraph_format.space_after = Pt(0)
            rn = p.add_run(str(txt))
            rn.font.size = Pt(8)
            rn.bold = bold
            rn.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

        _set_c(0, str(i))
        p_risk = row[1].paragraphs[0]
        p_risk.text = ""
        p_risk.paragraph_format.space_after = Pt(0)
        url = f"{origin}/modules/risk_management/board/{board_dir}/card/{r.get('id', '')}"
        _add_docx_hyperlink(p_risk, url, r.get("title", ""))
        id_r = p_risk.add_run(f" #{r.get('id', '')}")
        id_r.font.size = Pt(7.5)
        id_r.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)
        for rn in p_risk.runs:
            if rn.font.size is None:
                rn.font.size = Pt(8)

        _set_c(2, str(r.get("category", "")))
        _set_c(3, f"{r.get('tier', '')} ({r.get('score', 0)})", bold=True)
        _set_c(4, f"{r.get('eff_prob_pct', 0)}%")
        _set_c(5, f"{r.get('exp_time', 0)}d")
        _set_c(6, _format_report_cost(r.get("exp_cost_amount"), r.get("exp_cost_pct"), cur, is_amt))
        _set_c(7, _format_report_response(r))

    h_g = doc.add_paragraph()
    h_g.paragraph_format.space_before = Pt(10)
    h_g.paragraph_format.space_after = Pt(3)
    rg_hdr = h_g.add_run("How to Read This Report")
    rg_hdr.bold = True
    rg_hdr.font.size = Pt(11.5)
    rg_hdr.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
    for item in guide:
        p = doc.add_paragraph(style="List Bullet")
        p.paragraph_format.space_after = Pt(2)
        r_bold = p.add_run(f"{item.get('title', '')}: ")
        r_bold.bold = True
        r_bold.font.size = Pt(8.5)
        r_txt = p.add_run(str(item.get("text", "")))
        r_txt.font.size = Pt(8.5)

    buf = io.BytesIO()
    doc.save(buf)
    buf.seek(0)
    return buf


def _build_pptx_report(board_dir: str, origin: str, sim: dict, insights: list, guide: list) -> io.BytesIO:
    """Builds a native editable PowerPoint (.pptx) report aligned with the PDF layout and chart images."""
    from pptx import Presentation
    from pptx.util import Inches, Pt
    from pptx.dml.color import RGBColor
    from pptx.enum.shapes import MSO_SHAPE
    from pptx.enum.text import MSO_ANCHOR

    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    cur = sim.get("currency", "€")
    is_amt = sim.get("cost_mode") == "amount"
    t_stats = sim.get("time_stats", {})
    c_stats = sim.get("cost_amt_stats" if is_amt else "cost_pct_stats", {})
    cat_suffix = f" · {sim.get('selected_category')}" if sim.get("selected_category") else ""
    chart_images = sim.get("chart_images") or {}

    def fmt_c(v):
        return f"{cur}{round(float(v or 0)):,}" if is_amt else f"{round(float(v or 0), 2)}%"

    def add_title(slide, title_text, sub_text):
        tb = slide.shapes.add_textbox(Inches(0.5), Inches(0.28), Inches(12.3), Inches(0.85))
        tf = tb.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        r = p.add_run()
        r.text = title_text
        r.font.size = Pt(21)
        r.font.bold = True
        r.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
        p2 = tf.add_paragraph()
        r2 = p2.add_run()
        r2.text = sub_text
        r2.font.size = Pt(10.5)
        r2.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

    # Slide 1: KPI Cards + Embedded Histogram Chart Images (matching PDF & user screenshot)
    s1 = prs.slides.add_slide(blank)
    add_title(
        s1,
        f"Risk Management Simulation & Criticality Report — {board_dir}",
        f"Iterations: {sim.get('iterations', 0)} · Mitigation Reduction: {'Enabled' if sim.get('apply_mitigation') else 'Disabled'} · Classified Risks: {sim.get('classified_count', 0)}{cat_suffix}"
    )
    kpis = [
        ("P50 (MEDIAN) EXPOSURE", f"{t_stats.get('p50', 0)}d  |  {fmt_c(c_stats.get('p50', 0))}", RGBColor(0xF0, 0xF9, 0xFF), RGBColor(0x03, 0x69, 0xA1)),
        ("P80 CONTINGENCY", f"{t_stats.get('p80', 0)}d  |  {fmt_c(c_stats.get('p80', 0))}", RGBColor(0xFE, 0xFC, 0xE8), RGBColor(0x85, 0x4D, 0x0E)),
        ("P95 WORST-CASE", f"{t_stats.get('p95', 0)}d  |  {fmt_c(c_stats.get('p95', 0))}", RGBColor(0xFE, 0xF2, 0xF2), RGBColor(0x99, 0x1B, 0x1B)),
    ]
    for idx, (lbl, val, bg, fg) in enumerate(kpis):
        shp = s1.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.5 + idx * 4.2), Inches(1.22), Inches(3.95), Inches(1.05))
        shp.fill.solid()
        shp.fill.fore_color.rgb = bg
        shp.line.color.rgb = fg
        tf = shp.text_frame
        tf.word_wrap = True
        p1 = tf.paragraphs[0]
        r1 = p1.add_run()
        r1.text = lbl
        r1.font.size = Pt(10)
        r1.font.bold = True
        r1.font.color.rgb = fg
        p2 = tf.add_paragraph()
        r2 = p2.add_run()
        r2.text = val
        r2.font.size = Pt(18)
        r2.font.bold = True
        r2.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

    time_buf = _decode_png_data_url(chart_images.get("time_png"))
    cost_buf = _decode_png_data_url(chart_images.get("cost_png"))
    if time_buf:
        s1.shapes.add_picture(time_buf, Inches(0.5), Inches(2.55), width=Inches(6.05))
    if cost_buf:
        s1.shapes.add_picture(cost_buf, Inches(6.78), Inches(2.55), width=Inches(6.05))

    # Slide 2: Key Insights
    s2 = prs.slides.add_slide(blank)
    add_title(s2, "Key Insights", f"Automated exposure drivers & mitigation analysis — {board_dir}")
    ins_box = s2.shapes.add_textbox(Inches(0.5), Inches(1.3), Inches(12.3), Inches(5.7))
    itf = ins_box.text_frame
    itf.word_wrap = True
    for idx, item in enumerate(insights):
        p = itf.paragraphs[0] if idx == 0 else itf.add_paragraph()
        p.space_before = Pt(8)
        r_b = p.add_run()
        r_b.text = f"• {item.get('title', '')}: "
        r_b.font.bold = True
        r_b.font.size = Pt(13)
        r_b.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
        r_t = p.add_run()
        r_t.text = str(item.get("text", ""))
        r_t.font.size = Pt(13)
        r_t.font.color.rgb = RGBColor(0x1E, 0x29, 0x3B)

    # Slide 3+: Paginated Criticality Ranking Tables with Hyperlinks
    ranking = sim.get("ranking", [])
    per_slide = 10
    chunks = [ranking[i:i + per_slide] for i in range(0, len(ranking), per_slide)] or [[]]
    col_widths = [Inches(0.42), Inches(3.25), Inches(1.70), Inches(1.25), Inches(0.85), Inches(1.05), Inches(1.55), Inches(2.26)]
    headers = ["#", "Risk", "Category", "Tier (Score)", "Eff. Prob", "Expected delay", "Expected extra cost", "Mitigation"]

    for page_idx, chunk in enumerate(chunks):
        sr = prs.slides.add_slide(blank)
        add_title(sr, f"Time vs. Cost Criticality Ranking (Page {page_idx + 1}/{len(chunks)})", "Click any risk title to open its card in OpenBoard")
        tbl_shape = sr.shapes.add_table(len(chunk) + 1, 8, Inches(0.5), Inches(1.25), Inches(12.33), Inches(0.44 * (len(chunk) + 1)))
        tbl = tbl_shape.table
        for c_idx, w in enumerate(col_widths):
            tbl.columns[c_idx].width = w
            cell = tbl.cell(0, c_idx)
            cell.fill.solid()
            cell.fill.fore_color.rgb = RGBColor(0xF1, 0xF5, 0xF9)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = cell.text_frame.paragraphs[0]
            p.text = ""
            rn = p.add_run()
            rn.text = headers[c_idx]
            rn.font.size = Pt(9.5)
            rn.font.bold = True
            rn.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
            _set_pptx_cell_borders(cell, border_color="CBD5E1", bottom_color="64748B", bottom_pt=1.5)

        for r_idx, r in enumerate(chunk, start=1):
            abs_idx = page_idx * per_slide + r_idx
            bg_rgb = RGBColor(0xF8, 0xFA, 0xFC) if (r_idx % 2 == 0) else RGBColor(0xFF, 0xFF, 0xFF)
            vals = [
                str(abs_idx),
                None,
                str(r.get("category", "")),
                f"{r.get('tier', '')} ({r.get('score', 0)})",
                f"{r.get('eff_prob_pct', 0)}%",
                f"{r.get('exp_time', 0)}d",
                _format_report_cost(r.get("exp_cost_amount"), r.get("exp_cost_pct"), cur, is_amt),
                _format_report_response(r),
            ]
            for c_idx, val in enumerate(vals):
                cell = tbl.cell(r_idx, c_idx)
                cell.fill.solid()
                cell.fill.fore_color.rgb = bg_rgb
                cell.vertical_anchor = MSO_ANCHOR.MIDDLE
                _set_pptx_cell_borders(cell, border_color="CBD5E1")
                if c_idx == 1:
                    p = cell.text_frame.paragraphs[0]
                    p.text = ""
                    run = p.add_run()
                    run.text = r.get("title", "")
                    run.font.size = Pt(9.5)
                    run.font.bold = True
                    run.font.color.rgb = RGBColor(0x02, 0x84, 0xC7)
                    run.hyperlink.address = f"{origin}/modules/risk_management/board/{board_dir}/card/{r.get('id', '')}"
                    id_run = p.add_run()
                    id_run.text = f" #{r.get('id', '')}"
                    id_run.font.size = Pt(8.5)
                    id_run.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)
                else:
                    p = cell.text_frame.paragraphs[0]
                    p.text = ""
                    rn = p.add_run()
                    rn.text = val
                    rn.font.size = Pt(9.5)
                    rn.font.bold = (c_idx == 3)
                    rn.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

    # Final Slide: How to Read This Report
    sg = prs.slides.add_slide(blank)
    add_title(sg, "How to Read This Report", "Reference guide for interpreting Monte Carlo percentiles and risk response strategies")
    gbox = sg.shapes.add_textbox(Inches(0.5), Inches(1.35), Inches(12.3), Inches(5.6))
    gtf = gbox.text_frame
    gtf.word_wrap = True
    for idx, item in enumerate(guide):
        p = gtf.paragraphs[0] if idx == 0 else gtf.add_paragraph()
        p.space_before = Pt(8)
        rb = p.add_run()
        rb.text = f"• {item.get('title', '')}: "
        rb.font.bold = True
        rb.font.size = Pt(12)
        rt = p.add_run()
        rt.text = str(item.get("text", ""))
        rt.font.size = Pt(12)

    buf = io.BytesIO()
    prs.save(buf)
    buf.seek(0)
    return buf


@risk_management_bp.route('/api/report/export/<path:board_dir>', methods=['POST'])
def export_risk_report_file(board_dir):
    clean_dir, _ = _resolve_parent_board(board_dir)
    if not clean_dir:
        return jsonify(status="error", message="Invalid board directory"), 400

    data = request.get_json(force=True) or {}
    fmt = str(data.get("format") or "").strip().lower()
    if fmt not in ("docx", "pptx"):
        return jsonify(status="error", message="Unsupported export format"), 400

    origin = str(data.get("origin") or request.host_url.rstrip("/")).strip().rstrip("/")
    if not origin.startswith(("http://", "https://")):
        origin = request.host_url.rstrip("/")

    cmp_data = data.get("comparison_data") if isinstance(data.get("comparison_data"), dict) else None
    if cmp_data is not None:
        if fmt == "docx":
            buf = _build_comparison_docx(clean_dir, origin, cmp_data)
            return send_file(
                buf,
                as_attachment=True,
                download_name=f"risk-comparison-{clean_dir}.docx",
                mimetype="application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            )
        buf = _build_comparison_pptx(clean_dir, origin, cmp_data)
        return send_file(
            buf,
            as_attachment=True,
            download_name=f"risk-comparison-{clean_dir}.pptx",
            mimetype="application/vnd.openxmlformats-officedocument.presentationml.presentation"
        )

    sim = data.get("sim_data") if isinstance(data.get("sim_data"), dict) else {}
    insights = data.get("insights") if isinstance(data.get("insights"), list) else []
    guide = data.get("guide") if isinstance(data.get("guide"), list) else []

    if fmt == "docx":
        buf = _build_docx_report(clean_dir, origin, sim, insights, guide)
        return send_file(
            buf,
            as_attachment=True,
            download_name=f"risk-report-{clean_dir}.docx",
            mimetype="application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        )

    buf = _build_pptx_report(clean_dir, origin, sim, insights, guide)
    return send_file(
        buf,
        as_attachment=True,
        download_name=f"risk-report-{clean_dir}.pptx",
        mimetype="application/vnd.openxmlformats-officedocument.presentationml.presentation"
    )


def _html_to_clean_text(raw: str) -> str:
    """Converts Quill HTML / Markdown card content into clean readable plain text."""
    import html as html_mod
    txt = str(raw or "")
    txt = re.sub(r"</(p|div|h1|h2|h3|li|tr)>", "\n", txt, flags=re.IGNORECASE)
    txt = re.sub(r"<br\s*/?>", "\n", txt, flags=re.IGNORECASE)
    txt = re.sub(r"<li[^>]*>", "• ", txt, flags=re.IGNORECASE)
    txt = re.sub(r"<[^>]+>", "", txt)
    txt = html_mod.unescape(txt)
    lines = [ln.strip() for ln in txt.splitlines()]
    return "\n".join(ln for ln in lines if ln).strip()


def _collect_register_export_data(board_dir: str, origin: str) -> dict:
    """Collects Summary, Matrix, Assigned, Mitigation, and Unassigned sections for export."""
    clean_dir, board_path, risk_dir, parent_name, cfg = _load_board_risk_context(board_dir)
    parent_lists, parent_cards_map = _scan_parent_board(board_path, include_content=True)
    cards = _collect_risk_cards(risk_dir, cfg, board_path)

    # Read risk category descriptions
    cat_meta = {}
    excluded = {"assets", ".archive"}
    for d in sorted(os.listdir(risk_dir)):
        lp = os.path.join(risk_dir, d)
        if not os.path.isdir(lp) or d.startswith(".") or d in excluded:
            continue
        lm_path = os.path.join(lp, ".list_metadata.md")
        lm = frontmatter.load(lm_path).metadata if os.path.exists(lm_path) else {}
        cat_meta[d] = {
            "title": lm.get("title", d.rsplit("-", 1)[0]),
            "description": str(lm.get("description", "") or ""),
            "order": int(lm.get("order", 0) or 0),
        }

    classified = [c for c in cards if c["metrics"].get("classified")]
    unassigned = [c for c in cards if not c["metrics"].get("classified")]
    high_cnt = sum(1 for c in classified if c["metrics"].get("tier") == "High")
    med_hi_cnt = sum(1 for c in classified if c["metrics"].get("tier") == "Med Hi")
    exp_days = round(sum(c["metrics"].get("exp_days", 0) for c in classified), 1)
    exp_cost_pct = round(sum(c["metrics"].get("exp_cost_pct", 0) for c in classified), 1)
    exp_cost_amt = round(sum(c["metrics"].get("exp_cost_amount", 0) for c in classified))
    cur = cfg.get("cost_currency", "€")
    cost_disp = f"{cur}{exp_cost_amt:,} ({exp_cost_pct}%)" if cfg.get("cost_mode") == "amount" else f"{exp_cost_pct}% ({cur}{exp_cost_amt:,})"
    mit_req = [c for c in cards if c["risk"].get("requires_mitigation")]
    mit_done = sum(1 for c in mit_req if c["mitigation"].get("linked") and not c["mitigation"].get("missing") and c["mitigation"].get("progress", 0) >= 100)

    summary = {
        "total": len(cards),
        "classified": len(classified),
        "unassigned": len(unassigned),
        "high": high_cnt,
        "med_hi": med_hi_cnt,
        "exp_days": exp_days,
        "exp_cost_display": cost_disp,
        "mitigated_done": mit_done,
        "mitigated_total": len(mit_req),
    }

    def enrich_risk_card(c):
        mit = c["mitigation"] or {}
        mit_url = f"{origin}/board/{clean_dir}/card/{mit['card_id']}" if mit.get("linked") and not mit.get("missing") else ""
        mit_name = f"{mit['title']} (#{mit['card_id']})" if mit.get("linked") else ("—" if not c["risk"].get("requires_mitigation") else "Unlinked")
        completion = f"{mit.get('progress', 0)}%" if mit.get("linked") and not mit.get("missing") else ("0%" if c["risk"].get("requires_mitigation") else "N/A")
        return {
            "id": c["id"],
            "title": c["title"],
            "url": f"{origin}/modules/risk_management/board/{clean_dir}/card/{c['id']}",
            "strategy": str(c["risk"].get("response_strategy", "accept")).capitalize(),
            "mitigation_name": mit_name,
            "mitigation_url": mit_url,
            "completion": completion,
            "content_text": _html_to_clean_text(c.get("html") or c.get("content") or ""),
            "html": c.get("html") or c.get("content") or "",
            "tier": c["metrics"].get("tier", "Unassigned"),
            "score": c["metrics"].get("score", 0),
        }

    def group_by_category(card_list):
        grouped = {}
        for c in card_list:
            ld = c["list_dir"]
            if ld not in grouped:
                cm = cat_meta.get(ld, {"title": c["category"], "description": "", "order": c["cat_order"]})
                grouped[ld] = {"title": cm["title"], "description": cm["description"], "order": cm["order"], "cards": []}
            grouped[ld]["cards"].append(enrich_risk_card(c))
        return sorted(grouped.values(), key=lambda g: g["order"])

    # Mitigation cards from working board linked to risks
    risks_by_mit_id = {}
    for c in cards:
        mit = c.get("mitigation") or {}
        if mit.get("linked") and not mit.get("missing"):
            risks_by_mit_id.setdefault(mit["card_id"], []).append({
                "id": c["id"],
                "title": c["title"],
                "url": f"{origin}/modules/risk_management/board/{clean_dir}/card/{c['id']}",
                "strategy": str(c["risk"].get("response_strategy", "accept")).capitalize(),
            })

    parent_list_meta = {l["dir"]: l for l in parent_lists}
    mit_grouped = {}
    for cid, linked_risks in risks_by_mit_id.items():
        pc = parent_cards_map.get(cid)
        if not pc:
            continue
        ld = pc["list_dir"]
        if ld not in mit_grouped:
            pl = parent_list_meta.get(ld, {"title": pc["list_title"], "description": "", "order": pc.get("list_order", 0)})
            mit_grouped[ld] = {"title": pl["title"], "description": pl.get("description", ""), "order": pl.get("order", 0), "cards": []}
        first_r = linked_risks[0]
        mit_grouped[ld]["cards"].append({
            "id": pc["id"],
            "title": pc["title"],
            "url": f"{origin}/board/{clean_dir}/card/{pc['id']}",
            "strategy": ", ".join(sorted({r["strategy"] for r in linked_risks})),
            "linked_risk_name": f"{first_r['title']} (#{first_r['id']})" + (f" (+{len(linked_risks)-1})" if len(linked_risks) > 1 else ""),
            "linked_risk_url": first_r["url"],
            "completion": f"{pc['progress']}%",
            "content_text": _html_to_clean_text(pc.get("html") or pc.get("content") or ""),
            "html": pc.get("html") or pc.get("content") or "",
        })
    mitigation_groups = sorted(mit_grouped.values(), key=lambda g: g["order"])

    return {
        "board_dir": clean_dir,
        "board_name": parent_name,
        "config": cfg,
        "summary": summary,
        "cards": cards,
        "assigned_groups": group_by_category(classified),
        "unassigned_groups": group_by_category(unassigned),
        "mitigation_groups": mitigation_groups,
    }


def _build_register_md(data: dict, sections: set) -> str:
    s = data["summary"]
    lines = [f"# Risk Register Export — {data['board_name']} ({data['board_dir']})", ""]
    if "summary" in sections:
        lines += [
            "## Summary",
            f"- **Total:** {s['total']} | **Classified:** {s['classified']} | **Unassigned:** {s['unassigned']} | **High:** {s['high']} | **Med Hi:** {s['med_hi']}",
            f"- **Expected delay:** {s['exp_days']}d | **Expected extra cost:** {s['exp_cost_display']} | **Mitigated:** {s['mitigated_done']}/{s['mitigated_total']}",
            ""
        ]
    if "matrix" in sections:
        cfg = data["config"]
        lines.append("## Risk Matrix")
        imp_hdr = " | ".join(f"{l['label']} ({l['time_days']}d · {l['cost_pct']}%)" for l in cfg.get("impact_levels", []))
        lines.append(f"| Likelihood \\ Impact | {imp_hdr} |")
        lines.append("|" + "---|" * 6)
        for lk_lvl in reversed(cfg.get("likelihood_levels", [])):
            lk = lk_lvl["level"]
            row_cells = []
            for imp_lvl in cfg.get("impact_levels", []):
                imp = imp_lvl["level"]
                tier = cfg.get("matrix_tiers", {}).get(str(lk), ["Low"] * 5)[imp - 1]
                cell_cards = [c for c in data["cards"] if c["metrics"].get("classified") and int(c["risk"]["likelihood"]) == lk and int(c["risk"]["impact"]) == imp]
                txt = "; ".join(f"[{c['title']}]({data['origin']}/modules/risk_management/board/{data['board_dir']}/card/{c['id']}) (#{c['id']}, {c['metrics']['score']})" for c in cell_cards)
                row_cells.append(f"**{tier}**" + (f": {txt}" if txt else ""))
            lines.append(f"| **{lk_lvl['label']} ({lk_lvl['probability_pct']}%)** | " + " | ".join(row_cells) + " |")
        lines.append("")

    def append_groups(h1_title, groups, is_mitigation=False):
        lines.append(f"# {h1_title}")
        lines.append("")
        if not groups:
            lines.append("_No cards in this section._\n")
            return
        for grp in groups:
            lines.append(f"## {grp['title']}")
            if grp.get("description"):
                lines.append(grp["description"])
            lines.append("")
            for c in grp["cards"]:
                lines.append(f"### {c['title']}")
                if is_mitigation:
                    lines.append("| Working Board Card | Response Type | Linked Risk Card | Completion |")
                    lines.append("|---|---|---|---|")
                    lines.append(f"| [#{c['id']} {c['title']}]({c['url']}) | {c['strategy']} | [{c['linked_risk_name']}]({c['linked_risk_url']}) | {c['completion']} |")
                else:
                    mit_col = f"[{c['mitigation_name']}]({c['mitigation_url']})" if c["mitigation_url"] else c["mitigation_name"]
                    lines.append("| Risk Card | Response Type | Mitigation Card | Completion |")
                    lines.append("|---|---|---|---|")
                    lines.append(f"| [#{c['id']} {c['title']}]({c['url']}) | {c['strategy']} | {mit_col} | {c['completion']} |")
                lines.append("")
                if c.get("content_text"):
                    lines.append(c["content_text"])
                    lines.append("")

    if "assigned" in sections:
        append_groups("Assigned Risks", data["assigned_groups"])
    if "mitigation" in sections:
        append_groups("Mitigation Cards", data["mitigation_groups"], is_mitigation=True)
    if "unassigned" in sections:
        append_groups("Unassigned Risks", data["unassigned_groups"])
    return "\n".join(lines)


def _build_register_docx(data: dict, sections: set) -> io.BytesIO:
    from docx import Document
    from docx.shared import Pt, RGBColor
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    doc = Document()
    s = data["summary"]
    cfg = data["config"]
    doc.add_heading(f"Risk Register Export — {data['board_name']}", level=0)

    def shade_cell(cell, hex_color):
        tcPr = cell._tc.get_or_add_tcPr()
        shd = OxmlElement("w:shd")
        shd.set(qn("w:fill"), hex_color.replace("#", ""))
        tcPr.append(shd)

    if "summary" in sections:
        doc.add_heading("Summary", level=1)
        tbl = doc.add_table(rows=2, cols=8)
        tbl.style = "Table Grid"
        hdrs = ["Total", "Classified", "Unassigned", "High", "Med Hi", "Expected delay", "Expected extra cost", "Mitigated"]
        vals = [str(s["total"]), str(s["classified"]), str(s["unassigned"]), str(s["high"]), str(s["med_hi"]), f"{s['exp_days']}d", s["exp_cost_display"], f"{s['mitigated_done']}/{s['mitigated_total']}"]
        for i, h in enumerate(hdrs):
            tbl.rows[0].cells[i].text = h
            tbl.rows[1].cells[i].text = vals[i]

    if "matrix" in sections:
        doc.add_heading("Risk Matrix", level=1)
        tier_hex = {"Low": "00A651", "Low Med": "8DC63F", "Medium": "FFF200", "Med Hi": "F7941D", "High": "ED1C24"}
        mtbl = doc.add_table(rows=6, cols=6)
        mtbl.style = "Table Grid"
        mtbl.rows[0].cells[0].text = "Likelihood / Impact"
        for i, imp_l in enumerate(cfg.get("impact_levels", []), start=1):
            mtbl.rows[0].cells[i].text = f"{imp_l['label']}\n{imp_l['time_days']}d · {imp_l['cost_pct']}%"
        for r_idx, lk_l in enumerate(reversed(cfg.get("likelihood_levels", [])), start=1):
            lk = lk_l["level"]
            mtbl.rows[r_idx].cells[0].text = f"{lk_l['label']}\n{lk_l['probability_pct']}%"
            for c_idx, imp_l in enumerate(cfg.get("impact_levels", []), start=1):
                imp = imp_l["level"]
                tier = cfg.get("matrix_tiers", {}).get(str(lk), ["Low"] * 5)[imp - 1]
                cell = mtbl.rows[r_idx].cells[c_idx]
                shade_cell(cell, tier_hex.get(tier, "FFFFFF"))
                cell_cards = [c for c in data["cards"] if c["metrics"].get("classified") and int(c["risk"]["likelihood"]) == lk and int(c["risk"]["impact"]) == imp]
                p = cell.paragraphs[0]
                rt = p.add_run(tier.upper())
                rt.bold = True
                rt.font.size = Pt(8)
                if tier in ("High", "Low"):
                    rt.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
                for cc in cell_cards:
                    p2 = cell.add_paragraph()
                    rc = p2.add_run(f"• {cc['title']} (#{cc['id']}, {cc['metrics']['score']})")
                    rc.font.size = Pt(7.5)
                    if tier in ("High", "Low"):
                        rc.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    def add_card_groups(h1_title, groups, is_mitigation=False):
        doc.add_heading(h1_title, level=1)
        if not groups:
            doc.add_paragraph("No cards in this section.")
            return
        for grp in groups:
            doc.add_heading(grp["title"], level=2)
            if grp.get("description"):
                doc.add_paragraph(grp["description"])
            for c in grp["cards"]:
                doc.add_heading(c["title"], level=3)
                tbl = doc.add_table(rows=2, cols=4)
                tbl.style = "Table Grid"
                if is_mitigation:
                    hdrs = ["Working Board Card", "Response Type", "Linked Risk Card", "Completion"]
                    for idx, h in enumerate(hdrs):
                        tbl.rows[0].cells[idx].text = h
                    p0 = tbl.rows[1].cells[0].paragraphs[0]
                    _add_docx_hyperlink(p0, c["url"], f"#{c['id']} {c['title']}")
                    tbl.rows[1].cells[1].text = c["strategy"]
                    p2 = tbl.rows[1].cells[2].paragraphs[0]
                    _add_docx_hyperlink(p2, c["linked_risk_url"], c["linked_risk_name"])
                    tbl.rows[1].cells[3].text = c["completion"]
                else:
                    hdrs = ["Risk Card", "Response Type", "Mitigation Card", "Completion"]
                    for idx, h in enumerate(hdrs):
                        tbl.rows[0].cells[idx].text = h
                    p0 = tbl.rows[1].cells[0].paragraphs[0]
                    _add_docx_hyperlink(p0, c["url"], f"#{c['id']} {c['title']}")
                    tbl.rows[1].cells[1].text = c["strategy"]
                    p2 = tbl.rows[1].cells[2].paragraphs[0]
                    if c["mitigation_url"]:
                        _add_docx_hyperlink(p2, c["mitigation_url"], c["mitigation_name"])
                    else:
                        p2.text = c["mitigation_name"]
                    tbl.rows[1].cells[3].text = c["completion"]
                if c.get("content_text"):
                    doc.add_paragraph(c["content_text"])

    if "assigned" in sections:
        add_card_groups("Assigned Risks", data["assigned_groups"])
    if "mitigation" in sections:
        add_card_groups("Mitigation Cards", data["mitigation_groups"], is_mitigation=True)
    if "unassigned" in sections:
        add_card_groups("Unassigned Risks", data["unassigned_groups"])

    buf = io.BytesIO()
    doc.save(buf)
    buf.seek(0)
    return buf


def _build_register_pptx(data: dict, sections: set) -> io.BytesIO:
    from pptx import Presentation
    from pptx.util import Inches, Pt
    from pptx.dml.color import RGBColor
    from pptx.enum.shapes import MSO_SHAPE

    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]
    s = data["summary"]
    cfg = data["config"]

    def add_header(slide, title, sub=""):
        tb = slide.shapes.add_textbox(Inches(0.5), Inches(0.25), Inches(12.3), Inches(0.8))
        tf = tb.text_frame
        tf.word_wrap = True
        r = tf.paragraphs[0].add_run()
        r.text = title
        r.font.size = Pt(20)
        r.font.bold = True
        r.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
        if sub:
            p2 = tf.add_paragraph()
            r2 = p2.add_run()
            r2.text = sub
            r2.font.size = Pt(11)
            r2.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

    if "summary" in sections:
        sl = prs.slides.add_slide(blank)
        add_header(sl, f"Risk Register Summary — {data['board_name']}", f"Board: {data['board_dir']}")
        items = [
            ("Total", str(s["total"])), ("Classified", str(s["classified"])), ("Unassigned", str(s["unassigned"])),
            ("High", str(s["high"])), ("Med Hi", str(s["med_hi"])),
            ("Expected delay", f"{s['exp_days']}d"), ("Expected extra cost", s["exp_cost_display"]),
            ("Mitigated", f"{s['mitigated_done']}/{s['mitigated_total']}")
        ]
        for idx, (lbl, val) in enumerate(items):
            col = idx % 4
            row = idx // 4
            shp = sl.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.5 + col * 3.12), Inches(1.4 + row * 1.6), Inches(2.9), Inches(1.3))
            shp.fill.solid()
            shp.fill.fore_color.rgb = RGBColor(0xF8, 0xFA, 0xFC)
            shp.line.color.rgb = RGBColor(0xCB, 0xD5, 0xE1)
            tf = shp.text_frame
            tf.word_wrap = True
            r1 = tf.paragraphs[0].add_run()
            r1.text = lbl
            r1.font.size = Pt(11)
            r1.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)
            p2 = tf.add_paragraph()
            r2 = p2.add_run()
            r2.text = val
            r2.font.size = Pt(20)
            r2.font.bold = True
            r2.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

    if "matrix" in sections:
        sl = prs.slides.add_slide(blank)
        add_header(sl, f"5×5 Risk Matrix — {data['board_name']}")
        tier_rgb = {
            "Low": RGBColor(0x00, 0xA6, 0x51), "Low Med": RGBColor(0x8D, 0xC6, 0x3F),
            "Medium": RGBColor(0xFF, 0xF2, 0x00), "Med Hi": RGBColor(0xF7, 0x94, 0x1D), "High": RGBColor(0xED, 0x1C, 0x24)
        }
        tbl = sl.shapes.add_table(6, 6, Inches(0.4), Inches(1.1), Inches(12.5), Inches(6.0)).table
        tbl.cell(0, 0).text = "Likelihood / Impact"
        for i, imp_l in enumerate(cfg.get("impact_levels", []), start=1):
            tbl.cell(0, i).text = f"{imp_l['label']} ({imp_l['time_days']}d · {imp_l['cost_pct']}%)"
        for r_idx, lk_l in enumerate(reversed(cfg.get("likelihood_levels", [])), start=1):
            lk = lk_l["level"]
            tbl.cell(r_idx, 0).text = f"{lk_l['label']} ({lk_l['probability_pct']}%)"
            for c_idx, imp_l in enumerate(cfg.get("impact_levels", []), start=1):
                imp = imp_l["level"]
                tier = cfg.get("matrix_tiers", {}).get(str(lk), ["Low"] * 5)[imp - 1]
                cell = tbl.cell(r_idx, c_idx)
                cell.fill.solid()
                cell.fill.fore_color.rgb = tier_rgb.get(tier, RGBColor(0xFF, 0xFF, 0xFF))
                cell_cards = [c for c in data["cards"] if c["metrics"].get("classified") and int(c["risk"]["likelihood"]) == lk and int(c["risk"]["impact"]) == imp]
                lines_txt = [tier.upper()] + [f"• {cc['title']} (#{cc['id']})" for cc in cell_cards[:4]]
                if len(cell_cards) > 4:
                    lines_txt.append(f"+{len(cell_cards) - 4} more")
                cell.text = "\n".join(lines_txt)
                for p in cell.text_frame.paragraphs:
                    for r in p.runs:
                        r.font.size = Pt(8)
                        if tier in ("High", "Low"):
                            r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    def add_pptx_groups(h1_title, groups, is_mitigation=False):
        for grp in groups:
            for c in grp["cards"]:
                sl = prs.slides.add_slide(blank)
                add_header(sl, f"{h1_title} — {grp['title']}", grp.get("description", ""))
                tb = sl.shapes.add_textbox(Inches(0.5), Inches(1.15), Inches(12.3), Inches(0.45))
                r = tb.text_frame.paragraphs[0].add_run()
                r.text = c["title"]
                r.font.size = Pt(16)
                r.font.bold = True
                tbl = sl.shapes.add_table(2, 4, Inches(0.5), Inches(1.7), Inches(12.3), Inches(1.0)).table
                hdrs = ["Working Board Card" if is_mitigation else "Risk Card", "Response Type", "Linked Risk Card" if is_mitigation else "Mitigation Card", "Completion"]
                for i, h in enumerate(hdrs):
                    tbl.cell(0, i).text = h
                r0 = tbl.cell(1, 0).text_frame.paragraphs[0].add_run()
                r0.text = f"#{c['id']} {c['title']}"
                r0.font.color.rgb = RGBColor(0x02, 0x84, 0xC7)
                r0.hyperlink.address = c["url"]
                tbl.cell(1, 1).text = c["strategy"]
                if is_mitigation:
                    r2 = tbl.cell(1, 2).text_frame.paragraphs[0].add_run()
                    r2.text = c["linked_risk_name"]
                    r2.font.color.rgb = RGBColor(0x02, 0x84, 0xC7)
                    r2.hyperlink.address = c["linked_risk_url"]
                elif c["mitigation_url"]:
                    r2 = tbl.cell(1, 2).text_frame.paragraphs[0].add_run()
                    r2.text = c["mitigation_name"]
                    r2.font.color.rgb = RGBColor(0x02, 0x84, 0xC7)
                    r2.hyperlink.address = c["mitigation_url"]
                else:
                    tbl.cell(1, 2).text = c["mitigation_name"]
                tbl.cell(1, 3).text = c["completion"]
                body_box = sl.shapes.add_textbox(Inches(0.5), Inches(2.9), Inches(12.3), Inches(4.2))
                btf = body_box.text_frame
                btf.word_wrap = True
                br = btf.paragraphs[0].add_run()
                br.text = c.get("content_text") or "No description."
                br.font.size = Pt(12)

    if "assigned" in sections:
        add_pptx_groups("Assigned Risks", data["assigned_groups"])
    if "mitigation" in sections:
        add_pptx_groups("Mitigation Cards", data["mitigation_groups"], is_mitigation=True)
    if "unassigned" in sections:
        add_pptx_groups("Unassigned Risks", data["unassigned_groups"])

    buf = io.BytesIO()
    prs.save(buf)
    buf.seek(0)
    return buf


@risk_management_bp.route('/api/register/export_data/<path:board_dir>', methods=['GET'])
def get_register_export_data(board_dir):
    origin = str(request.args.get("origin") or request.host_url.rstrip("/")).strip().rstrip("/")
    if not origin.startswith(("http://", "https://")):
        origin = request.host_url.rstrip("/")
    data = _collect_register_export_data(board_dir, origin)
    return jsonify(status="ok", data=data)


@risk_management_bp.route('/api/register/export/<path:board_dir>', methods=['POST'])
def export_risk_register_file(board_dir):
    clean_dir, _ = _resolve_parent_board(board_dir)
    if not clean_dir:
        return jsonify(status="error", message="Invalid board directory"), 400

    req = request.get_json(force=True) or {}
    fmt = str(req.get("format") or "").strip().lower()
    if fmt not in ("md", "docx", "pptx"):
        return jsonify(status="error", message="Unsupported export format"), 400

    sections = set(req.get("sections") or ["summary", "matrix", "assigned", "mitigation", "unassigned"])
    origin = str(req.get("origin") or request.host_url.rstrip("/")).strip().rstrip("/")
    if not origin.startswith(("http://", "https://")):
        origin = request.host_url.rstrip("/")

    data = _collect_register_export_data(clean_dir, origin)
    data["origin"] = origin

    if fmt == "md":
        md_text = _build_register_md(data, sections)
        buf = io.BytesIO(md_text.encode("utf-8"))
        return send_file(buf, as_attachment=True, download_name=f"risk-register-{clean_dir}.md", mimetype="text/markdown")
    if fmt == "docx":
        buf = _build_register_docx(data, sections)
        return send_file(buf, as_attachment=True, download_name=f"risk-register-{clean_dir}.docx", mimetype="application/vnd.openxmlformats-officedocument.wordprocessingml.document")

    buf = _build_register_pptx(data, sections)
    return send_file(buf, as_attachment=True, download_name=f"risk-register-{clean_dir}.pptx", mimetype="application/vnd.openxmlformats-officedocument.presentationml.presentation")


# ------------------------------------------------------------------
# Collaborative Risk Response Session
# ------------------------------------------------------------------
import threading

_RESPONSE_SESSION_LOCK = threading.Lock()
RESPONSE_SESSION_FILENAME = "response_session.json"


def _default_response_session() -> dict:
    return {
        "status": "locked",
        "coordinator": "",
        "active_card_id": "",
        "votes": {},
        "version": 1,
    }


def _load_response_session(risk_dir: str) -> dict:
    session_path = os.path.join(risk_dir, RESPONSE_SESSION_FILENAME)
    if not is_safe_path(risk_dir, session_path) or not os.path.exists(session_path):
        return _default_response_session()
    try:
        with open(session_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            return _default_response_session()
        base = _default_response_session()
        base.update(data)
        if not isinstance(base.get("votes"), dict):
            base["votes"] = {}
        base["version"] = int(base.get("version") or 1)
        return base
    except Exception:
        return _default_response_session()


def _save_response_session(risk_dir: str, session_data: dict) -> dict:
    session_path = os.path.join(risk_dir, RESPONSE_SESSION_FILENAME)
    if not is_safe_path(risk_dir, session_path):
        raise ValueError("Invalid session path")
    session_data["version"] = int(session_data.get("version") or 1) + 1
    tmp_path = f"{session_path}.tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(session_data, f, indent=2, ensure_ascii=False)
    os.replace(tmp_path, session_path)
    return session_data


def _find_risk_card_path(risk_dir: str, card_id: str):
    target_id = str(card_id or "").strip()
    if not target_id:
        return None
    excluded = {"assets", ".archive"}
    for d in os.listdir(risk_dir):
        lp = os.path.join(risk_dir, d)
        if not os.path.isdir(lp) or d.startswith(".") or d in excluded:
            continue
        for f in os.listdir(lp):
            if not f.endswith(".md") or f.startswith("."):
                continue
            fp = os.path.join(lp, f)
            if not is_safe_path(risk_dir, fp):
                continue
            try:
                post = frontmatter.load(fp)
                cid = str((post.metadata or {}).get("id") or f.rsplit("-", 1)[-1].replace(".md", "")).strip()
                if cid == target_id:
                    return fp
            except Exception:
                continue
    return None


@risk_management_bp.route('/response/<board_dir>')
def risk_response_view(board_dir):
    clean_dir, board_path, risk_dir, parent_name, cfg = _load_board_risk_context(board_dir)
    cards = _collect_risk_cards(risk_dir, cfg, board_path)
    with _RESPONSE_SESSION_LOCK:
        session = _load_response_session(risk_dir)
    return render_template(
        'risk_response.html',
        board_dir=clean_dir,
        board_name=f"{parent_name} — Risk Response",
        cards=cards,
        session=session,
        risk_config=cfg
    )


@risk_management_bp.route('/api/response-session/<path:board_dir>/state', methods=['GET'])
def get_response_session_state(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    if not os.path.isdir(risk_dir):
        return jsonify(status="error", message="Risk register not initialized"), 404

    client_version = request.args.get("version", type=int)
    with _RESPONSE_SESSION_LOCK:
        session = _load_response_session(risk_dir)
    if client_version is not None and client_version == session.get("version"):
        return jsonify(status="ok", unchanged=True, version=session.get("version"))

    cfg_path = os.path.join(risk_dir, "risk_config.json")
    cfg = json.load(open(cfg_path, "r", encoding="utf-8")) if os.path.exists(cfg_path) else _load_default_config()
    cards = _collect_risk_cards(risk_dir, cfg, board_path)
    return jsonify(status="ok", unchanged=False, session=session, cards=cards)


@risk_management_bp.route('/api/response-session/<path:board_dir>/launch', methods=['POST'])
def launch_response_session(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    if not user_name:
        return jsonify(status="error", message="User name is required"), 400

    with _RESPONSE_SESSION_LOCK:
        session = _load_response_session(risk_dir)
        if session.get("status") == "launched" and session.get("coordinator") and session.get("coordinator") != user_name:
            return jsonify(status="error", message=f"Session already launched by {session['coordinator']}"), 403
        session["status"] = "launched"
        session["coordinator"] = user_name
        session = _save_response_session(risk_dir, session)
    return jsonify(status="ok", session=session)


@risk_management_bp.route('/api/response-session/<path:board_dir>/lock', methods=['POST'])
def lock_response_session(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()

    with _RESPONSE_SESSION_LOCK:
        session = _load_response_session(risk_dir)
        if session.get("coordinator") and user_name != session.get("coordinator"):
            return jsonify(status="error", message="Only the coordinator can lock the session"), 403
        session["status"] = "locked"
        session["active_card_id"] = ""
        session = _save_response_session(risk_dir, session)
    return jsonify(status="ok", session=session)


@risk_management_bp.route('/api/response-session/<path:board_dir>/highlight', methods=['POST'])
def highlight_response_card(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    card_id = str(data.get("card_id") or "").strip()

    with _RESPONSE_SESSION_LOCK:
        session = _load_response_session(risk_dir)
        if session.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if session.get("coordinator") and user_name != session.get("coordinator"):
            return jsonify(status="error", message="Only the coordinator can highlight a risk"), 403
        session["active_card_id"] = card_id
        session = _save_response_session(risk_dir, session)
    return jsonify(status="ok", session=session)


@risk_management_bp.route('/api/response-session/<path:board_dir>/vote', methods=['POST'])
def vote_response_card(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    card_id = str(data.get("card_id") or "").strip()
    strategy = str(data.get("strategy") or "").strip().lower()
    reason = str(data.get("reason") or "").strip()

    if not user_name or not card_id or strategy not in VALID_STRATEGIES:
        return jsonify(status="error", message="Missing or invalid vote parameters"), 400
    if not reason:
        return jsonify(status="error", message="Please provide a reason for your selection"), 400

    with _RESPONSE_SESSION_LOCK:
        session = _load_response_session(risk_dir)
        if session.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        votes = session.setdefault("votes", {})
        card_votes = votes.setdefault(card_id, {})
        card_votes[user_name] = {
            "strategy": strategy,
            "reason": reason,
            "updated_at": datetime.utcnow().isoformat() + "Z",
        }
        session = _save_response_session(risk_dir, session)
    return jsonify(status="ok", session=session)


@risk_management_bp.route('/api/response-session/<path:board_dir>/finalize', methods=['POST'])
def finalize_response_card(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    card_id = str(data.get("card_id") or "").strip()
    strategy = str(data.get("strategy") or "").strip().lower()
    reason = str(data.get("reason") or "").strip()

    if not card_id or strategy not in VALID_STRATEGIES:
        return jsonify(status="error", message="Missing or invalid finalize parameters"), 400

    with _RESPONSE_SESSION_LOCK:
        session = _load_response_session(risk_dir)
        if session.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if session.get("coordinator") and user_name != session.get("coordinator"):
            return jsonify(status="error", message="Only the coordinator can finalize a risk response"), 403

        card_path = _find_risk_card_path(risk_dir, card_id)
        if not card_path:
            return jsonify(status="error", message="Risk card not found"), 404

        post = frontmatter.load(card_path)
        r_meta = dict(post.metadata.get("risk", {})) if isinstance(post.metadata.get("risk"), dict) else {}
        r_meta["response_strategy"] = strategy
        r_meta["response_reason"] = reason
        r_meta["requires_mitigation"] = strategy in ("avoid", "mitigate", "transfer")
        post.metadata["risk"] = r_meta
        with open(card_path, "w", encoding="utf-8") as f:
            frontmatter.dump(post, f, sort_keys=False)

        session = _save_response_session(risk_dir, session)

    cfg_path = os.path.join(risk_dir, "risk_config.json")
    cfg = json.load(open(cfg_path, "r", encoding="utf-8")) if os.path.exists(cfg_path) else _load_default_config()
    cards = _collect_risk_cards(risk_dir, cfg, board_path)
    updated_card = next((c for c in cards if c["id"] == card_id), None)
    return jsonify(status="ok", session=session, card=updated_card)


@risk_management_bp.route('/api/response-session/<path:board_dir>/reopen', methods=['POST'])
def reopen_response_card(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    card_id = str(data.get("card_id") or "").strip()

    if not card_id:
        return jsonify(status="error", message="Missing card_id"), 400

    with _RESPONSE_SESSION_LOCK:
        session = _load_response_session(risk_dir)
        if session.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if session.get("coordinator") and user_name != session.get("coordinator"):
            return jsonify(status="error", message="Only the coordinator can reopen a risk"), 403

        card_path = _find_risk_card_path(risk_dir, card_id)
        if not card_path:
            return jsonify(status="error", message="Risk card not found"), 404

        post = frontmatter.load(card_path)
        r_meta = dict(post.metadata.get("risk", {})) if isinstance(post.metadata.get("risk"), dict) else {}
        r_meta["response_strategy"] = "undefined"
        r_meta["response_reason"] = ""
        r_meta["requires_mitigation"] = False
        post.metadata["risk"] = r_meta
        with open(card_path, "w", encoding="utf-8") as f:
            frontmatter.dump(post, f, sort_keys=False)

        session["active_card_id"] = card_id
        session = _save_response_session(risk_dir, session)

    return jsonify(status="ok", session=session)


# ------------------------------------------------------------------
# Collaborative Risk Matrix Session
# ------------------------------------------------------------------
_MATRIX_SESSION_LOCK = threading.Lock()
MATRIX_SESSION_FILENAME = "matrix_session.json"


def _load_matrix_session(risk_dir: str) -> dict:
    session_path = os.path.join(risk_dir, MATRIX_SESSION_FILENAME)
    if not is_safe_path(risk_dir, session_path) or not os.path.exists(session_path):
        return _default_response_session()
    try:
        with open(session_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            return _default_response_session()
        base = _default_response_session()
        base.update(data)
        if not isinstance(base.get("votes"), dict):
            base["votes"] = {}
        base["version"] = int(base.get("version") or 1)
        return base
    except Exception:
        return _default_response_session()


def _save_matrix_session(risk_dir: str, session_data: dict) -> dict:
    session_path = os.path.join(risk_dir, MATRIX_SESSION_FILENAME)
    if not is_safe_path(risk_dir, session_path):
        raise ValueError("Invalid session path")
    session_data["version"] = int(session_data.get("version") or 1) + 1
    tmp_path = f"{session_path}.tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(session_data, f, indent=2, ensure_ascii=False)
    os.replace(tmp_path, session_path)
    return session_data


@risk_management_bp.route('/api/matrix-session/<path:board_dir>/state', methods=['GET'])
def get_matrix_session_state(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    if not os.path.isdir(risk_dir):
        return jsonify(status="error", message="Risk register not initialized"), 404

    client_version = request.args.get("version", type=int)
    with _MATRIX_SESSION_LOCK:
        session = _load_matrix_session(risk_dir)
    if client_version is not None and client_version == session.get("version"):
        return jsonify(status="ok", unchanged=True, version=session.get("version"))

    cfg_path = os.path.join(risk_dir, "risk_config.json")
    cfg = json.load(open(cfg_path, "r", encoding="utf-8")) if os.path.exists(cfg_path) else _load_default_config()
    cards = _collect_risk_cards(risk_dir, cfg, board_path)
    return jsonify(status="ok", unchanged=False, session=session, cards=cards)


@risk_management_bp.route('/api/matrix-session/<path:board_dir>/launch', methods=['POST'])
def launch_matrix_session(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    if not user_name:
        return jsonify(status="error", message="User name is required"), 400

    with _MATRIX_SESSION_LOCK:
        session = _load_matrix_session(risk_dir)
        if session.get("status") == "launched" and session.get("coordinator") and session.get("coordinator") != user_name:
            return jsonify(status="error", message=f"Session already launched by {session['coordinator']}"), 403
        session["status"] = "launched"
        session["coordinator"] = user_name
        session = _save_matrix_session(risk_dir, session)
    return jsonify(status="ok", session=session)


@risk_management_bp.route('/api/matrix-session/<path:board_dir>/lock', methods=['POST'])
def lock_matrix_session(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()

    with _MATRIX_SESSION_LOCK:
        session = _load_matrix_session(risk_dir)
        if session.get("coordinator") and user_name != session.get("coordinator"):
            return jsonify(status="error", message="Only the coordinator can lock the session"), 403
        session["status"] = "locked"
        session["active_card_id"] = ""
        session = _save_matrix_session(risk_dir, session)
    return jsonify(status="ok", session=session)


@risk_management_bp.route('/api/matrix-session/<path:board_dir>/highlight', methods=['POST'])
def highlight_matrix_card(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    card_id = str(data.get("card_id") or "").strip()

    with _MATRIX_SESSION_LOCK:
        session = _load_matrix_session(risk_dir)
        if session.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if session.get("coordinator") and user_name != session.get("coordinator"):
            return jsonify(status="error", message="Only the coordinator can highlight a risk"), 403
        session["active_card_id"] = card_id
        session = _save_matrix_session(risk_dir, session)
    return jsonify(status="ok", session=session)


@risk_management_bp.route('/api/matrix-session/<path:board_dir>/vote', methods=['POST'])
def vote_matrix_card(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    card_id = str(data.get("card_id") or "").strip()
    reason = str(data.get("reason") or "").strip()
    try:
        lk = int(data.get("likelihood") or 0)
        imp = int(data.get("impact") or 0)
    except (ValueError, TypeError):
        lk, imp = 0, 0

    if not user_name or not card_id or lk < 1 or lk > 5 or imp < 1 or imp > 5:
        return jsonify(status="error", message="Missing or invalid vote parameters"), 400
    if not reason:
        return jsonify(status="error", message="Please provide a reason for your classification"), 400

    t_imp = max(1, min(5, int(data.get("time_impact") or imp)))
    c_imp = max(1, min(5, int(data.get("cost_impact") or imp)))

    with _MATRIX_SESSION_LOCK:
        session = _load_matrix_session(risk_dir)
        if session.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        votes = session.setdefault("votes", {})
        card_votes = votes.setdefault(card_id, {})
        card_votes[user_name] = {
            "likelihood": lk,
            "impact": imp,
            "time_impact": t_imp,
            "cost_impact": c_imp,
            "reason": reason,
            "updated_at": datetime.utcnow().isoformat() + "Z",
        }
        session = _save_matrix_session(risk_dir, session)
    return jsonify(status="ok", session=session)


@risk_management_bp.route('/api/matrix-session/<path:board_dir>/finalize', methods=['POST'])
def finalize_matrix_card(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    card_id = str(data.get("card_id") or "").strip()
    reason = str(data.get("reason") or "").strip()
    try:
        lk = int(data.get("likelihood") or 0)
        imp = int(data.get("impact") or 0)
    except (ValueError, TypeError):
        lk, imp = 0, 0

    if not card_id or lk < 1 or lk > 5 or imp < 1 or imp > 5:
        return jsonify(status="error", message="Missing or invalid finalize parameters"), 400

    t_imp = max(1, min(5, int(data.get("time_impact") or imp)))
    c_imp = max(1, min(5, int(data.get("cost_impact") or imp)))

    with _MATRIX_SESSION_LOCK:
        session = _load_matrix_session(risk_dir)
        if session.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if session.get("coordinator") and user_name != session.get("coordinator"):
            return jsonify(status="error", message="Only the coordinator can finalize a risk classification"), 403

        card_path = _find_risk_card_path(risk_dir, card_id)
        if not card_path:
            return jsonify(status="error", message="Risk card not found"), 404

        post = frontmatter.load(card_path)
        r_meta = dict(post.metadata.get("risk", {})) if isinstance(post.metadata.get("risk"), dict) else {}
        r_meta["likelihood"] = lk
        r_meta["impact"] = imp
        r_meta["time_impact"] = t_imp
        r_meta["cost_impact"] = c_imp
        r_meta["matrix_reason"] = reason
        post.metadata["risk"] = r_meta
        with open(card_path, "w", encoding="utf-8") as f:
            frontmatter.dump(post, f, sort_keys=False)

        session = _save_matrix_session(risk_dir, session)

    cfg_path = os.path.join(risk_dir, "risk_config.json")
    cfg = json.load(open(cfg_path, "r", encoding="utf-8")) if os.path.exists(cfg_path) else _load_default_config()
    cards = _collect_risk_cards(risk_dir, cfg, board_path)
    updated_card = next((c for c in cards if c["id"] == card_id), None)
    return jsonify(status="ok", session=session, card=updated_card)


@risk_management_bp.route('/api/matrix-session/<path:board_dir>/reopen', methods=['POST'])
def reopen_matrix_card(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    risk_dir = os.path.join(board_path, f".{MODULE_ID}")
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    card_id = str(data.get("card_id") or "").strip()

    if not card_id:
        return jsonify(status="error", message="Missing card_id"), 400

    with _MATRIX_SESSION_LOCK:
        session = _load_matrix_session(risk_dir)
        if session.get("status") != "launched":
            return jsonify(status="error", message="Session is locked"), 400
        if session.get("coordinator") and user_name != session.get("coordinator"):
            return jsonify(status="error", message="Only the coordinator can reopen a risk"), 403

        card_path = _find_risk_card_path(risk_dir, card_id)
        if not card_path:
            return jsonify(status="error", message="Risk card not found"), 404

        post = frontmatter.load(card_path)
        r_meta = dict(post.metadata.get("risk", {})) if isinstance(post.metadata.get("risk"), dict) else {}
        r_meta["likelihood"] = ""
        r_meta["impact"] = ""
        r_meta["time_impact"] = ""
        r_meta["cost_impact"] = ""
        r_meta["matrix_reason"] = ""
        post.metadata["risk"] = r_meta
        with open(card_path, "w", encoding="utf-8") as f:
            frontmatter.dump(post, f, sort_keys=False)

        session["active_card_id"] = card_id
        session = _save_matrix_session(risk_dir, session)

    return jsonify(status="ok", session=session)
