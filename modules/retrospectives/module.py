import os
import re
import json
import uuid
import hashlib
from datetime import date, datetime
import frontmatter
from flask import Blueprint, render_template, request, jsonify, abort

MODULE_DIR = os.path.abspath(os.path.dirname(__file__))
DEFAULT_CONFIG_FILE = os.path.join(MODULE_DIR, "default_config.json")
BASE_DIR = os.path.abspath("Boards")
MODULE_ID = "retrospectives"

VALID_TYPES = ("liked_learned_lacked_longed", "start_stop_continue")
VALID_FORMATS = ("##", "YYYY-MM", "YYYY-MM-DD")

AREA_DEFINITIONS = {
    "start_stop_continue": [
        {"key": "start", "title": "Start", "color": "#16a34a", "bg": "#f0fdf4", "border": "#bbf7d0", "description": "Things we should begin doing to improve."},
        {"key": "stop", "title": "Stop", "color": "#dc2626", "bg": "#fef2f2", "border": "#fecaca", "description": "Things that aren't working and should be dropped."},
        {"key": "continue", "title": "Continue", "color": "#2563eb", "bg": "#eff6ff", "border": "#bfdbfe", "description": "Things going well that we want to keep doing."},
    ],
    "liked_learned_lacked_longed": [
        {"key": "liked", "title": "Liked", "color": "#16a34a", "bg": "#f0fdf4", "border": "#bbf7d0", "description": "What went well and energized the team."},
        {"key": "learned", "title": "Learned", "color": "#2563eb", "bg": "#eff6ff", "border": "#bfdbfe", "description": "New insights, skills, or discoveries."},
        {"key": "lacked", "title": "Lacked", "color": "#ca8a04", "bg": "#fefce8", "border": "#fef08a", "description": "What was missing or needed more support."},
        {"key": "longed_for", "title": "Longed For", "color": "#9333ea", "bg": "#faf5ff", "border": "#e9d5ff", "description": "What we wished had happened or want next."},
    ],
}

