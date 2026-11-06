# OpenBoard (OB) — Modular Extension Framework & Plugin Engine
**Document Reference:** SPEC-OB-MODULES-001 (Modular Plugin Architecture)  
**Target System:** OpenBoard (OB) Core Platform  
**Compliance Baseline:** ISO/IEC 27001:2022, OWASP ASVS v4.0, Offline-First PWA Architecture  
**Primary Engine:** Python / Flask Dynamic Blueprints + Event-Driven Discovery + 100% Flat-File Storage + Declarative UI Slots  
**Release Date:** October 2026  

---

## 1. Executive Summary & Design Philosophy

OpenBoard Manager (OB / OBM) incorporates an autonomous **Modular Plugin Architecture** designed to support extensions without altering core platform stability. Extensions can provide global platform utilities (e.g., cross-board analytics, automations, calendar integrations) or board-level capabilities (e.g., the **Roadmap & Timeline** engine).

### Core Architectural Principles
1. **Zero-Coupling & Encapsulation**: Each module is self-contained within `/modules/<module_id>/`, holding its own manifest (`module.json`), Python backend blueprint (`module.py`), Jinja templates, static assets, and architecture specification.
2. **100% Flat-File Architecture (Zero Database)**:
   - OpenBoard is strictly database-free. All configuration, system states, boards, cards, and module data are stored in human-readable JSON files and Markdown documents.
   - Module discovery catalog and activation states are maintained in a flat JSON file at `/modules/modules.json`.
3. **Board-Scoped Encapsulated Data (`/Boards/<board_dir>/.<module_id>/`)**:
   - When a module creates or manages board-specific data, it must write directly to a hidden dot-folder inside that board's directory: `/Boards/<board_dir>/.<module_id>/` (e.g. `/Boards/Project Alpha/.roadmap/workstreams.json`).
   - This keeps all board-related data self-contained, easily portable, and git-friendly without polluting root board lists.
4. **Native Filesystem Data Lifecycle & Purge**:
   - Because all module data is filesystem-confined, **no custom database drop scripts are required**.
   - When an administrator deactivates a module:
     - **Keep Data (Default)**: Sets `is_active = false` in `/modules/modules.json`. The hidden `.<module_id>/` folders remain untouched across all boards, allowing seamless restoration upon reactivation.
     - **Eliminate Data**: Prompts for explicit confirmation and instructs the backend to scan `/Boards/` and delete the `.<module_id>/` directory across all boards using standard filesystem removal (`shutil.rmtree`).
5. **Declarative UI Extension Slots (No Hardcoded HTML)**:
   - Host templates (`board.html`, `index.html`) contain **zero hardcoded module references**.
   - Instead, the host defines standardized **UI Slots** (e.g., `board_header_actions`, `board_menu`, `board_modals`, `board_scripts`).
   - Active modules declare their buttons, dialogs, and assets in `module.json`, and OpenBoard dynamically injects them into the designated slots during template rendering.
6. **Dynamic Discovery & Hot Registration**: The backend automatically scans `/modules/`, hashes manifests with SHA-256, registers active Flask Blueprints under `/modules/<module_id>`, and updates `/modules/modules.json` on the fly without requiring server restarts.
7. **PWA & Offline-First Compatibility**: Module static assets and routes cleanly declare cache policies to cooperate with OpenBoard's Service Worker (`sw.js`) and IndexedDB sync engine (`offlineSync.js`).

---

## 2. Architecture Overview & Component Interaction

```mermaid
graph TD
    subgraph ModuleFilesystem["1. Filesystem Layer: /modules/"]
        CatalogFile["/modules/modules.json (Registry & State)"]
        subgraph ModuleDir["/modules/<module_id>/"]
            ManifestFile["module.json (Manifest & UI Extensions)"]
            BlueprintFile["module.py (Flask Blueprint)"]
            ArchDoc["Architecture Design.md (Module Spec)"]
            TemplateEntry["templates/module.html (Console/Hub)"]
            ModalTemplates["templates/modals.html (Dialog Templates)"]
            StaticAssets["static/* (CSS, JS, SVG Icons)"]
        end
    end

    subgraph CoreBackend["2. OpenBoard Core Backend (app.py)"]
        DiscoveryEngine["Dynamic Discovery Engine<br/>• Scans /modules/<br/>• SHA-256 Manifest Hashing<br/>• Updates /modules/modules.json"]
        BlueprintLoader["Dynamic Blueprint Loader<br/>• Discovers module.py<br/>• Registers url_prefix='/modules/<id>'"]
        UISlotEngine["UI Slot Aggregator<br/>• Reads active modules<br/>• Builds slot context: module_ui<br/>  (buttons, modals, scripts)"]
        ModuleAPI["Module Management REST API<br/>• GET /api/modules<br/>• POST /api/modules/<id>/toggle<br/>  (Drop data = rmtree /Boards/*/.<id>)"]
    end

    subgraph Storage["3. Board Storage Tier (Flat Files)"]
        BoardDir["/Boards/<board_dir>/"]
        MarkdownCards["Card Files (*.md) & Lists"]
        ModuleDataDir[".<module_id>/<br/>• workstreams.json<br/>• milestones.json"]
        BoardDir --> MarkdownCards
        BoardDir --> ModuleDataDir
    end

    subgraph Presentation["4. Presentation Tier (Slot-Based)"]
        DashboardUI["Dashboard (index.html)<br/>• Extensions / Modules Modal<br/>• Active/Inactive Toggles<br/>• Injected Card Menu Links"]
        BoardUI["Board View (board.html)<br/>• Slot: board_header_actions (Buttons)<br/>• Slot: board_modals (Dialogs)<br/>• Slot: board_scripts (JS files)"]
        ModuleConsole["Module Views (/modules/<id>/...)<br/>• Fullscreen Module Console<br/>• Board-scoped Module View"]
    end

    DiscoveryEngine -->|"Scan & Hash"| ManifestFile
    DiscoveryEngine -->|"Read/Write"| CatalogFile
    BlueprintLoader -->|"Register Blueprint"| BlueprintFile
    UISlotEngine -->|"Query Active Modules"| CatalogFile
    UISlotEngine -->|"Inject Context"| BoardUI
    UISlotEngine -->|"Inject Context"| DashboardUI
    DashboardUI -->|"Toggle Module"| ModuleAPI
    ModuleAPI <--> CatalogFile
    ModuleAPI -->|"Purge: shutil.rmtree(.<id>)"| ModuleDataDir
    BoardUI -->|"Launch Modal/Route"| ModuleConsole
    BlueprintFile <--> ModuleDataDir
```

