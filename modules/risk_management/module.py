import os
import io
import re
import json
import uuid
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
        with open(cfg_path, "w", encoding="utf-8") as f:
            json.dump(_load_default_config(), f, indent=2)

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
                cards.append({
                    "id": meta.get("id") or f.rsplit("-", 1)[-1].replace(".md", ""),
                    "filename": f,
                    "list_dir": d,
                    "category": cat_title,
                    "cat_order": cat_order,
                    "title": card_title,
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
        if strat in ("avoid", "accept", "undefined"):
            eff_prob = base_prob
        else:
            mit_prog = (c["mitigation"]["progress"] / 100.0) if (apply_mitigation and c["mitigation"]["linked"] and not c["mitigation"].get("missing")) else 0.0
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
    for _ in range(iterations):
        t_sum = 0.0
        cp_sum = 0.0
        ca_sum = 0.0
        for item in sim_items:
            if random.random() <= item["prob"]:
                # Slight triangular spread (0.85x..1.15x) around calibrated impact
                factor = random.triangular(0.85, 1.15, 1.0)
                t_sum += item["time_days"] * factor
                cp_sum += item["cost_pct"] * factor
                ca_sum += item["cost_amount"] * factor
        time_samples.append(t_sum)
        cost_pct_samples.append(cp_sum)
        cost_amt_samples.append(ca_sum)

    ranking = []
    for item in sim_items:
        c = item["card"]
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
            "response_strategy": c["risk"].get("response_strategy", "accept"),
            "mitigation_status": c["mitigation"]["status"] if c["risk"].get("requires_mitigation") else "Not Required",
            "mitigation_progress": c["mitigation"]["progress"] if c["mitigation"]["linked"] else 0,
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
        ranking=ranking,
    )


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
    if strat in ("avoid", "mitigate", "transfer"):
        prog = r.get("mitigation_progress") or 0
        prog_str = f" ({prog}%)" if prog else ""
        return f"{label} · {r.get('mitigation_status', 'Unlinked')}{prog_str}"
    return label


def _build_docx_report(board_dir: str, origin: str, sim: dict, insights: list, guide: list) -> io.BytesIO:
    """Builds a native editable Word (.docx) report with tables and clickable hyperlinks."""
    from docx import Document
    from docx.shared import Pt, RGBColor

    doc = Document()
    cur = sim.get("currency", "€")
    is_amt = sim.get("cost_mode") == "amount"
    t_stats = sim.get("time_stats", {})
    c_stats = sim.get("cost_amt_stats" if is_amt else "cost_pct_stats", {})

    def fmt_c(v):
        return f"{cur}{round(float(v or 0)):,}" if is_amt else f"{round(float(v or 0), 2)}%"

    doc.add_heading(f"Risk Management Simulation & Criticality Report — {board_dir}", level=0)
    sub = doc.add_paragraph(
        f"Iterations: {sim.get('iterations', 0)}  |  "
        f"Mitigation Reduction: {'Enabled' if sim.get('apply_mitigation') else 'Disabled'}  |  "
        f"Classified Risks: {sim.get('classified_count', 0)}  |  "
        f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}"
    )
    sub.runs[0].font.size = Pt(9.5)
    sub.runs[0].font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

    doc.add_heading("Contingency Exposure Summary", level=1)
    sum_tbl = doc.add_table(rows=4, cols=3)
    sum_tbl.style = "Table Grid"
    for idx, h in enumerate(["Percentile", "Schedule Delay (Days)", "Cost Exposure"]):
        sum_tbl.rows[0].cells[idx].text = h
    for r_idx, (lbl, key) in enumerate([("P50 (Median)", "p50"), ("P80 (Contingency)", "p80"), ("P95 (Worst-Case)", "p95")], start=1):
        sum_tbl.rows[r_idx].cells[0].text = lbl
        sum_tbl.rows[r_idx].cells[1].text = f"{t_stats.get(key, 0)}d"
        sum_tbl.rows[r_idx].cells[2].text = fmt_c(c_stats.get(key, 0))

    doc.add_heading("Key Insights", level=1)
    for item in insights:
        p = doc.add_paragraph(style="List Bullet")
        r_bold = p.add_run(f"{item.get('title', '')}: ")
        r_bold.bold = True
        p.add_run(str(item.get("text", "")))

    doc.add_heading(f"Time vs. Cost Criticality Ranking ({sim.get('classified_count', 0)} Risks)", level=1)
    ranking = sim.get("ranking", [])
    tbl = doc.add_table(rows=len(ranking) + 1, cols=8)
    tbl.style = "Table Grid"
    headers = ["#", "Risk", "Category", "Tier (Score)", "Eff. Prob", "Expected delay", "Expected extra cost", "Response / Mitigation"]
    for idx, h in enumerate(headers):
        tbl.rows[0].cells[idx].text = h

    for i, r in enumerate(ranking, start=1):
        row = tbl.rows[i].cells
        row[0].text = str(i)
        p_risk = row[1].paragraphs[0]
        p_risk.text = ""
        url = f"{origin}/modules/risk_management/board/{board_dir}/card/{r.get('id', '')}"
        _add_docx_hyperlink(p_risk, url, r.get("title", ""))
        p_risk.add_run(f" (#{r.get('id', '')})")
        row[2].text = str(r.get("category", ""))
        row[3].text = f"{r.get('tier', '')} ({r.get('score', 0)})"
        row[4].text = f"{r.get('eff_prob_pct', 0)}%"
        row[5].text = f"{r.get('exp_time', 0)}d"
        row[6].text = _format_report_cost(r.get("exp_cost_amount"), r.get("exp_cost_pct"), cur, is_amt)
        row[7].text = _format_report_response(r)

    doc.add_heading("How to Read This Report", level=1)
    for item in guide:
        p = doc.add_paragraph(style="List Bullet")
        r_bold = p.add_run(f"{item.get('title', '')}: ")
        r_bold.bold = True
        p.add_run(str(item.get("text", "")))

    buf = io.BytesIO()
    doc.save(buf)
    buf.seek(0)
    return buf


