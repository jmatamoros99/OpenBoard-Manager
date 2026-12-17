# pip install python-frontmatter
# pip install markdown

# nginx config for payload limits
#server {
#    listen 80;
#    server_name your_domain_or_ip;
#
#    # Allow uploads up to 64 Megabytes
#    client_max_body_size 64M; 
#
#    location / {
#        proxy_pass http://127.0.0.1:5020; # Or whatever port your Flask app runs on
#        ...
#    }
#}

import os, uuid, markdown, frontmatter, shutil, threading, json, time, re, sys
from flask import Flask, render_template, request, jsonify, redirect, url_for, abort
from werkzeug.middleware.proxy_fix import ProxyFix
import html2text
# Attachments
from flask import send_from_directory
# Google Auth
from core import gcal_sync
# Modular Plugin Framework
from core import module_manager
from jinja2 import ChoiceLoader, FileSystemLoader

# Refined html2text config to strictly remove list padding
h2t = html2text.HTML2Text()
h2t.body_width = 0
h2t.indent_lists = False 
h2t.ul_item_mark = '-' # Standardize bullets
h2t.wrap_links = False

app = Flask(__name__)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1, x_prefix=1)

# Configure Jinja loader to also find templates in /modules
app.jinja_loader = ChoiceLoader([
    app.jinja_loader,
    FileSystemLoader(os.path.abspath("modules"))
])

# Set the maximum allowed payload to 64 Megabytes (adjust as needed)
app.config['MAX_CONTENT_LENGTH'] = 64 * 1024 * 1024

BASE_DIR = os.path.abspath("Boards")
TEMPLATES_DIR = os.path.join(BASE_DIR, "Templates")
PALETTES_DIR = os.path.join('templates', 'palettes')
TAGS_FILE = os.path.join(BASE_DIR, "global_tags.json")

def resolve_board_path(board_dir: str):
    """
    Safely resolves a top-level board ('MyBoard-1234') or a module sub-board
    ('MyBoard-1234/.lean_canvas') within BASE_DIR. Returns (clean_rel, abs_path) or (None, None).
    """
    if not board_dir:
        return None, None
    norm = str(board_dir).strip().replace("\\", "/").strip("/")
    parts = [p for p in norm.split("/") if p]
    if len(parts) == 1:
        clean_rel = parts[0]
    elif len(parts) == 2 and parts[1].startswith(".") and parts[1] not in (".", ".."):
        clean_rel = f"{parts[0]}/{parts[1]}"
    else:
        return None, None
    target = os.path.join(BASE_DIR, *clean_rel.split("/"))
    if not is_safe_path(BASE_DIR, target):
        return None, None
    return clean_rel, target

def resolve_list_dir(board_dir, list_dir):
    if not board_dir or not list_dir:
        return list_dir
    _, board_path = resolve_board_path(board_dir)
    if not board_path or not os.path.exists(board_path):
        return list_dir
    # 1. Check if the directory exists directly
    direct_path = os.path.join(board_path, list_dir)
    if os.path.exists(direct_path) and os.path.isdir(direct_path):
        return list_dir
    # 2. Extract the ID suffix from list_dir
    if '-' in list_dir:
        list_id = list_dir.rsplit('-', 1)[-1]
    else:
        list_id = list_dir
    # 3. Scan the board directory for a matching list folder by ID
    for d in os.listdir(board_path):
        if os.path.isdir(os.path.join(board_path, d)):
            if d in ['assets', '.archive'] or d.startswith('.'):
                continue
            candidate_id = d.rsplit('-', 1)[-1] if '-' in d else d
            if candidate_id == list_id:
                return d
    return list_dir


def resolve_card_filename(list_path, filename):
    if not list_path or not filename:
        return filename
    if not os.path.exists(list_path):
        return filename
    # 1. Check if the file exists directly
    direct_path = os.path.join(list_path, filename)
    if os.path.exists(direct_path):
        return filename
    # 2. Extract the unique ID suffix from filename (excluding .md)
    name_without_ext = filename.rsplit('.md', 1)[0]
    if '-' not in name_without_ext:
        return filename
    card_suffix = name_without_ext.split('-')[-1]
    
    # 3. Scan list directory for a matching card file by ID suffix
    for f in os.listdir(list_path):
        if f.endswith('.md') and not f.startswith('.'):
            f_without_ext = f.rsplit('.md', 1)[0]
            if '-' in f_without_ext:
                f_suffix = f_without_ext.split('-')[-1]
                if f_suffix == card_suffix:
                    return f
    return filename

def render_card_content(content):
    """
    Renders card content to HTML.
    If the content is already HTML (e.g. created/edited by Quill), returns it directly,
    bypassing severe regex backtracking and overhead in Python's markdown library.
    """
    if not content:
        return ""
    stripped = content.strip()
    if stripped.startswith('<'):
        return stripped
    return markdown.markdown(content, extensions=['extra', 'sane_lists'])


_CARD_CACHE = {}
_CARD_CACHE_LOCK = threading.Lock()
_BASE64_IMG_RE = re.compile(
    r'<img\b[^>]*\bsrc\s*=\s*(?:"data:image/[^"]*"|\'data:image/[^\']*\')[^>]*>',
    re.IGNORECASE,
)


def _build_card_preview_html(html_content):
    """Strip inline base64 data-URI images from board card previews while keeping full content in /api/card/get."""
    if not html_content or 'data:image/' not in html_content:
        return html_content
    return _BASE64_IMG_RE.sub(
        '<span class="card-preview-img-badge" style="display:inline-block;padding:1px 6px;border-radius:4px;background:rgba(0,0,0,0.06);font-size:0.85em;">🖼️ Image</span>',
        html_content,
    )

# Expanded Templates with Descriptions
TEMPLATES = {
    "kanban_pro": {
        "description": "A workflow focused on continuous delivery and managing work-in-progress (WIP).",
        "phases": [
            {"title": "Backlog", "desc": "Tasks that are planned but not yet ready to start."},
            {"title": "Ready", "desc": "High priority tasks groomed and ready for immediate action."},
            {"title": "In Progress", "desc": "Active work currently being handled by the team."},
            {"title": "Review", "desc": "Waiting for feedback, QA, or stakeholder approval."},
            {"title": "Done", "desc": "Completed tasks that meet the definition of done."}
        ]
    },
    "scrum": {
        "description": "An iterative framework for complex projects, organized into time-boxed sprints.",
        "phases": [
            {"title": "Product Backlog", "desc": "The master list of all desired features and fixes."},
            {"title": "Sprint Backlog", "desc": "Items selected for completion during the current sprint."},
            {"title": "Doing", "desc": "Active development tasks for this cycle."},
            {"title": "Testing", "desc": "Validation and bug checking against requirements."},
            {"title": "Done", "desc": "Potentially shippable increments of work."}
        ]
    },
    "waterfall_pro": {
        "description": "A sequential, linear process where each phase must be completed before the next begins.",
        "phases": [
            {"title": "Analysis", "desc": "Defining business requirements and project scope."},
            {"title": "Design", "desc": "Architecting the solution and user interface layouts."},
            {"title": "Implementation", "desc": "The actual building and coding of the project."},
            {"title": "Verification", "desc": "Final system testing and client sign-off."},
            {"title": "Deployment", "desc": "Releasing the product to the live environment."}
        ]
    },
    "editorial": {
        "description": "Tailored for content creation, blogs, and marketing pipelines.",
        "phases": [
            {"title": "Brainstorming", "desc": "Raw ideas and trending topics to explore."},
            {"title": "Research", "desc": "Gathering data, sources, and interview materials."},
            {"title": "Writing", "desc": "Drafting the actual content or script."},
            {"title": "Editing", "desc": "Proofreading and preparing visual assets."},
            {"title": "Published", "desc": "Content that is live and distributed."}
        ]
    },
    "generic": {
        "description": "A simple, standard workflow for any basic project.",
        "phases": [
            {"title": "To Do", "desc": "Tasks waiting to be started."},
            {"title": "Doing", "desc": "Tasks currently being worked on."},
            {"title": "Done", "desc": "Finished tasks."}
        ]
    }
}

for p in [BASE_DIR, TEMPLATES_DIR]:
    os.makedirs(p, exist_ok=True)

def is_safe_path(base_dir: str, path: str) -> bool:
    """Confines path to base_dir to prevent path traversal."""
    resolved_base = os.path.abspath(base_dir)
    resolved_target = os.path.abspath(path)
    return os.path.commonpath([resolved_base]) == os.path.commonpath([resolved_base, resolved_target])

class BoardManager:
    @staticmethod
    def get_boards():
        # Added ".archive" and "Templates" to the exclusion list
        exclude = [".archive", "Templates"]
        boards = []
        
        for d in os.listdir(BASE_DIR):
            path = os.path.join(BASE_DIR, d)
            if os.path.isdir(path) and not d.startswith('.') and d not in exclude:
                # Load metadata so the dashboard can render palette colors and background images
                meta_path = os.path.join(path, ".board_metadata.md")
                if not os.path.exists(meta_path):
                    meta_path = os.path.join(path, ".metadata.md")
                meta = BoardManager.read_meta(meta_path)
                
                bg_file = meta.get('background_image')
                if bg_file:
                    bg_file_path = os.path.join(path, "assets", bg_file)
                    if os.path.isfile(bg_file_path):
                        try:
                            from PIL import Image
                            with Image.open(bg_file_path) as im:
                                meta['bg_width'] = im.size[0]
                                meta['bg_height'] = im.size[1]
                                meta['bg_is_small'] = bool(im.size[0] < 280 and im.size[1] < 140)
                        except Exception:
                            pass

                boards.append({
                    "dir_name": d, 
                    "display_name": meta.get('display_name') or (d.rsplit('-', 1)[0] if '-' in d else d),
                    "meta": meta # Critical for index.html palette & cover logic
                })
        return boards

    @staticmethod
    def read_meta(path):
        if os.path.exists(path):
            return frontmatter.load(path).metadata
        return {}
        
    @staticmethod
    def save_md(path, meta, content=""):
        post = frontmatter.Post(content)
        post.metadata.update(meta)
        with open(path + ".tmp", 'w', encoding='utf-8') as f:
            #f.write(frontmatter.dumps(post).encode('utf-8'))
            frontmatter.dump(post, f, sort_keys=False)
        os.replace(path + ".tmp", path)

@app.route('/manifest.json')
def serve_manifest():
    return app.send_static_file('manifest.json')

@app.route('/sw.js')
def serve_sw():
    from flask import make_response
    response = make_response(app.send_static_file('sw.js'))
    response.headers['Content-Type'] = 'application/javascript'
    return response

@app.route('/api/board/data/<path:dir_name>')
def board_data(dir_name):
    path = os.path.join(BASE_DIR, dir_name)
    if not os.path.exists(path): 
        return jsonify(status="error", message="Board not found"), 404
    
    lists = []
    excluded = ['assets', '.archive'] 
    
    dirs = [
        d for d in os.listdir(path) 
        if os.path.isdir(os.path.join(path, d)) and d not in excluded and not d.startswith('.')
    ]
    
    workstreams = []
    mod_ws_path = os.path.join(path, '.roadmap', 'workstreams.json')
    legacy_ws_path = os.path.join(path, 'workstreams.json')
    workstreams_path = mod_ws_path if os.path.exists(mod_ws_path) else legacy_ws_path
    if os.path.exists(workstreams_path):
        try:
            with open(workstreams_path, 'r', encoding='utf-8') as f:
                workstreams = json.load(f).get('streams', [])
        except:
            pass

    milestones = []
    mod_ms_path = os.path.join(path, '.roadmap', 'milestones.json')
    legacy_ms_path = os.path.join(path, 'milestones.json')
    milestones_path = mod_ms_path if os.path.exists(mod_ms_path) else legacy_ms_path
    if os.path.exists(milestones_path):
        try:
            with open(milestones_path, 'r', encoding='utf-8') as f:
                m_data = json.load(f)
                if isinstance(m_data, dict):
                    milestones = m_data.get('milestones', [])
                elif isinstance(m_data, list):
                    milestones = m_data
        except:
            pass

    for d in dirs:
        l_path = os.path.join(path, d)
        cards = []
        
        for f in os.listdir(l_path):
            if f.endswith(".md") and not f.startswith("."):
                try:
                    c_data = frontmatter.load(os.path.join(l_path, f))
                    html_content = render_card_content(c_data.content)
                    
                    try:
                        order_val = int(c_data.metadata.get('order', 0))
                    except (ValueError, TypeError):
                        order_val = 0
                    
                    display_title = c_data.metadata.get('title', f.rsplit('-', 1)[0])
                    card_id = c_data.metadata.get('id')
                    if not card_id:
                        card_id = f.rsplit('-', 1)[-1].replace('.md', '') if '-' in f else uuid.uuid4().hex[:6]
                    
                    cards.append({
                        "filename": f, 
                        "title": display_title, 
                        "content": c_data.content,
                        "description": c_data.metadata.get('description'),
                        "id": card_id,
                        "meta": c_data.metadata, 
                        "html": html_content,
                        "order": order_val,
                        "labels": c_data.metadata.get('labels', []) 
                    })
                except Exception as e:
                    print(f"Error loading card {f}: {e}")

        cards.sort(key=lambda x: (x.get('order', 0), x.get('title', '')))

        l_meta_path = os.path.join(l_path, ".list_metadata.md")
        meta = BoardManager.read_meta(l_meta_path)
        list_display_name = meta.get('title', d.rsplit('-', 1)[0])

        lists.append({
            "dir": d, 
            "name": list_display_name, 
            "cards": cards, 
            "meta": meta
        })

    lists.sort(key=lambda x: int(x['meta'].get('order', 0)))
    board_meta = BoardManager.read_meta(os.path.join(path, ".board_metadata.md"))
    
    tags = {}
    if os.path.exists(TAGS_FILE):
        try:
            with open(TAGS_FILE, 'r') as f: 
                tags = json.load(f)
        except:
            pass
            
    return jsonify({
        "board_name": dir_name.rsplit('-', 1)[0],
        "board_dir": dir_name,
        "board_meta": board_meta,
        "lists": lists,
        "workstreams": workstreams,
        "milestones": milestones,
        "global_tags": tags
    })