---

## 3. Module Filesystem & Directory Standards

Every module resides in a dedicated folder directly under `/modules/` adhering to this standardized structure:

```
modules/
├── modules.json                         # System module registry & activation states
└── <module_id>/
    ├── module.json                      # Required: Declarative manifest & UI extensions
    ├── module.py                        # Required: Flask Blueprint backend logic
    ├── Architecture Design.md           # Required: Module architecture, specifications & APIs
    ├── templates/                       # Required: Jinja2 templates for the module
    │   ├── module.html                  # Required: Primary console entrypoint or dashboard
    │   ├── modals.html                  # Optional: Injected HTML dialogs/modals
    │   └── *.html                       # Optional: Module sub-views (e.g. roadmap.html)
    ├── static/                          # Required: Static assets for frontend controllers
    │   ├── <module_id>.css              # Module-specific styling
    │   ├── <module_id>.js               # Module JavaScript controller
    │   └── <icon>.svg                   # Module icon
    └── utils/                           # Optional: Helper modules and business logic
```

### Board-Level Data Directory Standard

When a module writes board-specific data, it creates and manages a hidden folder inside the target board directory:

```
Boards/
└── <board_dir>/
    ├── .<module_id>/                    # Dedicated, isolated module storage
    │   ├── config.json                  # Module-specific board settings
    │   └── data.json                    # Domain data (e.g. milestones, workstreams)
    ├── <list_1>/                        # Standard Kanban list folders
    │   └── <card>.md
    └── assets/                          # Card attachments and media
```

---

## 4. Manifest Specification (`module.json`) & Declarative UI Extensions

The manifest defines the properties, display metadata, operational scope, and **declarative UI extension points** of the module.

### Complete Manifest Schema (Roadmap module example)
```json
{
  "id": "roadmap",
  "name": "Roadmap & Timeline",
  "description": "Interactive quarterly Gantt view, milestone tracking, and cross-list dependency visualization for OpenBoard Manager.",
  "icon": "icon-roadmap.svg",
  "button_text": "Open Roadmap Hub",
  "target_url": "/modules/roadmap/module.html",
  "version": "1.0.0",
  "author": "OpenBoard Team",
  "min_ob_version": "1.0.0",
  "scope": "board_and_global",
  "ui_extensions": {
    "scripts": [
      "/modules/roadmap/static/workstreamManager.js",
      "/modules/roadmap/static/milestoneManager.js"
    ],
    "styles": [
      "/modules/roadmap/static/roadmap.css"
    ],
    "modals": [
      "roadmap/modals.html"
    ],
    "card_properties": [
      "roadmap/templates/card_property.html"
    ],
    "buttons": [
      {
        "id": "btn_workstreams",
        "slot": "board_header_actions",
        "label": "Workstreams",
        "icon": "💼",
        "action_type": "modal",
        "target_modal_id": "workstreamMgmtDlg",
        "order": 10
      },
      {
        "id": "btn_milestones",
        "slot": "board_header_actions",
        "label": "Milestones",
        "icon": "🏁",
        "action_type": "modal",
        "target_modal_id": "milestoneMgmtDlg",
        "order": 20
      },
      {
        "id": "btn_roadmap_view",
        "slot": "board_header_actions",
        "label": "Roadmap View",
        "icon": "🗺️",
        "action_type": "link",
        "url_template": "/modules/roadmap/board/{board_dir}",
        "class": "header-roadmap-btn",
        "order": 30
      },
      {
        "id": "menu_roadmap_link",
        "slot": "board_menu",
        "label": "🗺️ Roadmap View",
        "icon": "🗺️",
        "action_type": "link",
        "url_template": "/modules/roadmap/board/{board_dir}",
        "order": 10
      }
    ]
  },
  "dependencies": []
}
```