def _build_pptx_report(board_dir: str, origin: str, sim: dict, insights: list, guide: list) -> io.BytesIO:
    """Builds a native editable PowerPoint (.pptx) report with native charts, tables, and hyperlinks."""
    from pptx import Presentation
    from pptx.util import Inches, Pt
    from pptx.dml.color import RGBColor
    from pptx.chart.data import CategoryChartData
    from pptx.enum.chart import XL_CHART_TYPE
    from pptx.enum.shapes import MSO_SHAPE

    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    cur = sim.get("currency", "€")
    is_amt = sim.get("cost_mode") == "amount"
    t_stats = sim.get("time_stats", {})
    c_stats = sim.get("cost_amt_stats" if is_amt else "cost_pct_stats", {})

    def fmt_c(v):
        return f"{cur}{round(float(v or 0)):,}" if is_amt else f"{round(float(v or 0), 2)}%"

    def add_title(slide, title_text, sub_text):
        tb = slide.shapes.add_textbox(Inches(0.5), Inches(0.3), Inches(12.3), Inches(0.85))
        tf = tb.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        r = p.add_run()
        r.text = title_text
        r.font.size = Pt(22)
        r.font.bold = True
        r.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
        p2 = tf.add_paragraph()
        r2 = p2.add_run()
        r2.text = sub_text
        r2.font.size = Pt(11)
        r2.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

    # Slide 1: Executive Summary & Key Insights
    s1 = prs.slides.add_slide(blank)
    add_title(
        s1,
        f"Risk Management Simulation & Criticality Report — {board_dir}",
        f"Iterations: {sim.get('iterations', 0)} · Mitigation Reduction: {'Enabled' if sim.get('apply_mitigation') else 'Disabled'} · Classified Risks: {sim.get('classified_count', 0)}"
    )
    kpis = [
        ("P50 (MEDIAN) EXPOSURE", f"{t_stats.get('p50', 0)}d  |  {fmt_c(c_stats.get('p50', 0))}", RGBColor(0xF0, 0xF9, 0xFF), RGBColor(0x03, 0x69, 0xA1)),
        ("P80 CONTINGENCY", f"{t_stats.get('p80', 0)}d  |  {fmt_c(c_stats.get('p80', 0))}", RGBColor(0xFE, 0xFC, 0xE8), RGBColor(0x85, 0x4D, 0x0E)),
        ("P95 WORST-CASE", f"{t_stats.get('p95', 0)}d  |  {fmt_c(c_stats.get('p95', 0))}", RGBColor(0xFE, 0xF2, 0xF2), RGBColor(0x99, 0x1B, 0x1B)),
    ]
    for idx, (lbl, val, bg, fg) in enumerate(kpis):
        shp = s1.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.5 + idx * 4.2), Inches(1.25), Inches(3.95), Inches(1.05))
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

    ins_box = s1.shapes.add_textbox(Inches(0.5), Inches(2.55), Inches(12.3), Inches(4.5))
    itf = ins_box.text_frame
    itf.word_wrap = True
    ih = itf.paragraphs[0]
    ir = ih.add_run()
    ir.text = "Key Insights"
    ir.font.size = Pt(15)
    ir.font.bold = True
    for item in insights:
        p = itf.add_paragraph()
        p.space_before = Pt(6)
        r_b = p.add_run()
        r_b.text = f"• {item.get('title', '')}: "
        r_b.font.bold = True
        r_b.font.size = Pt(12)
        r_t = p.add_run()
        r_t.text = str(item.get("text", ""))
        r_t.font.size = Pt(12)

    # Slide 2: Native Editable Charts
    s2 = prs.slides.add_slide(blank)
    add_title(s2, "Probability Distributions (Monte Carlo)", "Native editable PowerPoint charts generated from simulation bins")

    def add_hist_chart(slide, left, title, stats, unit):
        cdata = CategoryChartData()
        bins = stats.get("bins", [])
        cdata.categories = [b.get("label", f"{b.get('start', 0)}-{b.get('end', 0)}{unit}") for b in bins] or ["0"]
        cdata.add_series("Runs", [b.get("count", 0) for b in bins] or [0])
        chart_frame = slide.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, left, Inches(1.4), Inches(6.0), Inches(5.4), cdata)
        chart = chart_frame.chart
        chart.has_legend = False
        chart.has_title = True
        chart.chart_title.text_frame.text = f"{title} (P50: {stats.get('p50', 0)}{unit}, P80: {stats.get('p80', 0)}{unit})"

    add_hist_chart(s2, Inches(0.5), "Schedule Delay Distribution", t_stats, "d")
    add_hist_chart(s2, Inches(6.8), "Cost Exposure Distribution", c_stats, cur if is_amt else "%")

    # Slide 3+: Paginated Criticality Ranking Tables with Hyperlinks
    ranking = sim.get("ranking", [])
    per_slide = 10
    chunks = [ranking[i:i + per_slide] for i in range(0, len(ranking), per_slide)] or [[]]
    col_widths = [Inches(0.45), Inches(3.55), Inches(1.85), Inches(1.35), Inches(0.95), Inches(1.15), Inches(1.7), Inches(1.35)]
    headers = ["#", "Risk", "Category", "Tier (Score)", "Eff. Prob", "Exp. delay", "Exp. extra cost", "Mitigation"]

    for page_idx, chunk in enumerate(chunks):
        sr = prs.slides.add_slide(blank)
        add_title(sr, f"Time vs. Cost Criticality Ranking (Page {page_idx + 1}/{len(chunks)})", "Click any risk title to open its card in OpenBoard")
        tbl_shape = sr.shapes.add_table(len(chunk) + 1, 8, Inches(0.5), Inches(1.3), Inches(12.35), Inches(0.42 * (len(chunk) + 1)))
        tbl = tbl_shape.table
        for c_idx, w in enumerate(col_widths):
            tbl.columns[c_idx].width = w
            cell = tbl.cell(0, c_idx)
            cell.text = headers[c_idx]
            for p in cell.text_frame.paragraphs:
                for run in p.runs:
                    run.font.size = Pt(10)
                    run.font.bold = True

        for r_idx, r in enumerate(chunk, start=1):
            abs_idx = page_idx * per_slide + r_idx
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
                if c_idx == 1:
                    p = cell.text_frame.paragraphs[0]
                    run = p.add_run()
                    run.text = f"{r.get('title', '')} (#{r.get('id', '')})"
                    run.font.size = Pt(9.5)
                    run.font.bold = True
                    run.font.color.rgb = RGBColor(0x02, 0x84, 0xC7)
                    run.hyperlink.address = f"{origin}/modules/risk_management/board/{board_dir}/card/{r.get('id', '')}"
                else:
                    cell.text = val
                    for p in cell.text_frame.paragraphs:
                        for run in p.runs:
                            run.font.size = Pt(9.5)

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