@app.route('/')
def index():
    return render_template('index.html', boards=BoardManager.get_boards(), module_ui=module_manager.get_active_module_ui())

# -----------------------------
# ---- START Board actions ----
# -----------------------------
def get_board_context(dir_name):
    clean_rel, path = resolve_board_path(dir_name)
    if not path or not os.path.exists(path):
        return None
    _sync_board_tag_files(clean_rel)
    
    lists = []
    # Folder names to ignore
    excluded = ['assets', '.archive'] 
    
    # Get all subdirectories that aren't in the excluded list and don't start with '.'
    dirs = [
        d for d in os.listdir(path) 
        if os.path.isdir(os.path.join(path, d)) and d not in excluded and not d.startswith('.')
    ]
    
    for d in dirs:
        l_path = os.path.join(path, d)
        cards = []
        
        # 1. Collect and process all cards (.md files) in this list folder
        for f in os.listdir(l_path):
            if f.endswith(".md") and not f.startswith("."):
                file_path = os.path.join(l_path, f)
                try:
                    st = os.stat(file_path)
                    cache_key = (file_path, st.st_mtime_ns, st.st_size)
                    with _CARD_CACHE_LOCK:
                        cached_card = _CARD_CACHE.get(cache_key)

                    if cached_card is not None:
                        cards.append(dict(cached_card))
                        continue

                    c_data = frontmatter.load(file_path)
                    html_content = _build_card_preview_html(render_card_content(c_data.content))
                    
                    # Ensure order is an integer
                    try:
                        order_val = int(c_data.metadata.get('order', 0))
                    except (ValueError, TypeError):
                        order_val = 0
                    
                    # Get card title from metadata, fallback to filename
                    display_title = c_data.metadata.get('title', f.rsplit('-', 1)[0])
                    card_id = c_data.metadata.get('id')
                    if not card_id:
                        card_id = f.rsplit('-', 1)[-1].replace('.md', '') if '-' in f else uuid.uuid4().hex[:6]
                    
                    card_entry = {
                        "filename": f, 
                        "title": display_title, 
                        "description": c_data.metadata.get('description'),
                        "id": card_id,
                        "meta": c_data.metadata, 
                        "html": html_content,
                        "order": order_val,
                        "labels": c_data.metadata.get('labels', []) 
                    }
                    with _CARD_CACHE_LOCK:
                        if len(_CARD_CACHE) > 5000:
                            _CARD_CACHE.clear()
                        _CARD_CACHE[cache_key] = card_entry
                    cards.append(dict(card_entry))
                except Exception as e:
                    print(f"Error loading card {f}: {e}")

        # 2. Sort cards vertically within the list
        cards.sort(key=lambda x: (x.get('order', 0), x.get('title', '')))

        # 3. HANDLE LIST METADATA (Source of Truth for List Names)
        l_meta_path = os.path.join(l_path, ".list_metadata.md")
        meta = BoardManager.read_meta(l_meta_path)
        
        # IMPORTANT: Use 'title' from metadata if it exists, 
        # otherwise fallback to the directory name (minus the ID suffix)
        list_display_name = meta.get('title', d.rsplit('-', 1)[0])

        lists.append({
            "dir": d, 
            "name": list_display_name, 
            "cards": cards, 
            "meta": meta
        })

    # 4. Sort lists horizontally by their metadata order
    lists.sort(key=lambda x: int(x['meta'].get('order', 0)))
    
    # 5. Load Board Metadata (Ensure it reads the .md frontmatter version)
    board_meta = BoardManager.read_meta(os.path.join(path, ".board_metadata.md"))

    # 6. Load Global Tags
    tags = {}
    if os.path.exists(TAGS_FILE):
        try:
            with open(TAGS_FILE, 'r') as f: 
                tags = json.load(f)
        except Exception as e:
            print(f"Error loading tags: {e}")
            
    return {
        "board_name": dir_name.rsplit('-', 1)[0], 
        "board_dir": dir_name, 
        "lists": lists, 
        "board_meta": board_meta, 
        "global_tags": tags,
        "module_ui": module_manager.get_active_module_ui()
    }

@app.route('/board/<path:dir_name>')
def board(dir_name):
    ctx = get_board_context(dir_name)
    if not ctx: 
        return redirect(url_for('index'))
    return render_template('board.html', **ctx)

@app.route('/board/<path:dir_name>/card/new', strict_slashes=False)
def board_new_card(dir_name):
    ctx = get_board_context(dir_name)
    if not ctx: 
        return redirect(url_for('index'))
    list_dir = request.args.get('list')
    if not list_dir and ctx['lists']:
        list_dir = ctx['lists'][0]['dir']
    return render_template('board.html', **ctx, initial_action='new', initial_list=list_dir)

@app.route('/board/<path:dir_name>/card/<card_id>', strict_slashes=False)
def board_card(dir_name, card_id):
    if card_id == 'new':
        return board_new_card(dir_name)
    ctx = get_board_context(dir_name)
    if not ctx: 
        return redirect(url_for('index'))
    return render_template('board.html', **ctx, initial_card_id=card_id)

@app.route('/roadmap/<dir_name>')
def roadmap(dir_name):
    # Forward to modular blueprint route if roadmap module is registered
    if any(bp.startswith('roadmap') for bp in app.blueprints):
        return redirect(f"/modules/roadmap/board/{dir_name}")
    ctx = get_board_context(dir_name)
    if not ctx: 
        return redirect(url_for('index'))
    return render_template('roadmap.html', **ctx)

@app.route('/api/board/create', methods=['POST'])
def create_board():
    if request.is_json:
        data = request.json
    else:
        data = request.form
        
    board_name = data.get('name')
    template_key = data.get('template', 'generic')
    
    safe_board_name = re.sub(r"[<>:\"/\\|?*'`]", '', board_name).strip()
    if not safe_board_name: safe_board_name = "undefined"
    
    # 1. Setup Board Path
    board_id = data.get('id') or str(uuid.uuid4())[:4]
    dir_name = f"{safe_board_name}-{board_id}"
    
    board_path = os.path.join(BASE_DIR, dir_name)
    os.makedirs(board_path, exist_ok=True)
    _sync_board_tag_files(dir_name)

    # 2. Get Template Data
    tpl = TEMPLATES.get(template_key, TEMPLATES["generic"])

    # 3. Create Board Metadata (.board_metadata.md) as FRONTMATTER
    board_meta_path = os.path.join(board_path, '.board_metadata.md')
    
    # Create the frontmatter object
    post = frontmatter.Post("", 
        id=board_id,
        display_name=board_name,
        methodology=template_key,
        description=tpl["description"],
        created_at=time.time()
    )
    
    # Save as Markdown Frontmatter
    with open(board_meta_path, 'w', encoding='utf-8') as f:
        frontmatter.dump(post, f)

    # 4. Create List Folders and Metadata
    for index, phase in enumerate(tpl["phases"]):
        list_id = str(uuid.uuid4())[:4]
        list_slug = f"{phase["title"]}-{list_id}"
        list_dir = os.path.join(board_path, list_slug)
        os.makedirs(list_dir, exist_ok=True)
        
        meta_content = {
            'id': list_id,
            'title': phase["title"],
            'description': phase["desc"],
            'order': index,
            'color': '#ffffff'
        }
        
        with open(os.path.join(list_dir, '.list_metadata.md'), 'w', encoding='utf-8') as f:
            frontmatter.dump(frontmatter.Post("", **meta_content), f)

    if request.is_json or request.headers.get('Accept') == 'application/json':
        return jsonify(status="ok", board_dir=dir_name)
    return redirect('/')

@app.route('/api/board/archive', methods=['POST'])
def archive_board():
    data = request.json
    board_dir = data.get('board_dir')
    
    src = os.path.join(BASE_DIR, board_dir)
    archive_base = os.path.join(BASE_DIR, ".archive")
    dest = os.path.join(archive_base, board_dir)
    
    try:
        os.makedirs(archive_base, exist_ok=True)
        # Handle collision if board was previously archived
        if os.path.exists(dest):
            dest += f"_{int(time.time())}"
            
        shutil.move(src, dest)
        return jsonify(status="ok")
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/board/delete', methods=['POST'])
def delete_board():
    data = request.json
    board_dir = data.get('board_dir')
    path = os.path.join(BASE_DIR, board_dir)
    
    try:
        if os.path.exists(path):
            shutil.rmtree(path)
            return jsonify(status="ok")
        return jsonify(status="error", message="Board not found"), 404
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/board/get_archived', methods=['GET'])
def get_archived_boards():
    archive_base = os.path.join(BASE_DIR, ".archive")
    archived_boards = []
    
    if os.path.exists(archive_base):
        for d in os.listdir(archive_base):
            if os.path.isdir(os.path.join(archive_base, d)):
                archived_boards.append(d)
                
    return jsonify(boards=archived_boards)

@app.route('/api/board/recover', methods=['POST'])
def recover_board():
    data = request.json
    board_dir = data.get('board_dir') # Expected: "Project-Name-7b5c"
    
    src = os.path.join(BASE_DIR, ".archive", board_dir)
    dest = os.path.join(BASE_DIR, board_dir)
    
    try:
        if os.path.exists(src):
            # Collision handling: if a board with the same name was created since archiving
            if os.path.exists(dest):
                dest += f"_recovered_{int(time.time())}"
            
            shutil.move(src, dest)
            return jsonify(status="ok")
        return jsonify(status="error", message="Archived board not found"), 404
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500
# ---------------------------
# ---- END Board actions ----
# ---------------------------

# ----------------------------
# ---- START Card actions ----
# ----------------------------
@app.route('/api/card/get/<path:board_dir>/<list_dir>/<filename>')
def get_card(board_dir, list_dir, filename):
    resolved_list_dir = resolve_list_dir(board_dir, list_dir)
    path = os.path.join(BASE_DIR, board_dir, resolved_list_dir, filename)
    post = frontmatter.load(path)
    
    # Logic to find the names of dependencies for display (single pass)
    deps_raw = post.metadata.get('depends_on', [])
    deps_display = []
    if deps_raw:
        board_path = os.path.join(BASE_DIR, board_dir)
        dep_id_set = {str(d) for d in deps_raw}
        dep_map = {}
        for root, dirs, files in os.walk(board_path):
            for f in files:
                if f.endswith(".md") and not f.startswith("."):
                    for d_id in dep_id_set:
                        if f.endswith(f"-{d_id}.md"):
                            dep_map[d_id] = f.rsplit('-', 1)[0]
        for dep_id in deps_raw:
            str_id = str(dep_id)
            deps_display.append({"id": dep_id, "name": dep_map.get(str_id, str_id)})
    
    # "title": filename.rsplit('-', 1)[0],
    card_id = post.metadata.get('id', filename.rsplit('-', 1)[-1].replace('.md', '') if '-' in filename else '')
    return jsonify({
        "id":            card_id,
        "title":         post.metadata.get('title', filename.rsplit('-', 1)[0]), # Return start date
        "content":       render_card_content(post.content),
        "deadline":      post.metadata.get('deadline', ''),
        "depends_on":    deps_display, # Returns objects with names
        "progress":      post.metadata.get('progress', 0), # Returns percentage completed
        "labels":        post.metadata.get('labels', []), # Returns tags
        "start_date":    post.metadata.get('start_date', ''), # Return start date
        "duration":      post.metadata.get('duration', ''), # Return duration
        "delay":         post.metadata.get('delay', '0d'), # Return delay
        'workstream_id': post.metadata.get('workstream_id', '0'), # Return workstream ID
        "hint":          post.metadata.get('hint') or (post.metadata.get('risk') or {}).get('hint', '')
    })

def serialize_card_for_ui(post, filename, list_dir):
    """Serialize a card frontmatter Post into the JSON shape expected by the board UI."""
    meta = dict(post.metadata) if post.metadata else {}
    card_id = meta.get('id') or (filename.rsplit('-', 1)[-1].replace('.md', '') if '-' in filename else '')
    try:
        order_val = int(meta.get('order', 0) or 0)
    except (ValueError, TypeError):
        order_val = 0
    return {
        "id": card_id,
        "filename": filename,
        "list_dir": list_dir,
        "title": meta.get('title', filename.rsplit('-', 1)[0]),
        "html": render_card_content(post.content or ''),
        "order": order_val,
        "progress": meta.get('progress', 0),
        "deadline": meta.get('deadline', ''),
        "start_date": meta.get('start_date', ''),
        "duration": meta.get('duration', '0d'),
        "workstream_id": meta.get('workstream_id', '0'),
        "labels": meta.get('labels', []) or [],
        "depends_on": meta.get('depends_on', []) or []
    }