### Manifest Fields Definition
| Field           | Type   | Required | Description                                                                     |
| :-------------- | :----- | :------: | :------------------------------------------------------------------------------ |
| `id`            | String |   Yes    | Unique alphanumeric module identifier matching directory name (e.g. `roadmap`). |
| `name`          | String |   Yes    | Human-readable title displayed in the Modules modal.                            |
| `description`   | String |   Yes    | Summary of module capabilities displayed in the card.                           |
| `icon`          | String |   Yes    | Icon filename located in `/modules/<id>/static/`.                               |
| `button_text`   | String |   Yes    | Label on the primary action button (e.g. `Open Roadmap Hub`).                   |
| `target_url`    | String |   Yes    | Global entrypoint URL (`/modules/<id>/module.html`).                            |
| `version`       | String |    No    | Semantic version of the module package.                                         |
| `scope`         | String |   Yes    | Operational scope: `global`, `board`, or `board_and_global`.                    |
| `ui_extensions` | Object |    No    | Declarative UI slots, buttons, dialogs, and static script dependencies.         |
| `dependencies`  | Array  |    No    | List of prerequisite module IDs that must be installed and active.              |

---

### How `module.json` Drives the Frontend

The `module.json` file is not just a passive backend metadata descriptor; it **actively constructs and controls the frontend interface** across both the dashboard and individual boards:

1. **Powers the Extensions Management Modal (`index.html`)**:
   - The core dashboard fetches `/api/modules` which parses all `module.json` manifests.
   - For every discovered module, the modal renders an interactive card showing:
     - **Icon**: Rendered from `static/<icon>`.
     - **Title & Description**: Extracted from `name` and `description`.
     - **Launch Button**: Labeled with `button_text`, linking directly to `target_url`.
     - **Toggle Control**: Binds to the backend activation API for this module `id`.

2. **Dynamically Injects Toolbar Buttons (`board.html`)**:
   - The `ui_extensions.buttons` array instructs the Jinja template where to place interactive controls:
     - Buttons with `slot: "board_header_actions"` appear in the board's top toolbar.
     - The `icon` and `label` populate the button content.
     - The `action_type` dictates click behavior: `"modal"` automatically triggers `.showModal()` on `target_modal_id`, while `"link"` generates a navigation `<a>` tag with the current `{board_dir}` interpolated into the route.

3. **Injects In-Page Dialog Modals (`board.html`)**:
   - Templates listed in `ui_extensions.modals` (e.g. `roadmap/modals.html`) are dynamically included at the bottom of the DOM before `</body>`.
   - This ensures the `<dialog>` elements (such as the Workstream Manager or Milestone Manager) exist in the page and can be invoked by the buttons without hardcoding them into the core board HTML.

4. **Loads Module Scripts and Styles Conditionally (`board.html`)**:
   - URLs in `ui_extensions.scripts` and `ui_extensions.styles` are loaded into the page **only when the module is active**.
   - If the module is deactivated, its JavaScript controllers (e.g. `workstreamManager.js`) and CSS are completely omitted from the network payload and DOM, keeping the host application lean and fast.

5. **Extends Board Dropdown Menus (`index.html` & `board.html`)**:
   - Buttons declared with `slot: "board_menu"` inject direct entrypoint links (such as `🗺️ Roadmap View`) into the board's triple-dot card menu on the dashboard and board navigation bar.

---

### Understanding the `dependencies` Field

The `"dependencies": []` field defines an array of prerequisite module identifiers (`id` strings) that must be installed and actively running for this module to operate correctly.

#### 1. Why Dependencies Exist
Some modules extend or rely on capabilities provided by other modules. For example:
- A future **Gantt Chart** module might depend on the **Roadmap** module:
  ```json
  "dependencies": ["roadmap"]
  ```
- A **Burndown Analytics** module might depend on a **Time Tracking** module:
  ```json
  "dependencies": ["time_tracker"]
  ```

#### 2. Lifecycle Enforcement Rules
- **Activation Block**: When attempting to activate Module A, the backend checks `/modules/modules.json` to verify all IDs in `dependencies` are present with `is_active: true`. If any prerequisite is missing or disabled:
  - The API rejects the activation with `HTTP 400 Bad Request`: `{"error": "Missing dependency: 'roadmap' must be activated first."}`.
  - The UI disables the activation switch and displays a tooltip explaining the requirement.
- **Cascading Deactivation Protection**: If an administrator attempts to deactivate a dependency module (e.g., deactivating `roadmap` while `gantt` is active), the UI alerts the user:
  - *"Warning: Deactivating 'Roadmap' will also disable dependent modules: Gantt Chart."*
- **Self-Contained Modules**: When a module requires no other plugins (like `roadmap` itself), setting `"dependencies": []` explicitly declares that it is fully standalone and can be toggled without prerequisites.

---