retrospectives_bp = Blueprint(
    'retrospectives',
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


def _load_default_config() -> dict:
    with open(DEFAULT_CONFIG_FILE, "r", encoding="utf-8") as f:
        return json.load(f)


def _read_board_config(board_path: str) -> dict:
    cfg_path = os.path.join(board_path, f".{MODULE_ID}", "config.json")
    if os.path.exists(cfg_path):
        try:
            with open(cfg_path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return _load_default_config()


def _resolve_parent_board(board_dir: str):
    """Resolves parent board directory and validates path confinement."""
    norm = str(board_dir or "").strip().replace("\\", "/").strip("/")
    parent_dir = os.path.basename(norm.split("/")[0]) if norm else ""
    if not parent_dir:
        return None, None
    board_path = os.path.join(BASE_DIR, parent_dir)
    if not is_safe_path(BASE_DIR, board_path) or not os.path.isdir(board_path):
        return None, None
    return parent_dir, board_path


def _sanitize_session_name(name: str) -> str:
    raw = str(name or "").strip()
    if not raw or ".." in raw or "/" in raw or "\\" in raw or "\0" in raw:
        return ""
    cleaned = re.sub(r'[<>:"/\\|?*]', "", raw).strip()
    return cleaned[:80]


def _resolve_session_dir(board_path: str, session_name: str):
    retro_dir = os.path.join(board_path, f".{MODULE_ID}")
    clean_name = _sanitize_session_name(session_name)
    if not clean_name:
        return None, None
    session_path = os.path.join(retro_dir, clean_name)
    if not is_safe_path(retro_dir, session_path) or not os.path.isdir(session_path):
        return None, None
    return clean_name, session_path


def _list_sessions(retro_dir: str) -> list:
    if not os.path.isdir(retro_dir):
        return []
    sessions = []
    for d in sorted(os.listdir(retro_dir)):
        sp = os.path.join(retro_dir, d)
        cfg_file = os.path.join(sp, "session.json")
        if not os.path.isdir(sp) or d.startswith(".") or not os.path.exists(cfg_file):
            continue
        try:
            with open(cfg_file, "r", encoding="utf-8") as f:
                meta = json.load(f)
            sessions.append({
                "name": d,
                "owner": meta.get("owner", ""),
                "status": meta.get("status", "locked"),
                "type": meta.get("type", "liked_learned_lacked_longed"),
                "created_at": meta.get("created_at", ""),
            })
        except Exception:
            pass
    sessions.sort(key=lambda s: (s.get("created_at", ""), s["name"]))
    return sessions


def _suggest_next_session_name(retro_dir: str, cfg: dict) -> dict:
    prefix = str(cfg.get("prefix") or "Sprint").strip() or "Sprint"
    fmt = cfg.get("suffix_format", "##")
    existing = {d for d in os.listdir(retro_dir)} if os.path.isdir(retro_dir) else set()

    if fmt == "##":
        pat = re.compile(rf"^{re.escape(prefix)}\s*(\d+)$", re.IGNORECASE)
        max_num = 0
        for name in existing:
            m = pat.match(name.strip())
            if m:
                max_num = max(max_num, int(m.group(1)))
        suggested = f"{prefix} {max_num + 1:02d}"
    elif fmt == "YYYY-MM":
        suggested = f"{prefix} {date.today().strftime('%Y-%m')}"
    else:
        suggested = f"{prefix} {date.today().isoformat()}"

    return {
        "suggested_name": suggested,
        "exists": suggested in existing,
        "existing_names": sorted(existing),
    }


def _scan_parent_board_lists(board_path: str):
    """Returns parent board non-hidden lists without scanning individual cards."""
    lists = []
    if not board_path or not os.path.isdir(board_path):
        return lists

    excluded = {"assets", ".archive"}
    for d in sorted(os.listdir(board_path)):
        lp = os.path.join(board_path, d)
        if not os.path.isdir(lp) or d.startswith(".") or d in excluded:
            continue
        lm_path = os.path.join(lp, ".list_metadata.md")
        lm = frontmatter.load(lm_path).metadata if os.path.exists(lm_path) else {}
        l_title = lm.get("title", d.rsplit("-", 1)[0])
        l_order = int(lm.get("order", 0) or 0)
        lists.append({"dir": d, "title": l_title, "order": l_order})
    lists.sort(key=lambda x: x["order"])
    return lists


def _lookup_parent_cards_by_ids(board_path: str, needed_ids: set) -> dict:
    """Finds only the specific parent-board cards referenced by retrospective links."""
    found = {}
    if not needed_ids or not board_path or not os.path.isdir(board_path):
        return found

    excluded = {"assets", ".archive"}
    suffixes = {f"-{cid}.md": cid for cid in needed_ids}
    for d in os.listdir(board_path):
        lp = os.path.join(board_path, d)
        if not os.path.isdir(lp) or d.startswith(".") or d in excluded:
            continue
        l_title = None
        for f in os.listdir(lp):
            if not f.endswith(".md") or f.startswith("."):
                continue
            matched_cid = None
            for sfx, cid in suffixes.items():
                if f.endswith(sfx):
                    matched_cid = cid
                    break
            if not matched_cid:
                continue
            if l_title is None:
                lm_path = os.path.join(lp, ".list_metadata.md")
                lm = frontmatter.load(lm_path).metadata if os.path.exists(lm_path) else {}
                l_title = lm.get("title", d.rsplit("-", 1)[0])
            try:
                post = frontmatter.load(os.path.join(lp, f))
                meta = dict(post.metadata) if post.metadata else {}
                try:
                    prog = max(0, min(100, int(float(meta.get("progress", 0) or 0))))
                except (ValueError, TypeError):
                    prog = 0
                found[matched_cid] = {"title": meta.get("title", f.rsplit("-", 1)[0]), "progress": prog, "list_title": l_title}
                if len(found) == len(needed_ids):
                    return found
            except Exception:
                pass
    return found


def _collect_session_state(session_path: str, session_name: str, board_path: str = None) -> dict:
    with open(os.path.join(session_path, "session.json"), "r", encoding="utf-8") as f:
        session_meta = json.load(f)
    session_meta["name"] = session_name

    r_type = session_meta.get("type", "liked_learned_lacked_longed")
    area_defs = AREA_DEFINITIONS.get(r_type, AREA_DEFINITIONS["liked_learned_lacked_longed"])
    def_by_title = {a["title"].lower(): a for a in area_defs}

    # Read per-user vote files (Phase 3 ready)
    votes_dir = os.path.join(session_path, ".votes")
    voters_by_card = {}
    if os.path.isdir(votes_dir):
        for vf in sorted(os.listdir(votes_dir)):
            if not vf.endswith(".json"):
                continue
            try:
                with open(os.path.join(votes_dir, vf), "r", encoding="utf-8") as f:
                    vdata = json.load(f)
                uname = str(vdata.get("user") or vf[:-5])
                for cid, cnt in (vdata.get("votes") or {}).items():
                    c_int = int(cnt or 0)
                    if c_int > 0:
                        voters_by_card.setdefault(cid, []).append({"user": uname, "count": c_int})
            except Exception:
                pass

    areas = []
    list_folders = {}
    for d in sorted(os.listdir(session_path)):
        lp = os.path.join(session_path, d)
        if not os.path.isdir(lp) or d.startswith("."):
            continue
        lm_path = os.path.join(lp, ".list_metadata.md")
        lm = frontmatter.load(lm_path).metadata if os.path.exists(lm_path) else {}
        l_title = lm.get("title", d.rsplit("-", 1)[0])
        l_order = int(lm.get("order", 0) or 0)
        d_info = def_by_title.get(l_title.lower(), {})

        cards = []
        for f in sorted(os.listdir(lp)):
            if not f.endswith(".md") or f.startswith("."):
                continue
            fp = os.path.join(lp, f)
            try:
                post = frontmatter.load(fp)
                meta = dict(post.metadata) if post.metadata else {}
                cid = str(meta.get("id") or f.rsplit("-", 1)[-1].replace(".md", ""))
                voters = voters_by_card.get(cid, [])
                total_votes = sum(v["count"] for v in voters)
                plink = meta.get("parent_link")
                cards.append({
                    "id": cid,
                    "filename": f,
                    "title": meta.get("title", f.rsplit("-", 1)[0]),
                    "content": post.content or "",
                    "author": meta.get("author", ""),
                    "order": int(meta.get("order", 0) or 0),
                    "total_votes": total_votes,
                    "voters": voters,
                    "parent_link": plink if isinstance(plink, dict) and plink.get("card_id") else None,
                })
            except Exception:
                pass
        cards.sort(key=lambda c: (c["order"], c["title"]))
        list_folders[l_title.lower()] = {
            "dir": d,
            "title": l_title,
            "order": l_order,
            "color": d_info.get("color", "#0284c7"),
            "bg": d_info.get("bg", "#f8fafc"),
            "border": d_info.get("border", "#cbd5e1"),
            "description": lm.get("description") or d_info.get("description", ""),
            "cards": cards,
        }

    for idx, ad in enumerate(area_defs):
        entry = list_folders.get(ad["title"].lower())
        if entry:
            areas.append(entry)
    areas.sort(key=lambda a: a["order"])

    # Resolve live progress ONLY for linked parent cards actually present in this session
    needed_ids = {
        str(c["parent_link"]["card_id"])
        for a in areas
        for c in a["cards"]
        if isinstance(c.get("parent_link"), dict) and c["parent_link"].get("card_id")
    }
    if needed_ids and board_path:
        parent_progress = _lookup_parent_cards_by_ids(board_path, needed_ids)
        for a in areas:
            for c in a["cards"]:
                pl = c.get("parent_link")
                if pl:
                    pinfo = parent_progress.get(str(pl["card_id"]))
                    c["parent_link"] = {
                        "card_id": pl["card_id"],
                        "title": pinfo["title"] if pinfo else pl.get("title", f"#{pl['card_id']}"),
                        "list_title": pinfo["list_title"] if pinfo else pl.get("list_dir", ""),
                        "progress": pinfo["progress"] if pinfo else 0,
                        "missing": pinfo is None,
                    }

    payload = {"session": session_meta, "areas": areas}
    raw_hash = hashlib.sha256(json.dumps(payload, sort_keys=True).encode("utf-8")).hexdigest()[:16]
    payload["state_hash"] = raw_hash
    return payload


@retrospectives_bp.route('/api/config/<path:board_dir>', methods=['GET'])
def get_retro_config(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    return jsonify(status="ok", config=_read_board_config(board_path))


@retrospectives_bp.route('/api/config/<path:board_dir>', methods=['POST'])
def save_retro_config(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400

    retro_dir = os.path.join(board_path, f".{MODULE_ID}")
    cfg_path = os.path.join(retro_dir, "config.json")
    if not is_safe_path(board_path, cfg_path):
        return jsonify(status="error", message="Invalid path"), 400

    os.makedirs(retro_dir, exist_ok=True)
    data = request.get_json(force=True) or {}
    incoming = data.get("config", data)
    cfg = _read_board_config(board_path)

    if incoming.get("type") in VALID_TYPES:
        cfg["type"] = incoming["type"]
    if "prefix" in incoming:
        pfx = str(incoming.get("prefix") or "").strip()[:40]
        if pfx:
            cfg["prefix"] = pfx
    if incoming.get("suffix_format") in VALID_FORMATS:
        cfg["suffix_format"] = incoming["suffix_format"]

    for key in ("max_votes_per_user", "votes_per_topic"):
        if key in incoming:
            try:
                val = int(incoming.get(key) or 0)
            except (ValueError, TypeError):
                val = 0
            cfg[key] = 0 if val <= 0 else max(1, min(10, val))

    with open(cfg_path, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2)

    return jsonify(status="ok", config=cfg)


@retrospectives_bp.route('/board/<board_dir>')
def retrospectives_board(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        abort(404)

    retro_dir = os.path.join(board_path, f".{MODULE_ID}")
    sessions = _list_sessions(retro_dir)
    requested = _sanitize_session_name(request.args.get("session", ""))
    active_name = requested if any(s["name"] == requested for s in sessions) else (sessions[-1]["name"] if sessions else "")
    initial_state = None
    if active_name:
        _, sp = _resolve_session_dir(board_path, active_name)
        if sp:
            initial_state = _collect_session_state(sp, active_name, board_path)

    parent_name = clean_dir.rsplit('-', 1)[0]
    return render_template(
        'retrospectives.html',
        board_dir=clean_dir,
        board_name=f"{parent_name} — Retrospectives",
        sessions=sessions,
        active_session=active_name,
        initial_state=initial_state,
        retro_config=_read_board_config(board_path)
    )


@retrospectives_bp.route('/api/sessions/<path:board_dir>', methods=['GET'])
def list_retro_sessions(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    retro_dir = os.path.join(board_path, f".{MODULE_ID}")
    sessions = _list_sessions(retro_dir)
    return jsonify(status="ok", sessions=sessions, latest_session=(sessions[-1]["name"] if sessions else ""))


@retrospectives_bp.route('/api/sessions/<path:board_dir>/suggest', methods=['GET'])
def suggest_retro_session(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    retro_dir = os.path.join(board_path, f".{MODULE_ID}")
    cfg = _read_board_config(board_path)
    info = _suggest_next_session_name(retro_dir, cfg)
    custom = _sanitize_session_name(request.args.get("name", ""))
    if custom:
        info["checked_name"] = custom
        info["checked_exists"] = custom in info["existing_names"]
    return jsonify(status="ok", **info)


@retrospectives_bp.route('/api/sessions/<path:board_dir>/create', methods=['POST'])
def create_retro_session(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400

    data = request.get_json(force=True) or {}
    session_name = _sanitize_session_name(data.get("name", ""))
    owner = str(data.get("owner") or "").strip()[:60]
    if not session_name or not owner:
        return jsonify(status="error", message="Session name and owner are required"), 400

    retro_dir = os.path.join(board_path, f".{MODULE_ID}")
    session_path = os.path.join(retro_dir, session_name)
    if not is_safe_path(retro_dir, session_path):
        return jsonify(status="error", message="Invalid session path"), 400
    if os.path.exists(session_path):
        return jsonify(status="error", message=f"Retrospective '{session_name}' already exists"), 409

    cfg = _read_board_config(board_path)
    r_type = cfg.get("type", "liked_learned_lacked_longed")
    if r_type not in VALID_TYPES:
        r_type = "liked_learned_lacked_longed"

    os.makedirs(session_path, exist_ok=True)
    os.makedirs(os.path.join(session_path, ".votes"), exist_ok=True)

    session_meta = {
        "owner": owner,
        "status": "locked",
        "type": r_type,
        "max_votes_per_user": int(cfg.get("max_votes_per_user", 5) or 0),
        "votes_per_topic": int(cfg.get("votes_per_topic", 3) or 0),
        "created_at": datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    with open(os.path.join(session_path, "session.json"), "w", encoding="utf-8") as f:
        json.dump(session_meta, f, indent=2)

    for idx, area in enumerate(AREA_DEFINITIONS[r_type]):
        lid = uuid.uuid4().hex[:4]
        slug = area["title"].replace(" ", "-")
        l_dir = os.path.join(session_path, f"{slug}-{lid}")
        os.makedirs(l_dir, exist_ok=True)
        l_post = frontmatter.Post("", id=lid, title=area["title"], order=idx, description=area["description"])
        with open(os.path.join(l_dir, ".list_metadata.md"), "w", encoding="utf-8") as f:
            frontmatter.dump(l_post, f, sort_keys=False)

    state = _collect_session_state(session_path, session_name)
    return jsonify(status="ok", session_name=session_name, state=state)


@retrospectives_bp.route('/api/session/<path:board_dir>/<session_dir>/status', methods=['POST'])
def update_retro_session_status(board_dir, session_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400

    clean_sess, session_path = _resolve_session_dir(board_path, session_dir)
    if not clean_sess or not session_path:
        return jsonify(status="error", message="Retrospective session not found"), 404

    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    new_status = str(data.get("status") or "").strip().lower()
    if new_status not in ("locked", "launched"):
        return jsonify(status="error", message="Invalid status"), 400

    cfg_file = os.path.join(session_path, "session.json")
    with open(cfg_file, "r", encoding="utf-8") as f:
        session_meta = json.load(f)

    if user_name.lower() != str(session_meta.get("owner") or "").strip().lower():
        return jsonify(status="error", message="Only the retrospective owner can Launch or Lock this session"), 403

    session_meta["status"] = new_status
    with open(cfg_file, "w", encoding="utf-8") as f:
        json.dump(session_meta, f, indent=2)

    return jsonify(status="ok", state=_collect_session_state(session_path, clean_sess, board_path))


@retrospectives_bp.route('/api/session/<path:board_dir>/<session_dir>/state', methods=['GET'])
def get_retro_session_state(board_dir, session_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400

    clean_sess, session_path = _resolve_session_dir(board_path, session_dir)
    if not clean_sess or not session_path:
        return jsonify(status="error", message="Retrospective session not found"), 404

    state = _collect_session_state(session_path, clean_sess, board_path)
    sessions = _list_sessions(os.path.join(board_path, f".{MODULE_ID}"))
    combined_hash = hashlib.sha256(
        f"{state['state_hash']}:{json.dumps(sessions, sort_keys=True)}".encode("utf-8")
    ).hexdigest()[:16]
    since = request.args.get("hash", "")
    if since and since == combined_hash:
        return jsonify(status="ok", changed=False, state_hash=since)
    state["state_hash"] = combined_hash
    return jsonify(status="ok", changed=True, state=state, sessions=sessions)


def _load_session_meta(session_path: str) -> dict:
    with open(os.path.join(session_path, "session.json"), "r", encoding="utf-8") as f:
        return json.load(f)


def _find_session_card(session_path: str, card_id: str, list_dir: str = ""):
    for d in sorted(os.listdir(session_path)):
        if list_dir and d != list_dir:
            continue
        lp = os.path.join(session_path, d)
        if not os.path.isdir(lp) or d.startswith("."):
            continue
        for f in sorted(os.listdir(lp)):
            if not f.endswith(".md") or f.startswith("."):
                continue
            fp = os.path.join(lp, f)
            try:
                post = frontmatter.load(fp)
                cid = str((post.metadata or {}).get("id") or f.rsplit("-", 1)[-1].replace(".md", ""))
                if cid == card_id:
                    return d, fp, post
            except Exception:
                pass
    return None, None, None


@retrospectives_bp.route('/api/session/<path:board_dir>/<session_dir>/card/create', methods=['POST'])
def create_retro_card(board_dir, session_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    clean_sess, session_path = _resolve_session_dir(board_path, session_dir) if board_path else (None, None)
    if not clean_sess or not session_path:
        return jsonify(status="error", message="Retrospective session not found"), 404

    sess_meta = _load_session_meta(session_path)
    if sess_meta.get("status") != "launched":
        return jsonify(status="error", message="Retrospective is locked"), 403

    data = request.get_json(force=True) or {}
    list_dir = os.path.basename(str(data.get("list_dir", "")).strip())
    title = str(data.get("title") or "").strip()[:140]
    content = str(data.get("content") or "").strip()
    author = str(data.get("author") or "").strip()[:60]
    if not list_dir or not title or not author:
        return jsonify(status="error", message="List, title, and author are required"), 400

    list_path = os.path.join(session_path, list_dir)
    if not is_safe_path(session_path, list_path) or not os.path.isdir(list_path):
        return jsonify(status="error", message="Area list not found"), 404

    cid = uuid.uuid4().hex[:6]
    safe_slug = re.sub(r'[<>:"/\\|?*\'`]', "", title).strip()[:48] or "retro-card"
    filename = f"{safe_slug}-{cid}.md"
    card_path = os.path.join(list_path, filename)
    if not is_safe_path(list_path, card_path):
        return jsonify(status="error", message="Invalid card path"), 400

    existing = [f for f in os.listdir(list_path) if f.endswith(".md") and not f.startswith(".")]
    post = frontmatter.Post(
        content,
        title=title,
        id=cid,
        author=author,
        order=len(existing),
        depends_on=[],
        progress="0",
        labels=[],
        deadline="",
        start_date=date.today().isoformat(),
    )
    with open(card_path, "w", encoding="utf-8") as f:
        frontmatter.dump(post, f, sort_keys=False)

    return jsonify(status="ok", card_id=cid, state=_collect_session_state(session_path, clean_sess, board_path))


@retrospectives_bp.route('/api/session/<path:board_dir>/<session_dir>/card/delete', methods=['POST'])
def delete_retro_card(board_dir, session_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    clean_sess, session_path = _resolve_session_dir(board_path, session_dir) if board_path else (None, None)
    if not clean_sess or not session_path:
        return jsonify(status="error", message="Retrospective session not found"), 404

    sess_meta = _load_session_meta(session_path)
    if sess_meta.get("status") != "launched":
        return jsonify(status="error", message="Retrospective is locked"), 403

    data = request.get_json(force=True) or {}
    card_id = str(data.get("card_id") or "").strip()
    user_name = str(data.get("user_name") or "").strip()
    _, fp, post = _find_session_card(session_path, card_id)
    if not fp or not post:
        return jsonify(status="error", message="Card not found"), 404

    author = str((post.metadata or {}).get("author") or "").strip().lower()
    owner = str(sess_meta.get("owner") or "").strip().lower()
    if user_name.lower() not in (author, owner):
        return jsonify(status="error", message="Only the card author or session owner can delete this card"), 403

    os.remove(fp)
    return jsonify(status="ok", state=_collect_session_state(session_path, clean_sess, board_path))


@retrospectives_bp.route('/api/session/<path:board_dir>/<session_dir>/vote', methods=['POST'])
def vote_retro_card(board_dir, session_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    clean_sess, session_path = _resolve_session_dir(board_path, session_dir) if board_path else (None, None)
    if not clean_sess or not session_path:
        return jsonify(status="error", message="Retrospective session not found"), 404

    sess_meta = _load_session_meta(session_path)
    if sess_meta.get("status") != "launched":
        return jsonify(status="error", message="Retrospective is locked"), 403

    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()[:60]
    card_id = str(data.get("card_id") or "").strip()
    delta = 1 if int(data.get("delta") or 0) > 0 else -1
    if not user_name or not card_id:
        return jsonify(status="error", message="User name and card ID are required"), 400

    _, fp, _ = _find_session_card(session_path, card_id)
    if not fp:
        return jsonify(status="error", message="Card not found"), 404

    votes_dir = os.path.join(session_path, ".votes")
    os.makedirs(votes_dir, exist_ok=True)
    user_slug = hashlib.sha256(user_name.lower().encode("utf-8")).hexdigest()[:16]
    vpath = os.path.join(votes_dir, f"{user_slug}.json")
    if not is_safe_path(votes_dir, vpath):
        return jsonify(status="error", message="Invalid vote path"), 400

    vdata = {"user": user_name, "votes": {}}
    if os.path.exists(vpath):
        try:
            with open(vpath, "r", encoding="utf-8") as f:
                vdata = json.load(f)
        except Exception:
            pass
    vdata["user"] = user_name
    votes_map = dict(vdata.get("votes") or {})
    cur_card_votes = int(votes_map.get(card_id, 0) or 0)
    total_user_votes = sum(int(v or 0) for v in votes_map.values())

    max_user = int(sess_meta.get("max_votes_per_user", 0) or 0)
    max_topic = int(sess_meta.get("votes_per_topic", 0) or 0)

    new_card_votes = cur_card_votes + delta
    if new_card_votes < 0:
        return jsonify(status="error", message="No votes to remove on this card"), 400
    if delta > 0:
        if max_topic > 0 and new_card_votes > max_topic:
            return jsonify(status="error", message=f"Max {max_topic} vote(s) per topic reached"), 400
        if max_user > 0 and (total_user_votes + 1) > max_user:
            return jsonify(status="error", message=f"Max {max_user} vote(s) per user reached"), 400

    if new_card_votes == 0:
        votes_map.pop(card_id, None)
    else:
        votes_map[card_id] = new_card_votes
    vdata["votes"] = votes_map

    with open(vpath, "w", encoding="utf-8") as f:
        json.dump(vdata, f, indent=2)

    return jsonify(status="ok", state=_collect_session_state(session_path, clean_sess, board_path))


@retrospectives_bp.route('/api/parent_lists/<path:board_dir>', methods=['GET'])
def get_retro_parent_lists(board_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    if not clean_dir or not board_path:
        return jsonify(status="error", message="Invalid board directory"), 400
    lists = _scan_parent_board_lists(board_path)
    return jsonify(status="ok", lists=lists)


@retrospectives_bp.route('/api/session/<path:board_dir>/<session_dir>/card/link_parent', methods=['POST'])
def link_retro_card_to_parent(board_dir, session_dir):
    clean_dir, board_path = _resolve_parent_board(board_dir)
    clean_sess, session_path = _resolve_session_dir(board_path, session_dir) if board_path else (None, None)
    if not clean_sess or not session_path:
        return jsonify(status="error", message="Retrospective session not found"), 404

    sess_meta = _load_session_meta(session_path)
    data = request.get_json(force=True) or {}
    user_name = str(data.get("user_name") or "").strip()
    if user_name.lower() != str(sess_meta.get("owner") or "").strip().lower():
        return jsonify(status="error", message="Only the retrospective owner can create parent board cards"), 403

    card_id = str(data.get("card_id") or "").strip()
    target_list_dir = os.path.basename(str(data.get("target_list_dir") or "").strip())
    if not card_id or not target_list_dir:
        return jsonify(status="error", message="Card ID and target list are required"), 400

    _, fp, post = _find_session_card(session_path, card_id)
    if not fp or not post:
        return jsonify(status="error", message="Retrospective card not found"), 404
    if isinstance((post.metadata or {}).get("parent_link"), dict) and post.metadata["parent_link"].get("card_id"):
        return jsonify(status="error", message="Card is already linked to a parent board card"), 409

    target_list_path = os.path.join(board_path, target_list_dir)
    if not is_safe_path(board_path, target_list_path) or not os.path.isdir(target_list_path):
        return jsonify(status="error", message="Target list not found on parent board"), 404

    new_id = uuid.uuid4().hex[:6]
    retro_title = str((post.metadata or {}).get("title") or "Retro Action").strip()
    new_title = str(data.get("title") or retro_title).strip()[:140]
    safe_slug = re.sub(r'[<>:"/\\|?*\'`]', "", new_title).strip()[:48] or "Retro_Action"
    new_filename = f"{safe_slug}-{new_id}.md"
    new_card_path = os.path.join(target_list_path, new_filename)
    if not is_safe_path(target_list_path, new_card_path):
        return jsonify(status="error", message="Invalid parent card path"), 400

    existing = [f for f in os.listdir(target_list_path) if f.endswith(".md") and not f.startswith(".")]
    safe_sess = clean_sess.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    safe_title = retro_title.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    safe_body = (post.content or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    body = (
        f"<h1>Retrospective Action</h1>"
        f"<p>Created from Retrospective <strong>{safe_sess}</strong> (Card #{card_id}: {safe_title}).</p>"
        + (f"<p>{safe_body}</p>" if safe_body else "")
    )
    new_post = frontmatter.Post(
        body,
        title=new_title,
        id=new_id,
        order=len(existing),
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

    post.metadata["parent_link"] = {"card_id": new_id, "list_dir": target_list_dir, "title": new_title}
    with open(fp, "w", encoding="utf-8") as f:
        frontmatter.dump(post, f, sort_keys=False)

    return jsonify(status="ok", parent_card_id=new_id, state=_collect_session_state(session_path, clean_sess, board_path))