@app.route('/api/card/update', methods=['POST'])
def update_card():
    if request.is_json:
        data = request.json
    else:
        data = request.form

    board_dir     = data.get('board_dir')
    list_dir      = data.get('list_dir')
    resolved_list_dir = resolve_list_dir(board_dir, list_dir)
    old_filename  = data.get('filename')
    title         = data.get('title', 'Untitled').strip()
    content_html  = data.get('content', '')  
    deadline      = data.get('deadline', '')
    progress      = data.get('progress', 0)
    start_date    = data.get('start_date', '')
    task_duration = data.get('duration', '')
    task_delay    = data.get('delay', '0d')
    workstream_id = data.get('workstream_id', '0')

    list_path = os.path.join(BASE_DIR, board_dir, resolved_list_dir)
    resolved_old_filename = resolve_card_filename(list_path, old_filename)
    old_path = os.path.join(list_path, resolved_old_filename)
    
    if not os.path.exists(old_path):
        return "File not found", 404

    post = frontmatter.load(old_path)
    
    post.content = content_html
    post.metadata['title'] = title
    post.metadata['deadline'] = deadline
    post.metadata['progress'] = progress
    post.metadata['start_date'] = start_date
    post.metadata['duration'] = task_duration
    post.metadata['delay'] = task_delay
    post.metadata['workstream_id'] = workstream_id
 
    labels_raw = data.get('labels', '[]')
    if isinstance(labels_raw, list):
        post.metadata['labels'] = labels_raw
    else:
        try:
            post.metadata['labels'] = json.loads(labels_raw)
        except:
            post.metadata['labels'] = []

    # Preserve client card ID if present in YAML metadata, otherwise extract from the filename
    card_id = post.metadata.get('id')
    if not card_id:
        card_id = resolved_old_filename.rsplit('-', 1)[1] if '-' in resolved_old_filename else uuid.uuid4().hex[:6]
        card_id = card_id.replace('.md', '')
    post.metadata['id'] = card_id
    
    safe_title = re.sub(r"[<>:\"/\\|?*'`]", '', title).strip()
    if not safe_title: safe_title = "untitled"
    
    new_filename = f"{safe_title}-{card_id}.md"
    new_path = os.path.join(list_path, new_filename)

    with open(old_path, 'w', encoding='utf-8') as f:
        frontmatter.dump(post, f, sort_keys=False)

    final_filename = resolved_old_filename
    if resolved_old_filename != new_filename:
        try:
            os.rename(old_path, new_path)
            final_filename = new_filename
        except Exception as e:
            print(f"Rename failed: {e}")

    if deadline:
        try:
            auto_sync_event(post, final_filename, board_dir, resolved_list_dir)
        except gcal_sync.CalendarAuthRequired:
            return jsonify({
                "status": "auth_required", 
                "message": "Google Calendar authentication required.",
                "url": "/api/google/oauth/start"
            }), 401
        
    if request.is_json or request.headers.get('Accept') == 'application/json':
        return jsonify(status="ok", filename=final_filename, card=serialize_card_for_ui(post, final_filename, resolved_list_dir))
    return redirect(url_for('board', dir_name=board_dir))

@app.route('/api/card/update_roadmap/<board_dir>/<list_dir>/<card_id>', methods=['POST'])
def update_card_roadmap(board_dir, list_dir, card_id):
    """
    Updates a card's timeline properties (start_date, deadline, workstream_id)
    when it is updated or moved within the Roadmap interface.
    """
    data = request.json or {}
    board_path = os.path.join(BASE_DIR, board_dir)
    card_path = None
    final_filename = None

    # Locate the card file by searching for a file that ends with the ID
    suffix = f"-{card_id}.md"
    found = False
    for root, dirs, files in os.walk(board_path):
        for f_name in files:
            if f_name.endswith(suffix):
                card_path = os.path.join(root, f_name)
                list_dir = os.path.basename(root)
                final_filename = f_name
                found = True
                break
        if found:
            break

    if not card_path or not os.path.exists(card_path):
        return jsonify(status="error", message=f"Card file with ID {card_id} not found"), 404

    try:
        # Load, modify front-matter fields, and re-serialize
        with open(card_path, 'r', encoding='utf-8') as f:
            post = frontmatter.load(f)
            
        if 'start_date' in data:
            post['start_date'] = data['start_date']
        if 'deadline' in data:
            post['deadline'] = data['deadline']
        if 'workstream_id' in data:
            post['workstream_id'] = data['workstream_id']
        if 'roadmap_row' in data:
            if data['roadmap_row'] is None or data['roadmap_row'] == '':
                post.metadata.pop('roadmap_row', None)
            else:
                post['roadmap_row'] = int(data['roadmap_row'])
            
        # Recompute baseline structural duration if parameters change
        if post.get('start_date') and post.get('deadline'):
            try:
                d1 = time.strptime(str(post['start_date']), "%Y-%m-%d")
                d2 = time.strptime(str(post['deadline']), "%Y-%m-%d")
                delta_days = (time.mktime(d2) - time.mktime(d1)) / (24 * 3600)
                post['duration'] = f"{int(max(0, delta_days))}d"
            except Exception:
                pass

        with open(card_path, 'w', encoding='utf-8') as f:
            f.write(frontmatter.dumps(post))
            
        # Trigger calendar updates if synchronizations are configured
        auto_sync_event(post, final_filename, board_dir, list_dir)
        
        return jsonify(status="success", message="Card tracking parameters synchronized successfully")
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/card/create', methods=['POST'])
def create_card():
    if request.is_json:
        data = request.json
    else:
        data = request.form

    board_dir     = data.get('board_dir')
    list_dir      = data.get('list_dir')
    resolved_list_dir = resolve_list_dir(board_dir, list_dir)
    title         = data.get('title', 'Untitled').strip()
    content_html  = data.get('content', '') 
    deadline      = data.get('deadline', '')
    start_date    = data.get('start_date', '')
    duration      = data.get('duration', '')
    delay         = data.get('delay', '0d')
    progress      = data.get('progress', 0)
    workstream_id = data.get('workstream_id', '0')
    
    labels_raw = data.get('labels', '[]')
    if isinstance(labels_raw, list):
        labels = labels_raw
    else:
        try:
            labels = json.loads(labels_raw)
        except:
            labels = []
    
    list_path = os.path.join(BASE_DIR, board_dir, resolved_list_dir)
    
    max_order = -1
    if os.path.exists(list_path):
        for f in os.listdir(list_path):
            if f.endswith(".md") and not f.startswith("."):
                try:
                    c_data = frontmatter.load(os.path.join(list_path, f))
                    order = int(c_data.metadata.get('order', 0))
                    if order > max_order:
                        max_order = order
                except:
                    continue
    new_order = max_order + 1

    card_id = data.get('id') or uuid.uuid4().hex[:6]
    
    safe_title = re.sub(r"[<>:\"/\\|?*'`]", '', title).strip()
    if not safe_title: safe_title = "untitled"
    
    new_filename = f"{safe_title}-{card_id}.md"
    path = os.path.join(list_path, new_filename)
    
    post = frontmatter.Post(content_html)
    
    post.metadata['title'] = title
    post.metadata['id'] = card_id
    post.metadata['order'] = new_order
    post.metadata['depends_on'] = data.get('depends_on', [])
    post.metadata['progress'] = progress
    post.metadata['labels'] = labels
    post.metadata['deadline'] = deadline
    post.metadata['start_date'] = start_date
    post.metadata['duration'] = duration
    post.metadata['delay'] = delay
    post.metadata['workstream_id'] = workstream_id
        
    with open(path, 'w', encoding='utf-8') as f:
        frontmatter.dump(post, f, sort_keys=False)
        
    if deadline:
        try:
            auto_sync_event(post, new_filename, board_dir, resolved_list_dir)
        except gcal_sync.CalendarAuthRequired:
            return jsonify({
                "status": "auth_required", 
                "message": "Google Calendar authentication required.",
                "url": "/api/google/oauth/start"
            }), 401
        
    if request.is_json or request.headers.get('Accept') == 'application/json':
        return jsonify(status="ok", filename=new_filename, id=card_id, card=serialize_card_for_ui(post, new_filename, resolved_list_dir))
    return redirect(url_for('board', dir_name=board_dir))


@app.route('/api/card/duplicate', methods=['POST'])
def duplicate_card():
    data = request.json or {}
    board_dir = str(data.get('board_dir') or '').strip()
    list_dir = str(data.get('list_dir') or '').strip()
    filename = os.path.basename(str(data.get('filename') or '').strip())
    keep_dependencies = bool(data.get('keep_dependencies', False))

    if not board_dir or not list_dir or not filename:
        return jsonify(status="error", message="Missing board_dir, list_dir, or filename"), 400

    resolved_list_dir = resolve_list_dir(board_dir, list_dir)
    list_path = os.path.abspath(os.path.join(BASE_DIR, board_dir, resolved_list_dir))
    src_path = os.path.abspath(os.path.join(list_path, filename))

    if not is_safe_path(BASE_DIR, list_path) or not is_safe_path(list_path, src_path) or not os.path.exists(src_path):
        return jsonify(status="error", message="Source card not found"), 404

    try:
        with open(src_path, 'r', encoding='utf-8') as f:
            src_post = frontmatter.load(f)
    except Exception as e:
        return jsonify(status="error", message=f"Failed to read source card: {e}"), 500

    orig_order = int(src_post.metadata.get('order', 0) or 0)
    target_order = orig_order + 1
    orig_title = str(src_post.metadata.get('title', 'Untitled')).strip()
    new_title = f"(Copy of) {orig_title}"
    new_id = uuid.uuid4().hex[:6]

    safe_title = re.sub(r"[<>:\"/\\|?*'`]", '', new_title).strip() or "untitled"
    new_filename = f"{safe_title}-{new_id}.md"
    dest_path = os.path.abspath(os.path.join(list_path, new_filename))
    if not is_safe_path(list_path, dest_path):
        return jsonify(status="error", message="Invalid target path"), 400

    labels = list(src_post.metadata.get('labels') or [])
    if board_dir.replace('\\', '/').endswith('.decision_log'):
        decision_status_ids = {'tag-1796891801916', 'tag-1796891807768', 'tag-1796891868260', 'tag-1796894196866'}
        labels = [t for t in labels if t not in decision_status_ids]
        if 'tag-1796891801916' not in labels:
            labels.insert(0, 'tag-1796891801916')

    depends_on = list(src_post.metadata.get('depends_on') or []) if keep_dependencies else []

    # Fast frontmatter-only order shift (+1) for cards at or after target_order (avoids re-dumping large bodies)
    order_re = re.compile(r'^(order:\s*)(\d+)(\s*)$', re.M)
    for fname in os.listdir(list_path):
        if not fname.endswith('.md') or fname.startswith('.') or fname == new_filename:
            continue
        fpath = os.path.join(list_path, fname)
        try:
            with open(fpath, 'r', encoding='utf-8') as f:
                raw_text = f.read()
            if not raw_text.startswith('---'):
                continue
            end_idx = raw_text.find('\n---', 3)
            if end_idx == -1:
                continue
            header = raw_text[:end_idx]
            m = order_re.search(header)
            if not m:
                continue
            cur_ord = int(m.group(2))
            if cur_ord >= target_order:
                new_header = header[:m.start(2)] + str(cur_ord + 1) + header[m.end(2):]
                with open(fpath, 'w', encoding='utf-8') as f:
                    f.write(new_header + raw_text[end_idx:])
        except Exception:
            continue

    new_post = frontmatter.Post(src_post.content or '')
    new_post.metadata['title'] = new_title
    new_post.metadata['id'] = new_id
    new_post.metadata['order'] = target_order
    new_post.metadata['depends_on'] = depends_on
    new_post.metadata['progress'] = '0'
    new_post.metadata['labels'] = labels
    new_post.metadata['deadline'] = src_post.metadata.get('deadline', '')
    new_post.metadata['start_date'] = src_post.metadata.get('start_date', '')
    new_post.metadata['duration'] = src_post.metadata.get('duration', '')
    new_post.metadata['delay'] = '0d'
    new_post.metadata['workstream_id'] = src_post.metadata.get('workstream_id', '0')
    if 'roadmap_row' in src_post.metadata:
        new_post.metadata['roadmap_row'] = src_post.metadata['roadmap_row']

    with open(dest_path, 'w', encoding='utf-8') as f:
        frontmatter.dump(new_post, f, sort_keys=False)

    return jsonify(
        status="ok",
        filename=new_filename,
        id=new_id,
        list_dir=resolved_list_dir,
        order=target_order,
        card=serialize_card_for_ui(new_post, new_filename, resolved_list_dir)
    )