### UI Extensions Schema
| Sub-field | Type | Description |
| :--- | :--- | :--- |
| `scripts` | Array of strings | JS script URLs injected into `board.html` footer when active. |
| `styles` | Array of strings | CSS stylesheets injected into `<head>` when active. |
| `modals` | Array of strings | Jinja template paths included at the bottom of `board.html`. |
| `card_properties` | Array of strings | Jinja template paths included in the card editor modal (`#cardPropertiesArea`). |
| `buttons` | Array of objects | Interactive buttons and links injected into named UI slots. |

### Button Object Definition
| Property | Type | Description |
| :--- | :--- | :--- |
| `id` | String | Unique DOM element ID suffix. |
| `slot` | String | Target UI slot (`board_header_actions`, `board_menu`). |
| `label` | String | User-facing button text. |
| `icon` | String | Emoji or SVG icon markup. |
| `action_type` | String | `modal` (opens target dialog), `link` (navigates URL), or `javascript` (runs code). |
| `target_modal_id`| String | ID of the `<dialog>` to invoke via `.showModal()` (when `action_type: "modal"`). |
| `url_template` | String | Target URL with `{board_dir}` placeholder (when `action_type: "link"`). |
| `class` | String | Optional CSS classes applied to the button/link. |
| `order` | Integer | Ascending render order within the target slot. |

---

## 5. Dynamic Discovery & State Synchronization Engine

OpenBoard tracks discovered modules and their activation states in `/modules/modules.json`. To prevent Windows file-locking issues, discovery uses an on-demand event-driven model.

```mermaid
sequenceDiagram
    autonumber
    actor User as OpenBoard User
    participant Browser as Client Browser
    participant API as OpenBoard Core (/api/modules)
    participant FS as Filesystem (/modules)
    participant JSON as /modules/modules.json

    User->>Browser: Opens Modules Modal in Dashboard
    Browser->>API: GET /api/modules
    API->>API: Check In-Memory Throttle Cache (5-second TTL)
    alt Cache Expired or Initial Load
        API->>FS: Scan subdirectories in /modules/
        loop Each directory with module.json
            API->>FS: Read module.json & compute SHA-256 hash
            API->>JSON: Compare with existing entry in modules.json
            alt New Module
                API->>JSON: Add entry with is_active = false
            else Existing Module with Modified Hash
                API->>JSON: Update metadata, manifest_hash, and ui_extensions
            else Unchanged
                API->>API: No-op
            end
        end
        loop Each entry in modules.json NOT in Filesystem
            API->>JSON: Remove entry from modules.json
        end
        API->>JSON: Write updated modules.json
    end
    API-->>Browser: Return JSON list of discovered modules
    Browser->>Browser: Render module cards with Active/Inactive switches
```

---

## 6. Catalog Data Modeling (`/modules/modules.json`)

The module registry file `/modules/modules.json` holds the current state and cached manifests of all installed modules:

```json
{
  "last_scanned": "2026-10-09T10:00:00Z",
  "modules": {
    "roadmap": {
      "id": "roadmap",
      "name": "Roadmap & Timeline",
      "description": "Interactive quarterly Gantt view, milestone tracking, and cross-list dependency visualization.",
      "icon": "icon-roadmap.svg",
      "button_text": "Open Roadmap Hub",
      "target_url": "/modules/roadmap/module.html",
      "scope": "board_and_global",
      "is_active": true,
      "manifest_hash": "a1b2c3d4e5f6...",
      "ui_extensions": {
        "scripts": [
          "/modules/roadmap/static/workstreamManager.js",
          "/modules/roadmap/static/milestoneManager.js"
        ],
        "styles": [],
        "modals": [
          "roadmap/modals.html"
        ],
        "buttons": [
          {
            "id": "btn_workstreams",
            "slot": "board_header_actions",
            "label": "Workstreams",
            "icon": "💼",
            "action_type": "modal",
            "target_modal_id": "workstreamMgmtDlg",
            "order": 10
          },
          {
            "id": "btn_milestones",
            "slot": "board_header_actions",
            "label": "Milestones",
            "icon": "🏁",
            "action_type": "modal",
            "target_modal_id": "milestoneMgmtDlg",
            "order": 20
          },
          {
            "id": "btn_roadmap_view",
            "slot": "board_header_actions",
            "label": "Roadmap View",
            "icon": "🗺️",
            "action_type": "link",
            "url_template": "/modules/roadmap/board/{board_dir}",
            "class": "header-roadmap-btn",
            "order": 30
          },
          {
            "id": "menu_roadmap_link",
            "slot": "board_menu",
            "label": "🗺️ Roadmap View",
            "action_type": "link",
            "url_template": "/modules/roadmap/board/{board_dir}",
            "order": 10
          }
        ]
      },
      "version": "1.0.0",
      "created_at": "2026-10-09T09:00:00Z",
      "updated_at": "2026-10-09T10:00:00Z"
    }
  }
}
```

---

## 7. REST API Engine & Data Lifecycle

OpenBoard core exposes unified REST endpoints to query, activate, and deactivate modules.