@app.route('/api/move', methods=['POST'])
def move_card():
    data = request.json
    board_dir = data.get('board_dir')
    filename = data.get('file')
    old_list = data.get('old_list')
    new_list = data.get('new_list')
    resolved_old_list = resolve_list_dir(board_dir, old_list)
    resolved_new_list = resolve_list_dir(board_dir, new_list)
    old_sequence = data.get('old_list_sequence', [])
    new_sequence = data.get('new_list_sequence', [])

    if not board_dir or not filename or not old_list or not new_list:
        return jsonify(status="error", message="Missing parameter variables"), 400

    # Define paths
    board_path = os.path.join(BASE_DIR, board_dir)
    old_file_path = os.path.join(board_path, resolved_old_list, filename)
    new_file_path = os.path.join(board_path, resolved_new_list, filename)

    try:
        # 1. If moving across columns, physically relocate the primary file and any dependent stack files
        if old_list != new_list:
            files_to_relocate = [filename]
            additional_files = data.get('additional_files', [])
            if isinstance(additional_files, list):
                for af in additional_files:
                    if af and isinstance(af, str) and af not in files_to_relocate:
                        files_to_relocate.append(af)

            for f_rel in files_to_relocate:
                src_path = os.path.join(board_path, resolved_old_list, f_rel)
                dst_path = os.path.join(board_path, resolved_new_list, f_rel)
                if os.path.exists(src_path):
                    shutil.move(src_path, dst_path)
                elif os.path.exists(dst_path):
                    # Already relocated (e.g. from prior attempt or sync queue replay)
                    pass
                elif f_rel == filename:
                    return jsonify(status="error", message="Source file not found on disk"), 404

        # 2. Re-index the destination list sequence (0, 1, 2, 3...)
        for index, f_name in enumerate(new_sequence):
            target_path = os.path.join(board_path, resolved_new_list, f_name)
            if os.path.exists(target_path):
                post = frontmatter.load(target_path)
                if post.get('order') != index:
                    post['order'] = index
                    with open(target_path, 'w', encoding='utf-8') as f:
                        frontmatter.dump(post, f)

        # 3. Re-index the original source list sequence if it was a cross-list move
        if old_list != new_list:
            for index, f_name in enumerate(old_sequence):
                target_path = os.path.join(board_path, resolved_old_list, f_name)
                if os.path.exists(target_path):
                    post = frontmatter.load(target_path)
                    if post.get('order') != index:
                        post['order'] = index
                        with open(target_path, 'w', encoding='utf-8') as f:
                            frontmatter.dump(post, f)

        return jsonify(status="ok")

    except Exception as e:
        print(f"Error handling card ordering rewrite: {e}")
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/delete_card', methods=['POST'])
def delete_card():
    data = request.json
    board = data.get('board')
    list_dir = data.get('list')
    resolved_list_dir = resolve_list_dir(board, list_dir)
    filename = data.get('filename')

    if not board or not list_dir or not filename:
        return jsonify(status="error", message="Missing path info"), 400

    list_path = os.path.join(BASE_DIR, board, resolved_list_dir)
    resolved_filename = resolve_card_filename(list_path, filename)
    card_path = os.path.join(list_path, resolved_filename)

    try:
        if os.path.exists(card_path):
            # 1. Parse the frontmatter metadata to check for a deadline
            post = frontmatter.load(card_path)
            
            # 2. Clear out the Google Calendar appointment if a deadline exists
            try:
                auto_delete_event(post, resolved_filename)
            except gcal_sync.CalendarAuthRequired:
                return jsonify({
                    "status": "auth_required", 
                    "message": "Google Calendar authentication required.",
                    "url": "/api/google/oauth/start"
                }), 401

            # 3. Delete the local markdown file from disk
            os.remove(card_path)
            return jsonify(status="ok")
        else:
            return jsonify(status="error", message="File not found"), 404
            
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

# Link cards (dependency)
@app.route('/api/card/link', methods=['POST'])
def link_cards():
    data = request.json
    target_id = data['target_id'] # The card that depends on others
    source_id = data['source_id'] # The dependency card
    board_dir = data['board_dir']

    # We must find the files because we only have IDs
    board_path = os.path.join(BASE_DIR, board_dir)
    target_file = None
    
    # Search for the target card file
    for root, dirs, files in os.walk(board_path):
        for f in files:
            if f.endswith(f"-{target_id}.md"):
                target_file = os.path.join(root, f)
                break
    
    if target_file:
        post = frontmatter.load(target_file)
        deps = post.metadata.get('depends_on', [])
        if source_id not in deps:
            deps.append(source_id)
            post.metadata['depends_on'] = deps
            with open(target_file, 'w', encoding='utf-8') as f:
                f.write(frontmatter.dumps(post).encode('utf-8'))
        return jsonify(status="ok")
    return jsonify(status="error"), 404
# --------------------------
# ---- END Card actions ----
# --------------------------

# ------------------------------
# ---- START Card archiving ----
# ------------------------------
@app.route('/api/card/archive', methods=['POST'])
def archive_card():
    data = request.json
    board_dir = data.get('board_dir')
    list_dir = data.get('list_dir')
    resolved_list_dir = resolve_list_dir(board_dir, list_dir)
    filename = data.get('filename')
    
    list_path = os.path.join(BASE_DIR, board_dir, resolved_list_dir)
    resolved_filename = resolve_card_filename(list_path, filename)
    src_path = os.path.join(list_path, resolved_filename)
    
    # Define the specific subfolder path within .archive
    target_archive_dir = os.path.join(BASE_DIR, board_dir, ".archive", resolved_list_dir)
    
    # Ensure the archive/ListName/ directory exists
    if not os.path.exists(target_archive_dir):
        os.makedirs(target_archive_dir, exist_ok=True)
        
    if os.path.exists(src_path):
        try:
            # 1. Parse frontmatter metadata to check for a deadline before archiving
            post = frontmatter.load(src_path)
            
            # 2. Clear out the Google Calendar appointment if a deadline exists
            auto_delete_event(post, resolved_filename)
            
            # 3. Strip the deadline from the frontmatter metadata for data integrity
            post.metadata['deadline'] = ''
            
            # 4. Save the modified card back to its original location before moving it
            with open(src_path, 'w', encoding='utf-8') as f:
                frontmatter.dump(post, f, sort_keys=False)
                
        except gcal_sync.CalendarAuthRequired:
            # Catch the authorization failure and return a 401 code 
            # so the frontend fetch can gracefully handle credentials renewal
            return jsonify({
                "status": "auth_required", 
                "message": "Google Calendar authentication required.",
                "url": "/api/google/oauth/start"
            }), 401
        except Exception as e:
            # Log any structural file parsing errors but proceed with the archive
            print(f"Error parsing or editing frontmatter for archive: {e}")

        # Keep original filename, move into the subfolder
        dest_path = os.path.join(target_archive_dir, resolved_filename)
        
        # Collision handling
        if os.path.exists(dest_path):
            name, ext = os.path.splitext(resolved_filename)
            dest_path = os.path.join(target_archive_dir, f"{name}_{int(time.time())}{ext}")
            
        shutil.move(src_path, dest_path)
        return jsonify(status="ok")
        
    return jsonify(status="error", message="Source file not found"), 404

# Get list of archived cards
@app.route('/api/list/get_archive', methods=['POST'])
def get_archive():
    data = request.json
    board_dir = data.get('board')
    archive_path = os.path.join(BASE_DIR, board_dir, ".archive")
    
    archived_files = []
    if os.path.exists(archive_path):
        # Walk through .archive to find all .md files
        for root, dirs, files in os.walk(archive_path):
            for file in files:
                if file.endswith(".md"):
                    # Create a relative path from the .archive folder
                    # Result: "list-folder/card.md"
                    rel_path = os.path.relpath(os.path.join(root, file), archive_path)
                    archived_files.append(rel_path.replace("\\", "/"))
    
    return jsonify(files=archived_files)
# ----------------------------
# ---- END Card archiving ----
# ----------------------------

# ----------------------------------
# ---- START Manage attachments ----
# ----------------------------------
@app.route('/api/upload/<path:board_dir>', methods=['POST'])
def upload_file(board_dir):
    if 'image' not in request.files:
        return jsonify(error="No file"), 400
    
    file = request.files['image']
    if file.filename == '':
        return jsonify(error="No filename"), 400

    # Create assets folder inside the board directory
    assets_path = os.path.join(BASE_DIR, board_dir, "assets")
    os.makedirs(assets_path, exist_ok=True)

    # Save file with a unique name to avoid collisions
    ext = os.path.splitext(file.filename)[1]
    filename = f"{uuid.uuid4().hex}{ext}"
    file.save(os.path.join(assets_path, filename))

    # Return the relative path for the Markdown file
    return jsonify(url=f"/api/assets/{board_dir}/{filename}")

@app.route('/api/upload-file/<path:board_dir>', methods=['POST'])
def upload_generic_file(board_dir):
    if 'file' not in request.files:
        return jsonify(error="No file"), 400
    
    file = request.files['file']
    if file.filename == '':
        return jsonify(error="No filename"), 400

    # Use the same assets folder
    assets_path = os.path.join(BASE_DIR, board_dir, "assets")
    os.makedirs(assets_path, exist_ok=True)

    # Preserve original filename for generic files to make them recognizable
    safe_filename = f"{uuid.uuid4().hex[:6]}-{file.filename}"
    file.save(os.path.join(assets_path, safe_filename))

    # Return info for the link
    return jsonify({
        "url": f"/api/assets/{board_dir}/{safe_filename}",
        "name": file.filename
    })

@app.route('/api/assets/<path:board_dir>/<filename>')
def serve_asset(board_dir, filename):
    # Serve the image so it shows up in the browser/editor
    return send_from_directory(os.path.join(BASE_DIR, board_dir, "assets"), filename)
# ---------------------------------
# ---- END: Manage attachments ----
# ---------------------------------

# -----------------------------
# ---- START Calendar Sync ----
# -----------------------------
_GCAL_OAUTH_STATES = {}


def _gcal_callback_url():
    base = request.host_url.rstrip('/')
    return f"{base}/api/google/oauth/callback"


@app.route('/api/google/status', methods=['GET'])
def api_google_status():
    info = gcal_sync.get_credentials_info()
    info["callback_url"] = _gcal_callback_url()
    return jsonify(status="ok", **info)


@app.route('/api/google/credentials', methods=['POST'])
def api_google_save_credentials():
    data = request.get_json(silent=True) or {}
    raw_json = data.get("credentials_json")
    if not raw_json and "file" in request.files:
        raw_json = request.files["file"].read().decode("utf-8", errors="replace")
    if not raw_json:
        return jsonify(status="error", message="No credentials JSON provided."), 400
    try:
        client_type = gcal_sync.save_credentials_json(str(raw_json))
        return jsonify(status="ok", client_type=client_type, callback_url=_gcal_callback_url())
    except ValueError as e:
        return jsonify(status="error", message=str(e)), 400
    except Exception as e:
        return jsonify(status="error", message=f"Failed to save credentials: {e}"), 500


@app.route('/api/google/oauth/start', methods=['GET'])
def api_google_oauth_start():
    if request.scheme == 'http':
        os.environ['OAUTHLIB_INSECURE_TRANSPORT'] = '1'
    redirect_uri = _gcal_callback_url()
    try:
        flow = gcal_sync.build_web_oauth_flow(redirect_uri=redirect_uri)
        auth_url, state = flow.authorization_url(
            access_type='offline',
            include_granted_scopes='true',
            prompt='consent'
        )
        # Prune expired states (>10 min) and store state + PKCE code_verifier if present
        now_ts = time.time()
        for k in [k for k, v in _GCAL_OAUTH_STATES.items() if now_ts - v.get("ts", 0) > 600]:
            _GCAL_OAUTH_STATES.pop(k, None)
        _GCAL_OAUTH_STATES[state] = {
            "ts": now_ts,
            "redirect_uri": redirect_uri,
            "code_verifier": getattr(flow, "code_verifier", None),
        }
        return redirect(auth_url)
    except gcal_sync.CalendarAuthRequired as e:
        return (
            f"<html><body style='font-family:system-ui,sans-serif;padding:32px;max-width:560px;margin:auto;'>"
            f"<h2 style='color:#dc2626;'>Google Credentials Required</h2>"
            f"<p>{str(e)}</p>"
            f"<p>Return to the <a href='/'>OpenBoard Dashboard</a> and open <strong>📅 Google Calendar</strong> to upload your <code>credentials.json</code>.</p>"
            f"</body></html>"
        ), 400


@app.route('/api/google/oauth/callback', methods=['GET'])
def api_google_oauth_callback():
    if request.scheme == 'http':
        os.environ['OAUTHLIB_INSECURE_TRANSPORT'] = '1'
    state = request.args.get('state', '')
    err = request.args.get('error', '')
    if err:
        import html as _html
        return (
            f"<html><body style='font-family:system-ui,sans-serif;padding:32px;max-width:560px;margin:auto;'>"
            f"<h2 style='color:#dc2626;'>Google Authorization Cancelled</h2>"
            f"<p>Google returned: <code>{_html.escape(str(err))}</code></p>"
            f"<button onclick='window.close()' style='padding:8px 14px;cursor:pointer;'>Close Window</button>"
            f"</body></html>"
        ), 400

    saved = _GCAL_OAUTH_STATES.pop(state, None)
    if not saved:
        return (
            "<html><body style='font-family:system-ui,sans-serif;padding:32px;max-width:560px;margin:auto;'>"
            "<h2 style='color:#dc2626;'>Invalid or Expired OAuth State</h2>"
            "<p>Please close this window and start the Google Calendar connection again.</p>"
            "</body></html>"
        ), 400

    try:
        flow = gcal_sync.build_web_oauth_flow(
            redirect_uri=saved["redirect_uri"],
            state=state,
            code_verifier=saved.get("code_verifier"),
        )
        flow.fetch_token(authorization_response=request.url)
        gcal_sync.save_token_credentials(flow.credentials)
        return (
            "<html><body style='font-family:system-ui,sans-serif;padding:32px;max-width:560px;margin:auto;text-align:center;'>"
            "<h2 style='color:#16a34a;'>✅ Google Calendar Connected!</h2>"
            "<p>Your OAuth token has been saved to <code>google/token.json</code>.</p>"
            "<p style='color:#64748b;font-size:0.9em;'>You can close this tab and return to OpenBoard.</p>"
            "<script>try{if(window.opener){window.opener.postMessage({type:'gcal-connected'}, window.location.origin);}setTimeout(()=>window.close(), 1200);}catch(e){}</script>"
            "<a href='/' style='display:inline-block;margin-top:12px;padding:8px 16px;background:#0284c7;color:#fff;text-decoration:none;border-radius:6px;font-weight:600;'>Return to OpenBoard</a>"
            "</body></html>"
        )
    except Exception as e:
        import html as _html
        return (
            f"<html><body style='font-family:system-ui,sans-serif;padding:32px;max-width:560px;margin:auto;'>"
            f"<h2 style='color:#dc2626;'>OAuth Token Exchange Failed</h2>"
            f"<p>{_html.escape(str(e))}</p>"
            f"<p style='color:#64748b;font-size:0.9em;'>Ensure your OAuth client has <code>{_html.escape(saved['redirect_uri'])}</code> configured as an Authorized Redirect URI (or use a Desktop App client on localhost).</p>"
            f"</body></html>"
        ), 400


@app.route('/api/google/disconnect', methods=['POST'])
def api_google_disconnect():
    gcal_sync.disconnect_google_account()
    return jsonify(status="ok")


@app.route('/api/sync-calendar', methods=['GET', 'POST'])
def trigger_sync():
    try:
        gcal_sync.sync_deadlines()
        return jsonify(status="ok", message="Google Calendar sync complete.")
    except gcal_sync.CalendarAuthRequired as e:
        return jsonify(status="auth_required", message=str(e), url="/api/google/oauth/start"), 401

# Trigger sync to Google Calendar upon deadline add/edit
def auto_sync_event(post, filename, board_dir, list_dir):
    if not gcal_sync.is_sync_enabled():
        return
    try:
        # Dynamically get the current host (e.g., http://192.168.0.228:5020)
        base_url = request.host_url.rstrip('/') 
        card_url = f"{base_url}/board/{board_dir}"
        # We also pass base_url so gcal_sync can fix attachment links
        gcal_sync.sync_single_card(post, filename, card_url, base_url)
    except gcal_sync.CalendarAuthRequired:
        # Re-raise this specific exception so the route can catch it 
        # and send a 401 response back to the frontend javascript
        raise
    except Exception as e:
        # Continue catching all other generic, non-auth related failures
        print(f"Calendar sync failed for an unexpected reason: {e}")

# Helper to delete event when the card is deleted
def auto_delete_event(post, filename):
    # Only make a network call to Google if sync is configured & connected and the card has a deadline
    if not gcal_sync.is_sync_enabled() or not post.metadata.get('deadline'):
        return

    try:
        # Extract the card_id from the filename (e.g., "my-task-ca423a.md" -> "ca423a")
        card_id = filename.rsplit('-', 1)[-1].replace('.md', '')
        
        # Get the calendar service
        service = gcal_sync.get_calendar_service()
        
        # Query for any events matching this unique card ID
        events_result = service.events().list(calendarId='primary', q=card_id).execute()
        events = events_result.get('items', [])
        
        # Delete matching events
        for event in events:
            service.events().delete(calendarId='primary', eventId=event['id']).execute()
            
    except gcal_sync.CalendarAuthRequired:
        # Re-raise so the route can catch it and return a 401
        raise
    except Exception as e:
        # Log other calendar errors without crashing the file deletion success response
        print(f"Calendar event deletion failed for an unexpected reason: {e}")

# ---------------------------
# ---- END Calendar Sync ----
# ---------------------------

# ---------------------------------
# ---- START Card Dependencies ----
# ---------------------------------
@app.route('/api/card/add-dependency', methods=['POST'])
def add_dependency():
    data = request.json
    target_id = data.get('card_id')
    source_id = data.get('depends_on')
    board_dir = data.get('board_dir')
    auto_epic_enabled = data.get('auto_epic', True)
    epic_threshold = int(data.get('epic_threshold', 2))
    
    if not target_id or not source_id or source_id == "None":
        return jsonify(status="error"), 400

    board_path = os.path.join(BASE_DIR, board_dir)
    target_file_path = None

    # Find the target card file
    for root, dirs, files in os.walk(board_path):
        for f in files:
            if f.endswith(f"-{target_id}.md"):
                target_file_path = os.path.join(root, f)
                break
        if target_file_path: break

    if not target_file_path:
        return jsonify(status="error", message="Target card not found"), 404

    # 1. Load the card
    post = frontmatter.load(target_file_path)
    
    # 2. Update dependencies directly on the post object
    # We use post.get() and post[...] instead of post.metadata
    deps = post.get('depends_on', [])
    if not isinstance(deps, list):
        deps = []
    
    if source_id not in deps:
        deps.append(source_id)
        post['depends_on'] = deps # This ensures the change is registered for dump()

    # 3. Auto-Epic Logic (Now Conditional)
    if auto_epic_enabled and len(deps) >= epic_threshold:
        epic_tag_id = getTagIDfromValue("Epic")
        if epic_tag_id:
            labels = post.get('labels', [])
            if not isinstance(labels, list): labels = []
            if epic_tag_id not in labels:
                labels.append(epic_tag_id)
                post['labels'] = labels

    # 4. Save using 'w' UTF-8 to maintain UTF-8 and YAML structure
    with open(target_file_path, 'w', encoding='utf-8') as f:
        frontmatter.dump(post, f, sort_keys=False)
            
    return jsonify(status="success")

@app.route('/api/card/remove-dependency', methods=['POST'])
def remove_dependency():
    data = request.json
    board_dir = data.get('board_dir')
    list_dir = data.get('list_dir')
    resolved_list_dir = resolve_list_dir(board_dir, list_dir)
    card_file = data.get('card_file')
    dep_to_remove = data.get('dependency') # This will now be the ID string

    path = os.path.join(BASE_DIR, board_dir, resolved_list_dir, card_file)
    
    if os.path.exists(path):
        post = frontmatter.load(path)
        # In your file, deps looks like ['ac41b5', 'a65dae', ...]
        deps = post.metadata.get('depends_on', [])
        
        if dep_to_remove in deps:
            deps.remove(dep_to_remove)
            post.metadata['depends_on'] = deps
            BoardManager.save_md(path, post.metadata, post.content)
            return jsonify(status="ok")
        else:
            # Fallback: check if the list contains objects or if the ID is part of a string
            # but based on your logs, 'dep_to_remove' just needs to match the list item
            return jsonify(status="error", message=f"ID {dep_to_remove} not found"), 404
            
    return jsonify(status="error"), 404
# -------------------------------
# ---- END Card Dependencies ----
# -------------------------------

# ----------------------------
# ---- START List actions ----
# ----------------------------
@app.route('/api/list/rename', methods=['POST'])
def rename_list():
    data = request.json
    board_dir = data.get('board_dir')
    old_dir = data.get('old_dir')
    resolved_old_dir = resolve_list_dir(board_dir, old_dir)
    new_name = data.get('new_name')

    safe_new_name = re.sub(r"[<>:\"/\\|?*'`]", '', new_name).strip()
    if not safe_new_name: safe_new_name = "untitled"
    
    # 1. Prepare paths
    list_id = resolved_old_dir.rsplit('-', 1)[1] if '-' in resolved_old_dir else uuid.uuid4().hex[:4]
    new_dir_name = f"{safe_new_name.replace(' ', '-')}-{list_id}"


    
    old_path = os.path.join(BASE_DIR, board_dir, resolved_old_dir)
    new_path = os.path.join(BASE_DIR, board_dir, new_dir_name)

    print(f"RENAME ATTEMPT: {old_dir} -> {new_dir_name}", file=sys.stderr)
    sys.stderr.flush()

    if os.path.exists(old_path):
        # 2. Rename the directory
        os.rename(old_path, new_path)
        # 3. Update the metadata file internally
        meta_path = os.path.join(new_path, ".list_metadata.md")
        if os.path.exists(meta_path):
            post = frontmatter.load(meta_path)
            post.metadata['title'] = safe_new_name # Update the display title
            
            with open(meta_path, 'w', encoding='utf-8') as f:
                frontmatter.dump(post, f)
            
            print(f"META UPDATED: title set to {safe_new_name}", file=sys.stderr)
        else:
            print(f"META NOT FOUND: expected at {meta_path}", file=sys.stderr)
        
        sys.stderr.flush()
        return jsonify(status="ok", new_dir=new_dir_name)
    
    return jsonify(status="error", message="Path not found"), 404

@app.route('/api/list/update-meta', methods=['POST'])
def update_list_meta():
    data = request.json
    board_dir = data.get('board_dir')
    list_dir = data.get('list_dir')
    resolved_list_dir = resolve_list_dir(board_dir, list_dir)
    updates = data.get('updates')
    
    path = os.path.join(BASE_DIR, board_dir, resolved_list_dir, ".list_metadata.md")
    
    if os.path.exists(path):
        post = frontmatter.load(path)
        post.metadata.update(updates)
        with open(path, 'w', encoding='utf-8') as f:
            frontmatter.dump(post, f)
        return jsonify(status="ok")
    return jsonify(status="error"), 404