### 1. Enumerate Modules
* **Endpoint**: `GET /api/modules`
* **Response**: Returns the array of module descriptors from `/modules/modules.json`.

### 2. Toggle Activation & Native Data Lifecycle
* **Endpoint**: `POST /api/modules/<module_id>/toggle`

#### Activation (`is_active: true`)
```json
{ "is_active": true }
```
* **Backend Behavior**:
  1. Dynamically imports and registers `<module_id>_bp` in Flask under `/modules/<module_id>`.
  2. Updates `is_active = true` in `/modules/modules.json`.
  3. Returns `{"status": "success", "is_active": true}`.

#### Deactivation — Keep Data (Default)
```json
{ "is_active": false, "drop_data": false }
```
* **Backend Behavior**:
  1. Updates `is_active = false` in `/modules/modules.json`.
  2. Unregisters or disables module routes.
  3. **Preserves all data**: The hidden folders `/Boards/<board_dir>/.<module_id>/` across all boards remain completely untouched.

#### Deactivation — Eliminate Data (Destructive Purge)
```json
{ "is_active": false, "drop_data": true }
```
* **Backend Behavior**:
  1. Prompts user with an explicit confirmation dialog in the UI.
  2. Updates `is_active = false` in `/modules/modules.json`.
  3. **Filesystem Purge**: The backend scans the `Boards/` directory and deletes the module's hidden data directory across all boards:
     ```python
     for board in os.listdir(BASE_DIR):
         board_module_dir = os.path.join(BASE_DIR, board, f".{module_id}")
         if os.path.isdir(board_module_dir):
             shutil.rmtree(board_module_dir)
     ```
  4. Returns `{"status": "purged", "is_active": false}`.

---

## 8. Declarative UI Slot Engine & Template Integration

To decouple modules from core templates, OpenBoard replaces hardcoded buttons with **Named UI Slots**.

### 1. Defined UI Slots
| Slot Name | Host File & Selector | Description |
| :--- | :--- | :--- |
| `board_header_actions` | `board.html` (`.header-actions`) | Primary toolbar buttons (e.g. Workstreams, Milestones, Roadmap link). |
| `board_menu` | `index.html` & `board.html` (`.card-menu`) | Dropdown menu actions on board cards. |
| `card_modal_properties`| `board.html` (`#cardPropertiesArea`) | Card modal property controls (e.g. Workstream dropdown, Story points, Time tracking). |
| `board_modals` | `board.html` (before `</body>`) | Injected dialog modals managed by modules. |
| `board_scripts` | `board.html` (footer) | Module JavaScript controllers loaded when active. |
| `board_styles` | `board.html` (`<head>`) | Module stylesheets loaded when active. |

### 2. Backend Context Aggregator (`app.py` / `module_manager.py`)
When serving any board route, OpenBoard compiles the `module_ui` context for all currently active modules:

```python
def get_active_module_ui():
    """Aggregates UI extensions from all currently active modules."""
    registry = load_modules_registry() # reads /modules/modules.json
    slots = {'board_header_actions': [], 'board_menu': []}
    scripts = []
    styles = []
    modals = []
    card_properties = []

    for mod_id, mod in registry.get('modules', {}).items():
        if not mod.get('is_active', False):
            continue
        ext = mod.get('ui_extensions', {})
        for btn in ext.get('buttons', []):
            slot_name = btn.get('slot')
            if slot_name in slots:
                slots[slot_name].append(btn)
        scripts.extend(ext.get('scripts', []))
        styles.extend(ext.get('styles', []))
        modals.extend(ext.get('modals', []))
        card_properties.extend(ext.get('card_properties', []))

    # Sort buttons by defined 'order'
    for slot_name in slots:
        slots[slot_name].sort(key=lambda b: b.get('order', 99))

    return {
        'slots': slots,
        'scripts': list(dict.fromkeys(scripts)),
        'styles': list(dict.fromkeys(styles)),
        'modals': list(dict.fromkeys(modals)),
        'card_properties': list(dict.fromkeys(card_properties))
    }
```

### 3. Template Implementation in `board.html`

In `templates/board.html`, all hardcoded module buttons, modals, scripts, and card properties are replaced with dynamic slot loops:

#### Slot A: Header Actions (`.header-actions`)
```html
<div class="header-actions">
    <!-- Core Board Buttons (Always Present) -->
    <button onclick="openTagManager()" class="list-btn header-btn" title="Manage Tags">
        🏷️ <span class="btn-text">Manage Tags</span>
    </button>
    <button onclick="document.getElementById('boardSettingsDlg').showModal()" class="list-btn header-btn" title="Board Settings">
        ⚙️
    </button>

    <!-- Dynamic Slot: Injected by Active Modules -->
    {% for btn in module_ui.slots.board_header_actions %}
        {% if btn.action_type == 'modal' %}
            <button class="list-btn header-btn" 
                    onclick="document.getElementById('{{ btn.target_modal_id }}').showModal()" 
                    title="{{ btn.label }}" style="font-weight: bold;">
                {{ btn.icon }} <span class="btn-text">{{ btn.label }}</span>
            </button>
        {% elif btn.action_type == 'link' %}
            <a href="{{ btn.url_template | replace('{board_dir}', board_dir) }}" 
               class="{{ btn.class or 'list-btn header-btn' }}" title="{{ btn.label }}">
                {{ btn.icon }} <span class="btn-text">{{ btn.label }}</span>
            </a>
        {% endif %}
    {% endfor %}
</div>
```