@app.route('/api/list/create', methods=['POST'])
def create_list():
    data = request.json
    board_dir = data.get('board_dir')
    name = data.get('name')
    
    if not name:
        return jsonify(status="error", message="Name is required"), 400

    # 1. Generate a safe directory name (slug) and append a unique ID
    # We use the same logic as rename_list to be consistent
    safe_name = name.replace(" ", "-")
    safe_name = "".join([c if c.isalnum() or c == "-" else "_" for c in safe_name]).strip("_")
    
    list_id = data.get('id') or uuid.uuid4().hex[:4]
    new_dir_name = f"{safe_name}-{list_id}"
    
    board_path = os.path.join(BASE_DIR, board_dir)
    new_list_path = os.path.join(board_path, new_dir_name)
    
    try:
        if not os.path.exists(new_list_path):
            # 2. Determine the order for the new list
            existing_dirs = [d for d in os.listdir(board_path) 
                             if os.path.isdir(os.path.join(board_path, d))]
            next_order = len(existing_dirs)

            # 3. Create the folder
            os.makedirs(new_list_path)
            
            # 4. Create .list_metadata.md with the correct order
            meta_path = os.path.join(new_list_path, ".list_metadata.md")
            meta_content = (
                "---\n"
                "collapsed: false\n"
                f"title: {name}\n"
                f"order: {next_order}\n"
                "---"
            )
            
            with open(meta_path, 'w', encoding='utf-8') as f:
                f.write(meta_content)
                
            return jsonify(status="ok", list_dir=new_dir_name, id=list_id)
        else:
            meta_path = os.path.join(new_list_path, ".list_metadata.md")
            if not os.path.exists(meta_path):
                existing_dirs = [d for d in os.listdir(board_path) 
                                 if os.path.isdir(os.path.join(board_path, d))]
                next_order = len(existing_dirs)
                meta_content = (
                    "---\n"
                    "collapsed: false\n"
                    f"title: {name}\n"
                    f"order: {next_order}\n"
                    "---"
                )
                with open(meta_path, 'w', encoding='utf-8') as f:
                    f.write(meta_content)
            return jsonify(status="ok", list_dir=new_dir_name, id=list_id)
            
    except Exception as e:
        print(f"Error creating list: {e}")
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/lists/reorder', methods=['POST'])
def reorder_lists():
    data = request.json
    board_dir = data.get('board_dir')
    new_order = data.get('new_order') # Expects list of {dir: "...", order: int}

    if not board_dir or not new_order:
        return jsonify(status="error", message="Missing data"), 400

    try:
        for item in new_order:
            list_dir = item['dir']
            order_val = item['order']
            
            # Construct path to metadata
            meta_path = os.path.join(BASE_DIR, board_dir, list_dir, ".list_metadata.md")
            
            if os.path.exists(meta_path):
                # We use your BoardManager to read and save
                meta = BoardManager.read_meta(meta_path)
                meta['order'] = order_val
                BoardManager.save_md(meta_path, meta)
                
        return jsonify(status="ok")
    except Exception as e:
        print(f"Error reordering lists: {e}")
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/lists/update-grid', methods=['POST'])
def update_lists_grid():
    """Batch-update 2D grid coordinates (col, row, col_span, row_span) in .list_metadata.md."""
    data = request.get_json(force=True) or {}
    board_dir, board_path = resolve_board_path(data.get('board_dir', ''))
    updates = data.get('lists', [])

    if not board_dir or not board_path or not isinstance(updates, list):
        return jsonify(status="error", message="Missing or invalid data"), 400

    if not os.path.isdir(board_path):
        return jsonify(status="error", message="Invalid board directory"), 400

    try:
        for item in updates:
            raw_dir = str(item.get('dir', '')).strip()
            if not raw_dir:
                continue
            resolved_dir = resolve_list_dir(board_dir, raw_dir)
            list_path = os.path.join(board_path, resolved_dir)
            if not is_safe_path(board_path, list_path):
                continue
            meta_path = os.path.join(list_path, ".list_metadata.md")
            if os.path.exists(meta_path):
                grid_data = item.get('grid', {})
                if not isinstance(grid_data, dict):
                    continue
                post = frontmatter.load(meta_path)
                post.metadata['grid'] = {
                    'col': max(1, int(grid_data.get('col', 1))),
                    'row': max(1, int(grid_data.get('row', 1))),
                    'col_span': max(1, int(grid_data.get('col_span', 2))),
                    'row_span': max(1, int(grid_data.get('row_span', 1)))
                }
                with open(meta_path, 'w', encoding='utf-8') as f:
                    frontmatter.dump(post, f)
        return jsonify(status="ok")
    except Exception as e:
        print(f"Error updating list grid: {e}")
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/list/bulk_action', methods=['POST'])
def list_bulk_action():
    data = request.json
    board_dir = data.get('board')
    list_dir = data.get('list')
    resolved_list_dir = resolve_list_dir(board_dir, list_dir) if list_dir else None
    card_file = data.get('card') 
    action = data.get('action') 

    # Base board and archive paths (safe because they don't depend on list_dir)
    board_base = os.path.join(BASE_DIR, board_dir)
    archive_path = os.path.join(board_base, ".archive")

    try:
        # --- NEW ACTION: RECOVER ARCHIVES ---
        # This handles moving files back from .archive/List/Card.md to /List/Card.md
        if action == "recover_archives":
            files_to_recover = data.get('files', [])
            recovered_cards = []
            list_restored = False
            for rel_path in files_to_recover:
                # Strip leading slash to ensure os.path.join works correctly
                clean_rel_path = rel_path.lstrip('/')
                src = os.path.join(archive_path, clean_rel_path)
                dest = os.path.join(board_base, clean_rel_path)

                if os.path.exists(src):
                    dest_dir = os.path.dirname(dest)
                    if not os.path.exists(dest_dir):
                        list_restored = True
                    # Ensure the List folder exists on the board before moving card into it
                    os.makedirs(dest_dir, exist_ok=True)
                    shutil.move(src, dest)
                    if os.path.basename(dest) == ".list_metadata.md":
                        list_restored = True
                    elif dest.endswith(".md") and not os.path.basename(dest).startswith("."):
                        try:
                            post = frontmatter.load(dest)
                            target_list_dir = os.path.basename(dest_dir)
                            recovered_cards.append(serialize_card_for_ui(post, os.path.basename(dest), target_list_dir))
                        except Exception as e:
                            print(f"Error serializing recovered card {dest}: {e}")
            return jsonify(status="ok", recovered_cards=recovered_cards, list_restored=list_restored)

        # --- VALIDATION FOR ALL OTHER ACTIONS ---
        # If it's not recovery, we MUST have a list_dir to proceed.
        if not resolved_list_dir:
            return jsonify(status="error", message="list_dir is required"), 400

        # Now it is safe to define 'path' for the specific list
        path = os.path.join(board_base, resolved_list_dir)

        # Check if list exists (unless we are archiving the whole list, where path is source)
        if not os.path.exists(path) and action != "archive_list":
            return jsonify(status="error", message="List not found"), 404

        # --- 1. DELETE ACTIONS ---
        if action == "delete_cards":
            for f in os.listdir(path):
                if f.endswith(".md") and not f.startswith(".list_metadata"):
                    file_path = os.path.join(path, f)
                    try:
                        post = frontmatter.load(file_path)
                        auto_delete_event(post, f)
                    except gcal_sync.CalendarAuthRequired:
                        return jsonify({
                            "status": "auth_required", 
                            "message": "Google Calendar authentication required.",
                            "url": "/api/google/oauth/start"
                        }), 401
                    except Exception as e:
                        print(f"Calendar sync failed for card {f}: {e}")
                    
                    os.remove(file_path)

        elif action == "delete_list":
            # Scan files for deadlines to clear Google events before dropping the folder tree
            for f in os.listdir(path):
                if f.endswith(".md") and not f.startswith(".list_metadata"):
                    file_path = os.path.join(path, f)
                    try:
                        post = frontmatter.load(file_path)
                        auto_delete_event(post, f)
                    except gcal_sync.CalendarAuthRequired:
                        return jsonify({
                            "status": "auth_required", 
                            "message": "Google Calendar authentication required.",
                            "url": "/api/google/oauth/start"
                        }), 401
                    except Exception as e:
                        print(f"Calendar sync failed for card {f}: {e}")
            
            shutil.rmtree(path)

        # --- 2. ARCHIVE ACTIONS ---
        elif action == "archive_cards":
            # Preservation of folder structure: .archive/ListName/
            target_dir = os.path.join(archive_path, resolved_list_dir)
            os.makedirs(target_dir, exist_ok=True)
            
            files_to_move = [card_file] if card_file else [f for f in os.listdir(path) if f.endswith(".md") and not f.startswith(".list_metadata")]

            for f in files_to_move:
                src = os.path.join(path, f)
                if os.path.exists(src):
                    try:
                        # Parse, remove calendar event, and strip deadline field for file integrity
                        post = frontmatter.load(src)
                        auto_delete_event(post, f)
                        post.metadata['deadline'] = ''
                        with open(src, 'w', encoding='utf-8') as file_obj:
                            frontmatter.dump(post, file_obj, sort_keys=False)
                    except gcal_sync.CalendarAuthRequired:
                        return jsonify({
                            "status": "auth_required", 
                            "message": "Google Calendar authentication required.",
                            "url": "/api/google/oauth/start"
                        }), 401
                    except Exception as e:
                        print(f"Calendar sync or metadata edit failed for card {f}: {e}")

                    dest = os.path.join(target_dir, f)
                    
                    if os.path.exists(dest):
                        name, ext = os.path.splitext(f)
                        dest = os.path.join(target_dir, f"{name}_{int(time.time())}{ext}")
                    
                    shutil.move(src, dest)

        elif action == "archive_list":
            # Scan and strip deadlines from all cards in the list before moving the directory container
            for f in os.listdir(path):
                if f.endswith(".md") and not f.startswith(".list_metadata"):
                    file_path = os.path.join(path, f)
                    try:
                        post = frontmatter.load(file_path)
                        auto_delete_event(post, f)
                        post.metadata['deadline'] = ''
                        with open(file_path, 'w', encoding='utf-8') as file_obj:
                            frontmatter.dump(post, file_obj, sort_keys=False)
                    except gcal_sync.CalendarAuthRequired:
                        return jsonify({
                            "status": "auth_required", 
                            "message": "Google Calendar authentication required.",
                            "url": "/api/google/oauth/start"
                        }), 401
                    except Exception as e:
                        print(f"Calendar sync or metadata edit failed for card {f}: {e}")

            os.makedirs(archive_path, exist_ok=True)
            dest = os.path.join(archive_path, resolved_list_dir)
            if os.path.exists(dest):
                dest += f"_{int(time.time())}"
            shutil.move(path, dest)

        return jsonify(status="ok")

    except Exception as e:
        import traceback
        traceback.print_exc() # Useful for your console debugging
        return jsonify(status="error", message=str(e)), 500

# --------------------------
# ---- END List actions ----
# --------------------------

# ---------------------------
# ---- START Tag manager ----
# ---------------------------
def getTagIDfromValue(tagName):
    if os.path.exists(TAGS_FILE):
        try:
            with open(TAGS_FILE, 'r') as f:
                data = json.load(f)
                for cat in data.get('categories', []):
                    for tag in cat.get('tags', []):
                        if tag.get('name') == tagName:
                            return tag.get('id')
        except Exception as e:
            print(f"Error searching for tag '{tagName}': {e}")
    return None

def _resolve_tag_board_root(board_dir):
    norm = str(board_dir or '').strip().replace('\\', '/').strip('/')
    if not norm:
        return None, None
    parts = [p for p in norm.split('/') if p and p != '.']
    root_name = os.path.basename(parts[0]) if parts else ''
    if not root_name:
        return None, None
    base_abs = os.path.abspath(BASE_DIR)
    board_path = os.path.abspath(os.path.join(BASE_DIR, root_name))
    if os.path.commonpath([base_abs]) != os.path.commonpath([base_abs, board_path]) or not os.path.isdir(board_path):
        return None, None
    # Allow sub-boards (e.g. <board>/.decision_log) to use their own custom_tags.json if present
    if len(parts) > 1:
        sub_path = os.path.abspath(os.path.join(board_path, os.path.basename(parts[1])))
        if os.path.commonpath([board_path]) == os.path.commonpath([board_path, sub_path]) and os.path.exists(os.path.join(sub_path, 'custom_tags.json')):
            return f"{root_name}/{os.path.basename(parts[1])}", sub_path
    return root_name, board_path


def _sync_board_tag_files(board_dir):
    root_name, board_path = _resolve_tag_board_root(board_dir)
    if not board_path:
        return None
    local_global = os.path.join(board_path, 'global_tags.json')
    local_custom = os.path.join(board_path, 'custom_tags.json')
    if os.path.exists(TAGS_FILE):
        try:
            shutil.copyfile(TAGS_FILE, local_global)
        except Exception as e:
            print(f"Error copying global_tags.json to {root_name}: {e}")
    if not os.path.exists(local_custom):
        try:
            with open(local_custom, 'w', encoding='utf-8') as f:
                json.dump({"categories": [], "global_cat_extra_tags": {}, "hidden_categories": [], "hidden_tags": [], "category_order": []}, f, indent=4)
        except Exception as e:
            print(f"Error creating custom_tags.json in {root_name}: {e}")
    return board_path


def _merge_board_tags(board_dir):
    board_path = _sync_board_tag_files(board_dir)
    if not board_path:
        return {"categories": []}
    local_global = os.path.join(board_path, 'global_tags.json')
    local_custom = os.path.join(board_path, 'custom_tags.json')

    g_data = {"categories": []}
    src_global = local_global if os.path.exists(local_global) else TAGS_FILE
    if os.path.exists(src_global):
        with open(src_global, 'r', encoding='utf-8') as f:
            g_data = json.load(f)

    c_data = {"categories": [], "global_cat_extra_tags": {}, "hidden_categories": [], "hidden_tags": [], "category_order": []}
    if os.path.exists(local_custom):
        with open(local_custom, 'r', encoding='utf-8') as f:
            loaded_c = json.load(f)
            if isinstance(loaded_c, dict):
                c_data.update(loaded_c)

    hidden_cats = set(c_data.get("hidden_categories") or [])
    hidden_tags = set(c_data.get("hidden_tags") or [])
    extra_tags_map = c_data.get("global_cat_extra_tags") or {}

    merged_cats = []
    seen_cat_ids = set()
    for cat in g_data.get("categories", []):
        cid = cat.get("id")
        seen_cat_ids.add(cid)
        m_tags = []
        seen_tag_ids = set()
        for t in cat.get("tags", []):
            tid = t.get("id")
            seen_tag_ids.add(tid)
            m_tags.append({
                **t,
                "custom": bool(t.get("custom", False)),
                "hidden": tid in hidden_tags,
            })
        for t in extra_tags_map.get(cid, []):
            tid = t.get("id")
            if tid not in seen_tag_ids:
                m_tags.append({
                    **t,
                    "custom": True,
                    "hidden": tid in hidden_tags,
                })
        merged_cats.append({
            **cat,
            "custom": bool(cat.get("custom", False)),
            "hidden": cid in hidden_cats,
            "tags": m_tags,
        })

    for cat in c_data.get("categories", []):
        cid = cat.get("id")
        if cid in seen_cat_ids:
            continue
        m_tags = [{**t, "custom": True, "hidden": t.get("id") in hidden_tags} for t in cat.get("tags", [])]
        merged_cats.append({
            **cat,
            "custom": True,
            "hidden": cid in hidden_cats,
            "tags": m_tags,
        })

    cat_order = c_data.get("category_order") or []
    if cat_order:
        order_idx = {cid: i for i, cid in enumerate(cat_order)}
        merged_cats.sort(key=lambda c: order_idx.get(c.get("id"), len(order_idx) + 1000))

    return {"categories": merged_cats}


def _save_board_custom_tags(board_dir, merged_data):
    board_path = _sync_board_tag_files(board_dir)
    if not board_path:
        return False
    local_global = os.path.join(board_path, 'global_tags.json')
    local_custom = os.path.join(board_path, 'custom_tags.json')

    g_data = {"categories": []}
    if os.path.exists(local_global):
        with open(local_global, 'r', encoding='utf-8') as f:
            g_data = json.load(f)

    global_cat_ids = {c.get("id") for c in g_data.get("categories", [])}
    global_tag_ids_by_cat = {
        c.get("id"): {t.get("id") for t in c.get("tags", [])}
        for c in g_data.get("categories", [])
    }

    cats = merged_data.get("categories", [])
    hidden_cats = [c.get("id") for c in cats if c.get("hidden")]
    hidden_tags = [t.get("id") for c in cats for t in c.get("tags", []) if t.get("hidden")]
    cat_order = [c.get("id") for c in cats]

    custom_cats = []
    extra_tags_map = {}
    for c in cats:
        cid = c.get("id")
        if cid in global_cat_ids:
            g_tids = global_tag_ids_by_cat.get(cid, set())
            extras = [
                {"id": t.get("id"), "name": t.get("name"), "color": t.get("color"), "custom": True}
                for t in c.get("tags", []) if t.get("id") not in g_tids
            ]
            if extras:
                extra_tags_map[cid] = extras
        else:
            custom_cats.append({
                "id": cid,
                "name": c.get("name"),
                "custom": True,
                "tags": [
                    {"id": t.get("id"), "name": t.get("name"), "color": t.get("color"), "custom": True}
                    for t in c.get("tags", [])
                ]
            })

    payload = {
        "categories": custom_cats,
        "global_cat_extra_tags": extra_tags_map,
        "hidden_categories": hidden_cats,
        "hidden_tags": hidden_tags,
        "category_order": cat_order,
    }
    with open(local_custom, 'w', encoding='utf-8') as f:
        json.dump(payload, f, indent=4)
    return True


@app.route('/api/tags/get')
def get_global_tags():
    board_dir = request.args.get('board_dir', '').strip()
    if board_dir:
        return jsonify(_merge_board_tags(board_dir))
    if os.path.exists(TAGS_FILE):
        with open(TAGS_FILE, 'r', encoding='utf-8') as f:
            return jsonify(json.load(f))
    return jsonify({"categories": []})


@app.route('/api/tags/save', methods=['POST'])
def save_global_tags():
    data = request.json or {}
    board_dir = (request.args.get('board_dir') or data.get('board_dir') or '').strip()
    if board_dir:
        if not _save_board_custom_tags(board_dir, data):
            return jsonify(status="error", message="Invalid board"), 400
        return jsonify(status="ok")
    clean_data = {"categories": data.get("categories", [])}
    with open(TAGS_FILE, 'w', encoding='utf-8') as f:
        json.dump(clean_data, f, indent=4)
    return jsonify(status="ok")


@app.route('/api/tags/save_order', methods=['POST'])
def save_tag_order():
    data = request.json # This should be the full dict from JS
    if not data or 'categories' not in data:
        return jsonify(status="error", message="Invalid data structure"), 400
    board_dir = (request.args.get('board_dir') or data.get('board_dir') or '').strip()
    try:
        if board_dir:
            if not _save_board_custom_tags(board_dir, data):
                return jsonify(status="error", message="Invalid board"), 400
            return jsonify(status="ok")
        clean_data = {"categories": data.get("categories", [])}
        with open(TAGS_FILE, 'w', encoding='utf-8') as f:
            json.dump(clean_data, f, indent=4)
        return jsonify(status="ok")
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500
# -------------------------
# ---- END Tag manager ----
# -------------------------

# ------------------------------
# ---- START Color palettes ----
# ------------------------------
@app.route('/api/palettes/list')
def list_palettes():
    if not os.path.exists(PALETTES_DIR):
        return jsonify([])
    files = sorted([f for f in os.listdir(PALETTES_DIR) if f.endswith('.scss')])
    return jsonify(files)

@app.route('/api/palettes/parse/<filename>')
def parse_palette(filename):
    clean_name = os.path.basename(str(filename).strip())
    path = os.path.join(PALETTES_DIR, clean_name)
    if not is_safe_path(PALETTES_DIR, path) or not os.path.exists(path):
        return jsonify(error="File not found"), 404
    
    with open(path, 'r', encoding='utf-8') as f:
        content = f.read()

    # Extract Hex Colors
    hex_section = re.search(r'/\* CSS HEX \*/(.*?)/\*', content, re.DOTALL)
    colors = re.findall(r'#([a-fA-F0-9]{6,8})', hex_section.group(1)) if hex_section else []
    colors = [f"#{c}" for c in colors]

    # Extract Gradients
    gradient_section = re.search(r'/\* SCSS Gradient \*/(.*)', content, re.DOTALL)
    gradients = []
    if gradient_section:
        matches = re.findall(r'\$(.*?):\s*(.*?);', gradient_section.group(1))
        for name, value in matches:
            gradients.append({"name": name.replace('gradient-', '').replace('-', ' ').title(), "value": value})

    # Optional Studio Meta (preserves exact stops, mode, angle for custom palettes)
    studio_meta = None
    meta_match = re.search(r'/\*\s*Studio Meta:\s*(\{.*?\})\s*\*/', content, re.DOTALL)
    if meta_match:
        try:
            studio_meta = json.loads(meta_match.group(1))
        except Exception:
            studio_meta = None

    return jsonify(colors=colors, gradients=gradients, studio_meta=studio_meta)

@app.route('/api/palettes/save', methods=['POST'])
def save_palette_template():
    data = request.get_json(force=True) or {}
    raw_name = str(data.get('filename', '')).strip()
    if not raw_name:
        return jsonify(status="error", message="Template name is required"), 400

    base_name = os.path.basename(raw_name)
    if base_name.lower().endswith('.scss'):
        base_name = base_name[:-5]
    safe_base = re.sub(r'[<>:"/\\|?*`]', '', base_name).strip()
    if not safe_base:
        return jsonify(status="error", message="Invalid template name"), 400
    filename = f"{safe_base}.scss"

    os.makedirs(PALETTES_DIR, exist_ok=True)
    target_path = os.path.join(PALETTES_DIR, filename)
    if not is_safe_path(PALETTES_DIR, target_path):
        return jsonify(status="error", message="Invalid path"), 400

    stops = data.get('stops', [])
    colors = data.get('colors', [])
    if not colors and isinstance(stops, list):
        colors = [s.get('color') for s in stops if isinstance(s, dict) and s.get('color')]
    if not colors or not isinstance(colors, list):
        return jsonify(status="error", message="At least one color is required"), 400

    mode = str(data.get('mode', 'linear'))
    if mode not in ('solid', 'linear', 'radial', 'mesh'):
        mode = 'linear'
    try:
        angle = int(data.get('angle', 90)) % 360
    except (ValueError, TypeError):
        angle = 90
    try:
        mesh_blur = max(25, min(95, int(data.get('mesh_blur', 60))))
    except (ValueError, TypeError):
        mesh_blur = 60

    # Normalize stops
    clean_stops = []
    if isinstance(stops, list) and len(stops) > 0:
        for i, s in enumerate(stops):
            if isinstance(s, dict) and s.get('color'):
                pos = s.get('pos', round(i * 100 / max(len(stops) - 1, 1)))
                entry = {"color": str(s['color']), "pos": max(0, min(100, int(pos)))}
                if 'x' in s and 'y' in s:
                    entry['x'] = max(0, min(100, int(s['x'])))
                    entry['y'] = max(0, min(100, int(s['y'])))
                clean_stops.append(entry)
    else:
        for i, c in enumerate(colors):
            pos = round(i * 100 / max(len(colors) - 1, 1)) if len(colors) > 1 else 0
            clean_stops.append({"color": str(c), "pos": pos})

    hex_lines = [f"--color-{i+1}: {c};" for i, c in enumerate(colors)]
    stops_str = ", ".join(f"{s['color']} {s['pos']}%" for s in clean_stops)
    mesh_layers = [
        f"radial-gradient(at {s.get('x', (i * 37) % 90 + 5)}% {s.get('y', (i * 53) % 85 + 8)}%, {s['color']} 0%, transparent {mesh_blur}%)"
        for i, s in enumerate(clean_stops)
    ]
    mesh_layers.append(f"linear-gradient(0deg, {colors[0]}, {colors[0]})")
    mesh_str = ", ".join(mesh_layers)
    studio_meta_json = json.dumps({"mode": mode, "angle": angle, "mesh_blur": mesh_blur, "stops": clean_stops})

    scss_content = (
        f"/* OpenBoard Palette Studio - {safe_base} */\n"
        f"/* Studio Meta: {studio_meta_json} */\n\n"
        f"/* CSS HEX */\n"
        + "\n".join(hex_lines) + "\n\n"
        f"/* SCSS HEX */\n"
        + "\n".join(f"$color-{i+1}: {c};" for i, c in enumerate(colors)) + "\n\n"
        f"/* SCSS Gradient */\n"
        f"$gradient-top: linear-gradient(0deg, {stops_str});\n"
        f"$gradient-right: linear-gradient(90deg, {stops_str});\n"
        f"$gradient-bottom: linear-gradient(180deg, {stops_str});\n"
        f"$gradient-left: linear-gradient(270deg, {stops_str});\n"
        f"$gradient-custom: linear-gradient({angle}deg, {stops_str});\n"
        f"$gradient-radial: radial-gradient(circle, {stops_str});\n"
        f"$gradient-mesh: {mesh_str};\n"
    )

    try:
        with open(target_path, 'w', encoding='utf-8') as f:
            f.write(scss_content)
        return jsonify(status="ok", filename=filename)
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/palettes/delete', methods=['POST'])
def delete_palette_template():
    data = request.get_json(force=True) or {}
    filename = os.path.basename(str(data.get('filename', '')).strip())
    if not filename or not filename.endswith('.scss'):
        return jsonify(status="error", message="Invalid template filename"), 400

    target_path = os.path.join(PALETTES_DIR, filename)
    if not is_safe_path(PALETTES_DIR, target_path) or not os.path.exists(target_path):
        return jsonify(status="error", message="Template not found"), 404

    try:
        os.remove(target_path)
        return jsonify(status="ok")
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/board/palette/<board_dir>', methods=['GET'])
def get_board_palette(board_dir):
    try:
        clean_dir = os.path.basename(board_dir.strip())
        board_path = os.path.join(BASE_DIR, clean_dir)
        if not is_safe_path(BASE_DIR, board_path) or not os.path.isdir(board_path):
            return jsonify(status="error", message="Invalid board directory"), 400

        meta_path = os.path.join(board_path, '.board_metadata.md')
        if not os.path.exists(meta_path):
            meta_path = os.path.join(board_path, '.metadata.md')
        meta = BoardManager.read_meta(meta_path)
        return jsonify(status="ok", palette=meta.get('palette', {}))
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/board/save_palette', methods=['POST'])
def save_board_palette():
    data = request.json
    board_dir = data.get('board_dir')
    colors = data.get('colors', [])
    
    if not board_dir or not colors:
        return jsonify(status="error", message="Missing board or colors"), 400

    board_path = os.path.join(BASE_DIR, board_dir)
    meta_path = os.path.join(board_path, '.board_metadata.md')
    
    # 1. Update Board metadata (using frontmatter instead of json)
    if os.path.exists(meta_path):
        post = frontmatter.load(meta_path)
    else:
        post = frontmatter.Post("")

    # Update the metadata dictionary
    post.metadata['palette'] = {
        'colors': colors,
        'gradient': data.get('gradient'),
        'palette_name': data.get('palette_name')
    }
    
    # Save back as proper Markdown Frontmatter
    with open(meta_path, 'w', encoding='utf-8') as f:
        frontmatter.dump(post, f)

    # 2. Update individual List metadata files
    try:
        excluded = ['.archive', 'assets']
        lists = [d for d in os.listdir(board_path) 
                 if os.path.isdir(os.path.join(board_path, d)) and not d.startswith('.') and d not in excluded]
        
        list_details = []
        for l_dir in lists:
            l_meta_path = os.path.join(board_path, l_dir, '.list_metadata.md')
            if os.path.exists(l_meta_path):
                l_post = frontmatter.load(l_meta_path)
                list_details.append({
                    'dir': l_dir,
                    'order': l_post.get('order', 0),
                    'path': l_meta_path,
                    'post': l_post
                })
        
        list_details.sort(key=lambda x: x['order'])

        for i, l_obj in enumerate(list_details):
            palette_color = colors[i % len(colors)]
            l_obj['post']['color'] = palette_color
            
            with open(l_obj['path'], 'w', encoding='utf-8') as f:
                frontmatter.dump(l_obj['post'], f)

        return jsonify(status="ok")
    except Exception as e:
        print(f"Error updating list colors: {e}")
        return jsonify(status="error", message=str(e)), 500
# ----------------------------
# ---- END Color palettes ----
# ----------------------------

# ----------------------------------------
# ---- START Board Settings (.board_metadata.md) ----
# ----------------------------------------
@app.route('/api/board/settings', methods=['POST'])
def save_board_settings_api():
    try:
        data = request.get_json(force=True) or {}
        board_dir, board_path = resolve_board_path(data.get('board_dir', ''))
        if not board_dir or not board_path:
            return jsonify(status="error", message="Missing board_dir"), 400

        if not os.path.isdir(board_path):
            return jsonify(status="error", message="Invalid board directory"), 400

        settings = data.get('settings', {})
        if not isinstance(settings, dict):
            return jsonify(status="error", message="Invalid settings data"), 400

        meta_path = os.path.join(board_path, '.board_metadata.md')
        if not os.path.exists(meta_path):
            meta_path = os.path.join(board_path, '.metadata.md')

        if os.path.exists(meta_path):
            post = frontmatter.load(meta_path)
        else:
            post = frontmatter.Post("")

        if 'settings' not in post.metadata or not isinstance(post.metadata['settings'], dict):
            post.metadata['settings'] = {}

        known_keys = [
            'card_height_limit',
            'epic_color',
            'epic_auto_enabled',
            'epic_threshold',
            'auto_stack_dependencies',
            'hide_card_ids',
            'canvas_gap',
            'canvas_padding_y',
            'canvas_2d_enabled',
            'canvas_grid_cols',
            'canvas_grid_rows',
            'hide_dependency_lines',
            'dep_assigned_color',
            'dep_target_color'
        ]
        for k in known_keys:
            if k in settings:
                post.metadata['settings'][k] = settings[k]

        with open(meta_path, 'w', encoding='utf-8') as f:
            frontmatter.dump(post, f)

        return jsonify(status="ok", settings=post.metadata['settings'])
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/board/settings/<path:board_dir>', methods=['GET'])
def get_board_settings_api(board_dir):
    try:
        clean_dir, board_path = resolve_board_path(board_dir)
        if not clean_dir or not board_path or not os.path.isdir(board_path):
            return jsonify(status="error", message="Invalid board directory"), 400

        meta_path = os.path.join(board_path, '.board_metadata.md')
        if not os.path.exists(meta_path):
            meta_path = os.path.join(board_path, '.metadata.md')

        meta = BoardManager.read_meta(meta_path)
        return jsonify(status="ok", settings=meta.get('settings', {}))
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500
# ----------------------------------------
# ---- END Board Settings ----------------
# ----------------------------------------