#### Slot B: Card Modal Properties (`card_modal_properties`)
Inside `#cardPropertiesArea` in `templates/board.html`:
```html
<div id="cardPropertiesArea" style="...">
    <!-- Row 1: Module-injected properties + Core Progress -->
    <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
        <!-- Dynamic Slot: Injected Card Properties (e.g. Workstream picker) -->
        {% if module_ui and module_ui.card_properties %}
            {% for prop_template in module_ui.card_properties %}
                {% include prop_template ignore missing %}
            {% endfor %}
        {% endif %}

        <!-- Core Properties -->
        <div id="progress-section" style="...">
            ...
        </div>
    </div>
    ...
</div>
```

#### Slot C: Injected Modals (`board_modals`)
```html
<!-- Dynamic Slot: Injected Module Modals -->
{% for modal_path in module_ui.modals %}
    {% include modal_path ignore missing %}
{% endfor %}
```

#### Slot D: Injected Scripts (`board_scripts`)
```html
<!-- Dynamic Slot: Injected Module Scripts -->
{% for script_url in module_ui.scripts %}
    <script src="{{ script_url }}"></script>
{% endfor %}
```

### 4. Template Implementation in Dashboard (`index.html`)

In `templates/index.html`, board card dropdown menus automatically render active module links:

```html
<div class="card-menu" id="menu-{{ b.dir_name }}">
    <!-- Dynamic Slot: Module Board Menu Actions -->
    {% for btn in module_ui.slots.board_menu %}
        <a href="{{ btn.url_template | replace('{board_dir}', b.dir_name) }}" 
           style="display: block; width: 100%; padding: 10px 15px; text-align: left; text-decoration: none; font-size: 0.9em; font-weight: 500; box-sizing: border-box;">
            {{ btn.icon or '' }} {{ btn.label }}
        </a>
    {% endfor %}

    <!-- Core Actions -->
    <button onclick="openPaletteModal('{{ b.dir_name }}')">🎨 Color Palette</button>
    <hr style="border: 0; border-top: 1px solid #eee; margin: 5px 0;">
    <button onclick="archiveBoard('{{ b.dir_name }}')" style="color: #d97706;">📦 Archive Board</button>
    <button onclick="deleteBoard('{{ b.dir_name }}')" style="color: #dc3545;">🗑️ Delete Board</button>
</div>
```

### 5. Card Modal Data Binding & Lifecycle Hooks

To eliminate hardcoded couplings like `populateCardWorkstreamPicker()` from `cardEdition.js`, injected card properties adhere to a standardized contract:

1. **Declarative Frontmatter Binding (`data-card-meta`)**:
   - Any form control inside an injected card property markup can specify `data-card-meta="<field_name>"` (e.g. `<select data-card-meta="workstream_id">`).
   - When a card modal opens, `cardEdition.js` iterates all `[data-card-meta]` elements and auto-hydrates them from the card's frontmatter.
   - When saving, `cardEdition.js` automatically serializes each `[data-card-meta]` value into the outgoing metadata payload.
2. **Lifecycle CustomEvents**:
   - `openboard:card-modal-opened`: Dispatched on `window` with `detail: { cardId, meta }`. Enables module controllers to populate dynamic option lists (e.g., fetching available workstreams for the board).
   - `openboard:card-modal-saving`: Dispatched on `window` with `detail: { cardId, meta }`. Allows modules to perform custom pre-save validation or transform values before Markdown persistence.
```

---

## 9. Canonical Case Study: Converting Roadmap into a Module

OpenBoard currently has Roadmap logic spread across:
- `templates/roadmap.html`
- `static/js/roadmap.js`, `workstreamManager.js`, `milestoneManager.js`
- `app.py`: `/roadmap/<dir_name>`, `/api/card/update_roadmap/...`, `/api/workstreams/...`, `/api/milestones/...`
- Board files: `workstreams.json`, `milestones.json` directly in `/Boards/<board_dir>/`
- Hardcoded buttons and modals inside `templates/board.html`

### Modular Target Architecture: `/modules/roadmap/`

```
modules/
├── modules.json                         # Tracks roadmap is_active state & ui_extensions
└── roadmap/
    ├── module.json                      # Manifest with declarative UI extension slots
    ├── module.py                        # Flask Blueprint
    ├── Architecture Design.md           # Roadmap technical documentation
    ├── templates/
    │   ├── module.html                  # Global Roadmap Hub (All boards overview)
    │   ├── modals.html                  # Workstream & Milestone dialog modals
    │   ├── card_property.html           # Injected card modal Workstream dropdown
    │   └── roadmap.html                 # Board-specific Roadmap View
    └── static/
        ├── roadmap.css
        ├── roadmap.js
        ├── workstreamManager.js
        ├── milestoneManager.js
        └── icon-roadmap.svg
```

### Board-Level Data Storage: `/Boards/<board_dir>/.roadmap/`

When Roadmap operates on a board, its data lives exclusively in `/Boards/<board_dir>/.roadmap/`:
```
Boards/
└── Project Alpha/
    ├── .roadmap/                        # Encapsulated module storage
    │   ├── workstreams.json             # Workstream categories & colors
    │   └── milestones.json              # Key deadlines & milestone checkpoints
    ├── To Do/
    ├── In Progress/
    └── Done/
```

### 1. Injected Dialogs (`modules/roadmap/templates/modals.html`)
The dialogs for managing workstreams and milestones are moved out of `board.html` into `modals.html`:
```html
<!-- Workstream Management Modal -->
<dialog id="workstreamMgmtDlg" style="width: 550px; border-radius: 8px; border: 1px solid var(--border); padding: 20px; box-shadow: 0 10px 25px rgba(0,0,0,0.2);">
    <h3 style="margin-top:0">Project Workstreams Manager</h3>
    <!-- Workstream creation and ordering UI -->
    <div id="workstreams-list-container"></div>
    <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 15px;">
        <button onclick="document.getElementById('workstreamMgmtDlg').close()">Cancel</button>
        <button onclick="saveWorkstreamOrderAndClose()">Save Order & Close</button>
    </div>
</dialog>

<!-- Milestone Management Modal -->
<dialog id="milestoneMgmtDlg" style="width: 550px; border-radius: 8px; border: 1px solid var(--border); padding: 20px; box-shadow: 0 10px 25px rgba(0,0,0,0.2);">
    <h3 style="margin-top:0">Project Milestones Manager</h3>
    <!-- Milestone creation and timeline checkpoints UI -->
    <div id="milestones-list-container"></div>
    <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 15px;">
        <button onclick="document.getElementById('milestoneMgmtDlg').close()">Cancel</button>
        <button onclick="saveMilestoneAndClose()">Save</button>
    </div>
</dialog>
```

### 2. Injected Card Modal Property (`modules/roadmap/templates/card_property.html`)
The Workstream dropdown is moved out of the core card modal into `card_property.html`, injected dynamically into `card_modal_properties`:
```html
<!-- Injected into board.html #cardPropertiesArea Row 1 -->
<div id="workstream-section" style="display: flex; align-items: center; gap: 6px; flex: 1; min-width: 140px;">
    <strong style="font-size: 0.82em; color: var(--text); white-space: nowrap;">Workstream:</strong>
    <select id="card-workstream-picker" data-card-meta="workstream_id" style="padding: 3px 6px; border: 1px solid var(--border); border-radius: 4px; font-size: 0.82em; flex: 1; min-width: 90px; max-width: 220px; background: white; cursor: pointer;">
        <option value="0">None</option>
    </select>
</div>
```

### 3. Flask Blueprint (`modules/roadmap/module.py`)
```python
import os, json
from flask import Blueprint, render_template, request, jsonify, abort

roadmap_bp = Blueprint(
    'roadmap',
    __name__,
    template_folder='templates',
    static_folder='static',
    url_prefix='/modules/roadmap'
)

BASE_DIR = os.path.abspath("Boards")

def get_roadmap_data_dir(board_dir):
    """Ensures and returns the encapsulated .roadmap directory for a board."""
    path = os.path.join(BASE_DIR, board_dir, ".roadmap")
    os.makedirs(path, exist_ok=True)
    return path

@roadmap_bp.route('/module.html')
def global_roadmap_hub():
    """Global hub listing all boards with roadmap capabilities."""
    boards = [d for d in os.listdir(BASE_DIR) if os.path.isdir(os.path.join(BASE_DIR, d)) and not d.startswith('.')]
    return render_template('module.html', boards=boards)

@roadmap_bp.route('/board/<board_dir>')
def board_roadmap(board_dir):
    """Board-specific roadmap view."""
    board_path = os.path.join(BASE_DIR, board_dir)
    if not os.path.exists(board_path):
        abort(404)
    return render_template('roadmap.html', board_dir=board_dir)

@roadmap_bp.route('/api/workstreams/<board_dir>', methods=['GET', 'POST'])
def handle_workstreams(board_dir):
    roadmap_dir = get_roadmap_data_dir(board_dir)
    file_path = os.path.join(roadmap_dir, 'workstreams.json')
    
    if request.method == 'POST':
        data = request.get_json()
        with open(file_path, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2)
        return jsonify({'status': 'success'})
        
    if os.path.exists(file_path):
        with open(file_path, 'r', encoding='utf-8') as f:
            return jsonify(json.load(f))
    return jsonify([])

@roadmap_bp.route('/api/milestones/<board_dir>', methods=['GET', 'POST'])
def handle_milestones(board_dir):
    roadmap_dir = get_roadmap_data_dir(board_dir)
    file_path = os.path.join(roadmap_dir, 'milestones.json')
    
    if request.method == 'POST':
        data = request.get_json()
        with open(file_path, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2)
        return jsonify({'status': 'success'})
        
    if os.path.exists(file_path):
        with open(file_path, 'r', encoding='utf-8') as f:
            return jsonify(json.load(f))
    return jsonify([])