# ----------------------------------------
# ---- START Board Background Image ------
# ----------------------------------------
ALLOWED_BOARD_BG_EXTENSIONS = {'.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'}

@app.route('/api/board/background_image', methods=['POST'])
def save_board_background_image():
    try:
        board_dir = request.form.get('board_dir') or ''
        action = request.form.get('action', 'upload')
        clean_dir = os.path.basename(board_dir.strip())
        board_path = os.path.join(BASE_DIR, clean_dir)
        
        if not is_safe_path(BASE_DIR, board_path) or not os.path.isdir(board_path):
            return jsonify(status="error", message="Invalid board directory"), 400

        meta_path = os.path.join(board_path, '.board_metadata.md')
        post = frontmatter.load(meta_path) if os.path.exists(meta_path) else frontmatter.Post("")

        if action == 'remove':
            post.metadata.pop('background_image', None)
            with open(meta_path, 'w', encoding='utf-8') as f:
                frontmatter.dump(post, f)
            resp = jsonify(status="ok", message="Background image removed", background_image=None)
            resp.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
            return resp

        if 'file' not in request.files:
            return jsonify(status="error", message="No image file provided"), 400

        file = request.files['file']
        if not file or file.filename == '':
            return jsonify(status="error", message="Empty filename"), 400

        ext = os.path.splitext(file.filename.lower())[1]
        if ext not in ALLOWED_BOARD_BG_EXTENSIONS:
            return jsonify(status="error", message=f"Invalid file type {ext}. Allowed: {', '.join(ALLOWED_BOARD_BG_EXTENSIONS)}"), 400

        assets_path = os.path.join(board_path, "assets")
        os.makedirs(assets_path, exist_ok=True)

        safe_filename = f"cover_{uuid.uuid4().hex[:8]}{ext}"
        file_path = os.path.join(assets_path, safe_filename)
        file.save(file_path)

        post.metadata['background_image'] = safe_filename
        with open(meta_path, 'w', encoding='utf-8') as f:
            frontmatter.dump(post, f)

        resp = jsonify(
            status="ok",
            message="Background image updated",
            background_image=safe_filename,
            url=f"/api/assets/{clean_dir}/{safe_filename}"
        )
        resp.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        return resp
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/board/background_image/<board_dir>', methods=['GET'])
def get_board_background_image(board_dir):
    try:
        clean_dir = os.path.basename(board_dir.strip())
        board_path = os.path.join(BASE_DIR, clean_dir)
        if not is_safe_path(BASE_DIR, board_path) or not os.path.isdir(board_path):
            return jsonify(status="error", message="Invalid board"), 400

        meta_path = os.path.join(board_path, '.board_metadata.md')
        current_bg = None
        if os.path.exists(meta_path):
            post = frontmatter.load(meta_path)
            current_bg = post.metadata.get('background_image')

        assets_path = os.path.join(board_path, "assets")
        existing_assets = []
        if os.path.isdir(assets_path):
            for f in os.listdir(assets_path):
                ext = os.path.splitext(f.lower())[1]
                if ext in ALLOWED_BOARD_BG_EXTENSIONS:
                    existing_assets.append({
                        "filename": f,
                        "url": f"/api/assets/{clean_dir}/{f}",
                        "is_current": (f == current_bg)
                    })

        resp = jsonify(
            status="ok",
            board_dir=clean_dir,
            current_background=current_bg,
            current_url=f"/api/assets/{clean_dir}/{current_bg}" if current_bg else None,
            assets=existing_assets
        )
        resp.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        return resp
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/board/set_existing_background_image', methods=['POST'])
def set_existing_board_background_image():
    try:
        data = request.get_json(force=True) or {}
        board_dir = os.path.basename(str(data.get('board_dir', '')).strip())
        filename = os.path.basename(str(data.get('filename', '')).strip())
        
        board_path = os.path.join(BASE_DIR, board_dir)
        if not is_safe_path(BASE_DIR, board_path) or not os.path.isdir(board_path):
            return jsonify(status="error", message="Invalid board"), 400

        asset_file = os.path.join(board_path, "assets", filename)
        if not os.path.isfile(asset_file) or not is_safe_path(board_path, asset_file):
            return jsonify(status="error", message="Asset file not found"), 404

        meta_path = os.path.join(board_path, '.board_metadata.md')
        post = frontmatter.load(meta_path) if os.path.exists(meta_path) else frontmatter.Post("")
        post.metadata['background_image'] = filename
        with open(meta_path, 'w', encoding='utf-8') as f:
            frontmatter.dump(post, f)

        resp = jsonify(status="ok", message="Background image set", background_image=filename)
        resp.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        return resp
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500
# ----------------------------------------
# ---- END Board Background Image --------
# ----------------------------------------

# ---------------------------------------
# ---- START Value Stream management ----
# ---------------------------------------
from modules.roadmap.module import (
    get_roadmap_file_path,
    load_workstreams_data,
    save_workstreams_data,
    load_milestones_data,
    save_milestones_data
)

@app.route('/api/workstreams/load/<path:board_dir>', methods=['GET'])
def load_workstreams(board_dir):
    """Loads workstreams configuration for a specific board."""
    data, err = load_workstreams_data(board_dir)
    if err:
        return jsonify(status="error", message=err), 500
    return jsonify(data)

@app.route('/api/workstreams/save/<path:board_dir>', methods=['POST'])
def save_workstreams(board_dir):
    """Saves the complete array or updated order of workstreams for a specific board."""
    data = request.json or {}
    success, err = save_workstreams_data(board_dir, data)
    if not success:
        return jsonify(status="error", message=err), 500
    return jsonify(status="ok")
# -------------------------------------
# ---- END Value Stream management ----
# -------------------------------------

# ---------------------------------------------
# ---- START Project Milestones Management ----
# ---------------------------------------------
@app.route('/api/milestones/load/<path:board_dir>', methods=['GET'])
def load_milestones(board_dir):
    """Loads milestones configuration array for a specific board."""
    data, err = load_milestones_data(board_dir)
    if err:
        return jsonify(status="error", message=err), 500
    return jsonify(data)

@app.route('/api/milestones/save/<path:board_dir>', methods=['POST'])
def save_milestones(board_dir):
    """Saves the array of milestones configuration for a specific board."""
    data = request.json or {}
    success, err = save_milestones_data(board_dir, data)
    if not success:
        return jsonify(status="error", message=err), 500
    return jsonify(status="success", message="Milestones updated successfully")
# ---------------------------------------------
# ---- START Modular Plugin Engine Endpoints ----
# ---------------------------------------------
@app.route('/api/modules', methods=['GET'])
def api_get_modules():
    """Scans and enumerates installed modules."""
    try:
        modules = module_manager.scan_modules()
        resp = jsonify(modules)
        resp.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        return resp
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/modules/<module_id>/toggle', methods=['POST'])
def api_toggle_module(module_id):
    """Toggles a module active/inactive, with optional data purge."""
    try:
        data = request.get_json(silent=True) or {}
        is_active = bool(data.get('is_active', False))
        drop_data = bool(data.get('drop_data', False))
        success, message = module_manager.toggle_module(app, module_id, is_active, drop_data)
        resp = jsonify({
            'success': success,
            'message': message,
            'is_active': is_active
        })
        resp.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        return resp, (200 if success else 400)
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

@app.route('/modules/<module_id>/static/<path:filename>')
def serve_module_static(module_id, filename):
    """Serves static assets for modules."""
    if not re.match(r'^[a-zA-Z0-9_]+$', module_id):
        abort(404)
    target_dir = os.path.join(module_manager.MODULES_DIR, module_id, 'static')
    if not os.path.isdir(target_dir):
        abort(404)
    return send_from_directory(target_dir, filename)

# Initialize discovery and register active blueprints
try:
    module_manager.scan_modules()
    module_manager.register_active_blueprints(app)
except Exception as e:
    print(f"[ModuleManager] Error during boot registration: {e}")
# -------------------------------------------
# ---- END Modular Plugin Engine Endpoints ----
# -------------------------------------------

# ---------------------------------------------
# ---- START Backup & Restore Endpoints -------
# ---------------------------------------------
from core import backup_manager

@app.route('/api/backup/config', methods=['GET'])
def get_backup_config():
    try:
        cfg = backup_manager.load_config()
        all_boards = BoardManager.get_boards()
        resp = jsonify({
            "status": "ok",
            "config": cfg,
            "boards": all_boards
        })
        resp.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        return resp
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/backup/config', methods=['POST'])
def save_backup_config():
    try:
        data = request.get_json(force=True)
        if not data or not isinstance(data, dict):
            return jsonify(status="error", message="Invalid configuration payload"), 400

        existing = backup_manager.load_config()
        if "global" in data:
            g = data["global"]
            existing["global"]["enabled"] = bool(g.get("enabled", True))
            existing["global"]["interval_value"] = max(1, int(g.get("interval_value", 1)))
            existing["global"]["interval_unit"] = "hours" if g.get("interval_unit") == "hours" else "days"
            if "retention" in g:
                r = g["retention"]
                existing["global"]["retention"] = {
                    "daily": max(1, int(r.get("daily", 28))),
                    "monthly": max(0, int(r.get("monthly", 6))),
                    "yearly": max(0, int(r.get("yearly", 1)))
                }
        if "boards" in data and isinstance(data["boards"], dict):
            for b_name, b_val in data["boards"].items():
                if not isinstance(b_val, dict):
                    continue
                if b_name not in existing["boards"]:
                    existing["boards"][b_name] = {}
                existing["boards"][b_name]["enabled"] = bool(b_val.get("enabled", True))
                existing["boards"][b_name]["use_custom"] = bool(b_val.get("use_custom", False))
                existing["boards"][b_name]["interval_value"] = max(1, int(b_val.get("interval_value", 1)))
                existing["boards"][b_name]["interval_unit"] = "hours" if b_val.get("interval_unit") == "hours" else "days"

        backup_manager.save_config(existing)
        resp = jsonify(status="ok", config=existing)
        resp.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        return resp
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/backup/run', methods=['POST'])
def run_backup_now():
    try:
        data = request.get_json(force=True) or {}
        selected_boards = data.get("boards", [])
        if not selected_boards or not isinstance(selected_boards, list):
            return jsonify(status="error", message="No boards selected for backup"), 400

        results = []
        errors = []
        for b in selected_boards:
            clean_b = os.path.basename(str(b).strip())
            try:
                res = backup_manager.create_backup(clean_b)
                results.append(res)
            except Exception as b_err:
                errors.append({"board": clean_b, "error": str(b_err)})

        resp = jsonify({
            "status": "ok" if not errors else "partial",
            "results": results,
            "errors": errors
        })
        resp.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        return resp
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/backup/list', methods=['GET'])
def get_backup_list():
    try:
        backups = backup_manager.list_backups()
        resp = jsonify({
            "status": "ok",
            "backups": backups
        })
        resp.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        return resp
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

@app.route('/api/backup/restore', methods=['POST'])
def restore_board_backup():
    try:
        data = request.get_json(force=True) or {}
        board_dir = os.path.basename(str(data.get("board_dir", "")).strip())
        filename = os.path.basename(str(data.get("filename", "")).strip())
        mode = data.get("mode", "new")
        target_name = str(data.get("target_board_name", "")).strip()

        if not board_dir or not filename:
            return jsonify(status="error", message="Missing board_dir or backup filename"), 400

        if mode not in ("new", "replace"):
            return jsonify(status="error", message="Invalid restore mode"), 400

        res = backup_manager.restore_backup(
            backup_board_dir=board_dir,
            backup_filename=filename,
            mode=mode,
            target_board_name=target_name
        )
        resp = jsonify(status="ok", **res)
        resp.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        return resp
    except Exception as e:
        return jsonify(status="error", message=str(e)), 500

# Ignore Backup and Boards directories in Werkzeug Reloader to prevent server restarts during backups or card operations
try:
    import werkzeug._reloader
    werkzeug._reloader._ignore_common_dirs.add('Backup')
    werkzeug._reloader._ignore_common_dirs.add('backup')
    werkzeug._reloader._ignore_common_dirs.add('Boards')
    werkzeug._reloader._ignore_common_dirs.add('boards')
except Exception:
    pass

# Initialize Backup Scheduler
try:
    if os.environ.get("WERKZEUG_RUN_MAIN") == "true" or not app.debug:
        backup_manager.start_scheduler()
except Exception as e:
    print(f"[BackupManager] Scheduler startup error: {e}")
# ---------------------------------------------
# ---- END Backup & Restore Endpoints ---------
# ---------------------------------------------

if __name__ == '__main__':
    app.run(
        host='0.0.0.0',
        port=5030,
        debug=True,
        exclude_patterns=[
            "*/Boards/*", "*\\Boards\\*",
            "*/boards/*", "*\\boards\\*",
            "*/Backup/*", "*\\Backup\\*",
            "*/backup/*", "*\\backup\\*",
            "*/*.zip", "*\\*.zip", "*?.zip"
        ]
    )