```

### 3. What Happens on Activation & Deactivation
- **When Active**:
  - `app.py` passes `roadmap`'s 3 buttons (`Workstreams`, `Milestones`, `Roadmap View`) into `.header-actions`.
  - It renders `modals.html` at the bottom of the page.
  - It includes `workstreamManager.js` and `milestoneManager.js` in the scripts.
- **When Inactive**:
  - `board.html` renders without the 3 buttons.
  - No dialogs or scripts from the roadmap module are loaded.
- **When Inactive (Eliminate Data)**:
  - The backend runs `shutil.rmtree(os.path.join(BASE_DIR, board, ".roadmap"))` across all boards, cleanly removing all workstream and milestone data.

---

## 10. Security Architecture & Module Sandboxing (OWASP Defenses)

OpenBoard enforces a multi-tier security baseline for all modular extensions to guard against Code Injection, Path Traversal, and Cross-Site Scripting:

### 1. Module Identifier Validation & Path Confinement
* **Regex Allowlisting**: Every module ID must match `^[a-zA-Z0-9_]+$`. Any identifier containing dots, path separators (`/`, `\`), or null bytes is rejected, preventing path traversal across scanning, Blueprint registration, and static asset delivery (`/modules/<id>/static/...`).
* **Confinement Verification**: Filesystem operations inside modules and manager utilities are verified via `is_safe_path(base_dir, target_path)` to ensure access never escapes intended root boundaries.

### 2. Declarative Manifest Sanitization (`module.json`)
Before caching manifests or aggregating UI slots, the backend sanitizes all declared extensions:
* **Template Inclusions**: Paths listed under `ui_extensions.modals` and `ui_extensions.card_properties` must be strictly module-local without `..` traversal tokens.
* **Script & Style URLs**: Asset URLs must be root-relative local paths (`/modules/<id>/static/...` or `/static/...`) or verified secure origins. Dangerous URI schemes (`javascript:`, `data:`, `vbscript:`) are rejected.
* **Button Action Validation**:
  * `action_type: "modal"` requires a valid alphanumeric element ID for `target_modal_id`.
  * `action_type: "link"` strictly requires root-relative paths (`/`), preventing URI protocol injections.
  * `action_type: "javascript"` / `onclick` restricts execution to vetted handler functions rather than arbitrary multiline eval.

### 3. Flat-File Isolation & Safe Purge (`drop_data=True`)
* **Strict Dot-Folder Storage**: Modules are prohibited from writing board data directly to the board root. All board-scoped data must reside within `/Boards/<board_dir>/.<module_id>/`.
* **Bounded Purge**: When an administrator deactivates a module with "Eliminate Data", the backend verifies that the target path resolves strictly to `os.path.join(board_dir, f".{module_id}")` with `is_safe_path()`. Core board directories, lists, cards, and assets can never be touched by a purge.
* **Zero Database / Zero SQL**: Extensions strictly operate on flat-file JSON and Markdown, eliminating SQL injection risks by design.

### 4. Client-Side Lifecycle Isolation & Defensive Binding
* **Defensive Card Modal Execution**: The core card editor (`cardEdition.js`) interacts with module controls defensively using existence guards (`typeof ... === 'function'`) and null checks.
* **Declarative Frontmatter Binding**: Card metadata fields use `data-card-meta="<field>"` and standard lifecycle events (`openboard:card-modal-opened`, `openboard:card-modal-saving`). If a module is deactivated, the host application continues running cleanly without broken DOM references, unhandled exceptions, or leaked handlers.

---

## 11. Developer Guide: Creating a New OpenBoard Module

Follow these steps to create a new module in OpenBoard:

### Step 1: Scaffold Module Directory
```bash
mkdir -p "modules/my_module/templates"
mkdir -p "modules/my_module/static"
```

### Step 2: Create `module.json`
Define the manifest with `id`, `name`, `icon`, `target_url`, and the `ui_extensions` dictionary declaring any buttons, modals, scripts, or styles. Adhere to the security constraints in Section 10.

### Step 3: Implement Flask Blueprint (`module.py`)
Create `<module_id>_bp = Blueprint(...)` exporting routes under `/modules/<module_id>`. Use `os.path.join(BASE_DIR, board_dir, f".{module_id}")` for any board-specific data storage.

### Step 4: Create UI Templates & Static Assets
Add `templates/module.html`, optional `templates/modals.html`, and any module JavaScript/CSS in `static/`.

### Step 5: Test Dynamic Registration & Purge
1. Start or refresh OpenBoard.
2. Open the **Modules Modal** (`🧩 Modules`) on the dashboard.
3. Verify your module is discovered and toggle it to **Active**.
4. Navigate to a board and confirm that declared buttons, modals, and scripts are injected into the board view.
5. Test deactivation with both "Keep Data" and "Eliminate Data" flows.

