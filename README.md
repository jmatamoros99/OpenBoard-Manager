# OpenBoard

OpenBoard is a lightweight, privacy-focused, visual project management and task tracking application inspired by Kanban and Trello. Built with a **100% Flat-File architecture (Zero Database)**, OpenBoard stores all boards, lists, and cards as human-readable Markdown files with YAML frontmatter, making your project data fully transparent, portable, and Git-friendly.

---

## Table of Contents
- [1. High-Level Features](#1-high-level-features)
- [2. System Architecture](#2-system-architecture)
  - [Design Philosophy](#design-philosophy)
  - [Technology Stack](#technology-stack)
  - [Filesystem Storage Structure](#filesystem-storage-structure)
  - [Modular Plugin Engine](#modular-plugin-engine)
  - [Offline-First & PWA Capabilities](#offline-first--pwa-capabilities)
- [3. Getting Started & Deployment](#3-getting-started--deployment)
  - [Prerequisites](#prerequisites)
  - [Running Locally](#running-locally)
  - [Running with Docker](#running-with-docker)
  - [Deploying with Docker Compose](#deploying-with-docker-compose)
  - [Google Calendar Sync Setup (Optional)](#google-calendar-sync-setup-optional)
- [4. Basic Training & User Guide](#4-basic-training--user-guide)
  - [Board Management](#board-management)
  - [List (Column) Management](#list-column-management)
  - [Card Management](#card-management)
  - [Tag Management (Global & Per-Board)](#tag-management-global--per-board)
  - [Modules & Extensions](#modules--extensions)
- [5. Backup & Maintenance](#5-backup--maintenance)

---

## 1. High-Level Features

- **Kanban Board Workspaces**: Create, manage, and customize multiple visual boards with drag-and-drop lists and cards.
- **100% Flat-File & Human-Readable**: Zero database dependencies (no SQLite, PostgreSQL, or MongoDB). Every card is a `.md` file with standard YAML frontmatter that can be read, edited, and backed up with standard text tools or Git.
- **Rich Card Capabilities**:
  - Rich-text Markdown editing powered by Quill and `html2text`.
  - Color-coded **Global & Per-Board Tags**: Built-in global categories/tags (`Boards/global_tags.json`) managed from the dashboard, plus per-board `custom_tags.json` overrides, custom tags, and Hide/Show toggles.
  - Interactive checklists with progress tracking.
  - Due dates, deadlines, and time tracking.
  - Card dependencies and blocking relationships.
  - File attachments, inline images, and external reference links.
- **Templates Engine**:
  - **Board Templates**: Out-of-the-box setups for Kanban, Scrum, Waterfall, and custom user templates.
  - **Card Templates**: Pre-configured cards for Meetings, Sprint Reviews, Risk Assessments, Vendor Assessments, and Lessons Learned.
- **Modular Plugin Suite (`/modules/`)**:
  - **Roadmap & Sprint Planning** (`roadmap`): Interactive quarterly Gantt view, value streams, milestones, collaborative Planning Poker (Story Points & T-Shirt decks), and 9 prioritization frameworks (RICE, ICE, WSJF, MoSCoW, Kano, Impact–Effort Matrix, Value vs. Complexity, Weighted Scoring Model, Buy a Feature).
  - **Lean Canvas** (`lean_canvas`): Project-scoped 2D Lean Canvas stored inside `.lean_canvas`.
  - **Business Model Canvas** (`business_model_canvas`): Project-scoped 2D Business Model Canvas stored inside `.business_model_canvas`.
  - **SWOT Analysis** (`swot_analysis`): Project-scoped 2D SWOT Analysis stored inside `.swot_analysis`.
  - **Risk Management** (`risk_management`): Quantitative risk register, configurable model weights, 5×5 matrix, Monte Carlo simulation, and mitigation tracking.
  - **Retrospectives** (`retrospectives`): Multi-session Agile Retrospectives (*Start/Stop/Continue* & *Liked/Learned/Lacked/Longed For*) with voting, owner launch/lock, near-real-time sync, and parent-board action cards.
- **Offline-First PWA**: Service Worker caching and IndexedDB synchronization (`offlineSync.js`) enable offline viewing and edits with automatic background queue sync when connectivity returns.
- **Google Calendar Integration**: One-click bidirectional synchronization of card deadlines, meetings, and TO-DO items to your Google Calendar.
- **Visual Styles, Palettes & Backgrounds**: Support for custom color palettes and board background images configurable at the board and list levels.

---

## 2. System Architecture

### Design Philosophy
OpenBoard treats the filesystem as the single source of truth:
1. **Zero Database Lock-in**: All board states live inside the `/Boards` directory.
2. **Encapsulation**: Boards are independent folders. Moving or copying a board folder preserves all its lists, cards, and module data.
3. **Declarative UI Slots**: Templates avoid hardcoded plugin hooks; plugins declare their UI components (header buttons, modals, scripts) dynamically in `module.json`.

```mermaid
graph TD
    User([Browser / Mobile PWA]) <--> SW[Service Worker & IndexedDB Cache]
    SW <--> FlaskApp[OpenBoard Core Backend: app.py]
    
    subgraph CoreBackend[Flask Backend & Core Engines: /core/]
        FlaskApp <--> ModuleMgr[Module Manager: core/module_manager.py]
        FlaskApp <--> GCal[Google Calendar Sync: core/gcal_sync.py]
        FlaskApp <--> BackupMgr[Backup & GFS Pruning: core/backup_manager.py]
    end

    subgraph Plugins[Modular Plugins: /modules/]
        ModuleMgr --> RoadmapMod[Roadmap & Sprint Planning]
        ModuleMgr --> StrategyMods[Lean / BMC / SWOT Canvases]
        ModuleMgr --> AgileMods[Risk Management & Retrospectives]
    end

    subgraph Storage[100% Flat-File Storage Tier: /Boards/]
        FlaskApp <--> BoardMeta[Board Metadata: .board_metadata.md]
        FlaskApp <--> ListMeta[List Metadata: .list_metadata.md]
        FlaskApp <--> CardFiles[Cards: CardName-ID.md]
        FlaskApp <--> GlobalTags[Global Tags: global_tags.json]
        FlaskApp <--> BoardTags[Per-Board Tags: custom_tags.json]
        RoadmapMod <--> ModData[Board Module Data: .roadmap/, .risk_management/, etc.]
    end
```

### Technology Stack
- **Backend**: Python 3.11+, Flask, `python-frontmatter`, `markdown`, `PyYAML`, `html2text`, `google-api-python-client`.
- **Frontend**: Vanilla JavaScript (ES6+), Jinja2 HTML templates, SortableJS for drag-and-drop, Quill rich text editor, SVG icons.
- **Offline & Cache**: Progressive Web App (PWA) manifest, Service Worker (`sw.js`), IndexedDB (`offlineSync.js`).

### Filesystem Storage Structure
```text
OpenBoard/
├── app.py                      # Core Flask application and REST API
├── core/                       # Core backend subsystems
│   ├── module_manager.py       # Dynamic plugin scanner and blueprint loader
│   ├── gcal_sync.py            # Google Calendar sync worker
│   └── backup_manager.py       # Automated zip backups, GFS pruning, & safe restore
├── modules/                    # Modular plugins directory
│   ├── modules.json            # Plugin registry and activation states
│   ├── roadmap/                # Roadmap, Value Streams, Planning Poker & Prioritization
│   ├── lean_canvas/            # Project-scoped 2D Lean Canvas
│   ├── business_model_canvas/  # Project-scoped 2D Business Model Canvas
│   ├── swot_analysis/          # Project-scoped 2D SWOT Analysis
│   ├── risk_management/        # Quantitative Risk Register & Monte Carlo simulation
│   └── retrospectives/         # Multi-session Agile Retrospectives
├── Boards/                     # Persistent storage root
│   ├── global_tags.json        # Global built-in & custom tag definitions
│   ├── Templates/              # Board and card templates
│   └── My-Project-Board-1a2b/  # Specific board directory
│       ├── .board_metadata.md  # Board visual styles, title, and list ordering
│       ├── global_tags.json    # Synced snapshot of global tags for this board
│       ├── custom_tags.json    # Per-board tag overrides, hidden flags & custom tags
│       ├── .roadmap/           # Encapsulated board plugin data (also .lean_canvas/, etc.)
│       │   ├── workstreams.json
│       │   └── milestones.json
│       └── Backlog-3c4d/       # List directory
│           ├── .list_metadata.md # List color, ID, and card ordering
│           ├── Task-Alpha-5e6f.md # Individual card (YAML frontmatter + body)
│           └── Task-Beta-7g8h.md
```

### Modular Plugin Engine
Modules located under `/modules/<module_id>/` operate as self-contained extensions:
- `module.json`: Metadata, active status, and declarative UI slots (`board_header_actions`, `board_modals`, `board_scripts`).
- `module.py`: Python backend blueprint registered under `/modules/<module_id>`.
- `templates/` & `static/`: Module-specific views, modals, styles, and scripts.
- Board data isolation: Modules write exclusively to `/Boards/<board_dir>/.<module_id>/` (e.g. `.roadmap/`).

### Offline-First & PWA Capabilities
- **Service Worker (`static/sw.js`)**: Caches static assets (scripts, stylesheets, icons) for offline use.
- **IndexedDB (`offlineSync.js`)**: Stores board snapshots and queues offline operations (card updates, moves, deletions) to be replayed upon network reconnection.
- **Cache-Control Guardrails**: API endpoints serve `no-cache, no-store, must-revalidate` headers to avoid stale data collisions with IndexedDB.

---

## 3. Getting Started & Deployment

### Prerequisites
- **Python**: Version 3.11 or higher
- **Package Manager**: `pip` (or `uv` / `virtualenv`)
- **Docker** (Optional, for containerized deployment): Docker Engine 20.10+ and Docker Compose v2+

---

### Running Locally

1. **Clone the repository**:
   ```bash
   git clone https://github.com/your-username/OpenBoard.git
   cd OpenBoard
   ```

2. **Create and activate a virtual environment**:
   ```bash
   # Linux / macOS
   python3 -m venv venv
   source venv/bin/activate

   # Windows (Command Prompt)
   python -m venv venv
   venv\Scripts\activate

   # Windows (PowerShell)
   python -m venv venv
   .\venv\Scripts\Activate.ps1
   ```

3. **Install dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

4. **Launch the application**:
   ```bash
   python app.py
   ```
   *(On Windows, you can also run `_BackupAndLaunchAppServer.cmd` to create a timestamped backup of the `Boards/` folder before launching.)*

5. **Access the application**:
   Open your browser and navigate to:
   ```text
   http://localhost:5030
   ```

---

### Running with Docker

You can build and run a self-contained container:

1. **Build the Docker image**:
   ```bash
   docker build -t openboard:latest .
   ```

2. **Run the container with volume persistence**:
   ```bash
   docker run -d \
     --name openboard \
     -p 5030:5030 \
     -v $(pwd)/Boards:/app/Boards \
     -v $(pwd)/google/credentials.json:/app/google/credentials.json \
     -v $(pwd)/google/token.json:/app/google/token.json \
     openboard:latest
   ```

If port 5030 is already in use in your system you can assign a free one.

---

### Deploying with Docker Compose

OpenBoard includes a ready-to-use `docker-compose.yaml` configuration.

1. **Verify your `docker-compose.yaml` volume mounts**:
   Ensure the host path matches your local environment or NAS storage mount (e.g., `/volume2/docker/Openboard` or relative path `./Boards`).

2. **Start the service**:
   ```bash
   docker compose up -d
   ```

3. **Check container logs**:
   ```bash
   docker compose logs -f web
   ```

4. **File Permissions**:
   If running on a Linux host or NAS (such as Synology), ensure your user owns the persistent `Boards` directory:
   ```bash
    sudo chown -R 1000:10 ./Boards
    chmod -R 775 ./Boards
   ```
	Replace 1000:10 by the appropriate UID:GID in your system. In a Linux based system you can usually obtain these values using:
   ```bash
      id
      id -u
      id -g
   ```
   
---
### Google Calendar Sync Setup (Optional)

To sync card due dates and meetings to Google Calendar:
1. Create a Google Cloud project and enable the **Google Calendar API**.
2. Configure the OAuth consent screen and create **OAuth 2.0 Client IDs** (Desktop application).
3. Download the JSON credential file and save it in the `google/` folder as `google/credentials.json`.
4. Run the application; on your first sync, authenticate via the generated browser URL to produce `google/token.json`.

---

## 4. Basic Training & User Guide

### Board Management

#### 1. Creating a New Board
- From the Dashboard (`http://localhost:5030`), click **"Create Board"** or **"+"**.
- Provide a board name.
- Select a template (e.g., **Kanban** [To Do, Doing, Done], **Scrum**, **Waterfall**, or **Blank**).
- OpenBoard creates a dedicated folder under `/Boards/<BoardName-ID>` with an initialized `.board_metadata.md`.

#### 2. Board Styling & Palettes
- Open a board and click the **Palette** icon in the header.
- Choose from pre-configured color schemes or set custom background tones to visually separate projects.

#### 3. Archiving and Deleting Boards
- **Archive**: Move inactive boards out of view without permanent deletion.
- **Delete**: Permanently removes the board directory and all contained lists, cards, and module files.

---

### List (Column) Management

Lists represent stages or categories within a board (e.g., *Backlog*, *In Progress*, *Review*, *Done*).

#### 1. Adding a List
- Scroll to the far right of the board and click **"+ Add another list"**.
- Enter the list title and press Enter.

#### 2. Reordering Lists
- Click and hold the header of any list.
- Drag horizontally to the desired position and release. The new list order is automatically saved to `.board_metadata.md`.

#### 3. Customizing & Deleting Lists
- Click the **three dots (...)** menu on a list header.
- **Change Color**: Assign custom accent colors to highlight specific stages (e.g., yellow for *Review*, green for *Done*).
- **Delete List**: Deletes the list and archives or removes all cards inside that list folder.

---

### Card Management

Cards represent individual tasks, issues, or agenda items.

#### 1. Creating a Card
- At the bottom of any list, click **"+ Add a card"**.
- Enter the title and press Enter, or choose **"Create from Template"** to select a structured template (e.g., *Meeting Notes*, *Sprint Review*).

#### 2. Moving Cards (Drag-and-Drop)
- Click and drag a card to reorder it within the same list.
- Drag across lists to transition its status (e.g., from *Doing* to *Done*).
- Changes update the respective `.md` files and `.list_metadata.md` files instantly.

#### 3. Editing Card Details
Click any card to open the Card Details Modal:
- **Title & Description**: Edit using the rich-text Markdown editor. Supports bold, lists, code blocks, and headers.
- **Global Tags / Labels**: Assign color-coded tags. Manage tag names and colors via the tag manager.
- **Checklists**: Add interactive to-do items. Progress bars calculate completion percentages automatically.
- **Dates & Deadlines**: Set start dates and due dates. Cards approaching deadlines display warning badges.
- **Dependencies & Blockers**: Link blocking cards by ID to visually flag tasks waiting on prerequisites.
- **Attachments**: Attach images, documents, or links directly into the card.

---

### Tag Management (Global & Per-Board)

OpenBoard separates **Global Tags** (shared across all boards) from **Board Tags** (scoped to a single project):
- **Global Tag Manager (`🏷️ Global Tags` on the Dashboard)**:
  - Manage categories and tags stored in `Boards/global_tags.json`.
  - Built-in categories and tags (`custom: false`) are protected from accidental editing or deletion.
  - Create new categories/tags or **Duplicate** an existing category to customize it (`custom: true`).
- **Board Tag Manager (`🏷️ Manage Tags` inside a Board)**:
  - Each board automatically syncs `Boards/<project>/global_tags.json` and stores board-specific customizations in `Boards/<project>/custom_tags.json`.
  - Add board-only custom categories/tags, reorder categories, or **Hide / Show** global categories and tags for that board without affecting other projects.
  - Hidden tags are excluded from the Tag Picker and board card pills, while any hidden tag already attached to a card remains visible and removable inside the Card Editor.

---

### Modules & Extensions

Click **🧩 Modules** on the Dashboard to enable or disable any plugin in `modules/modules.json`. Active modules appear in the board header and menu:
- **🗺️ Roadmap & Sprint Planning**: View tasks on a quarterly Gantt timeline grouped by **Value Streams** (workstreams) and **Milestones**, or launch **🃏 Effort Estimation** for collaborative **Planning Poker** and **9 prioritization frameworks** (RICE, ICE, WSJF, MoSCoW, Kano, Impact–Effort Matrix, Value vs. Complexity, Weighted Scoring Model, and Buy a Feature).
- **⚡ Lean Canvas**, **🏛️ Business Model Canvas**, & **🎯 SWOT Analysis**: Interactive 2D strategy canvases scoped to each project board.
- **🛡️ Risk Management**: Maintain a quantitative project risk register with configurable model weights, a 5×5 probability/impact matrix, Monte Carlo simulation, and mitigation tracking.
- **🔄 Retrospectives**: Run multi-session Agile Retrospectives (*Start/Stop/Continue* and *Liked/Learned/Lacked/Longed For*) with voting, owner launch/lock controls, near-real-time sync, and parent-board action card creation.

---

## 5. Backup & Maintenance

OpenBoard features an integrated, automated **Backup & Restore Subsystem** directly accessible from the dashboard navigation bar, alongside flat-file portability.

### Automated Backups & Scheduling

OpenBoard manages board backups using atomic `.zip` archives stored in `/Backup/<board_dir>/`:

- **Dashboard UI (💾 Backup)**:
  - **Board Selection**: Back up all boards simultaneously or select individual boards.
  - **Scheduled Automation**: Set automated backup frequencies in hours or days (e.g. every 12 hours, every 1 day). Apply globally or customize at the board level.
  - **Background Scheduler**: A background daemon checks schedules at server startup and runs hourly. If the server was offline when a backup was due, it triggers the missed backup immediately upon launch.
  - **Instant Backup**: Click **"Backup Now"** to generate immediate `.zip` snapshots for selected boards.
  - **Scoped Archives**: Backups capture the complete board directory (lists, cards, markdown notes, attachments, and `.<module_id>` extensions) while strictly isolating board data from `/Boards/global_tags.json`.

### Data Retention Policy (GFS Pruning)

To prevent unbounded disk usage while retaining historical versions, OpenBoard applies automated **Grandfather-Father-Son (GFS)** pruning after each backup:
- **Daily Backups**: Retains the most recent backup for each of the last **28 days** (configurable).
- **Monthly Backups**: Retains 1 monthly backup for each of the last **6 months** (configurable).
- **Yearly Backups**: Retains 1 yearly backup for each of the last **1 year** (configurable).
- Settings are persisted in `/Backup/.backup_config.json`.

---

### Safe Restoration & Rollbacks

Click **📥 Restore** in the dashboard header to browse and restore board archives:

1. **Snapshot Browser**: Select any board to review its available archives with timestamps and file sizes.
2. **Two Restore Modes**:
   - **Restore as a New Board (Recommended)**: Extracts the backup into a new, independent board folder with a fresh board ID and custom name. Your existing board remains untouched.
   - **Replace All Existing Data**: Replaces the active board's contents with the selected snapshot.
3. **Safety Snapshot**: When choosing *Replace*, OpenBoard automatically creates a `pre_restore_<timestamp>.zip` snapshot prior to overwriting files, ensuring accidental overwrites can always be undone.
4. **Security**: Zip extraction enforces strict Zip Slip path traversal checks to guarantee files extract solely inside destination boundaries.

---

### Alternative Maintenance Methods

- **Windows Batch Launcher**:
  [`_BackupAndLaunchAppServer.cmd`](file:///_BackupAndLaunchAppServer.cmd) uses portable relative paths (`%~dp0`) to mirror boards into `/Backup/%DATE_PREFIX%/` prior to launching the server.
- **Direct Filesystem / Git**:
  Because OpenBoard stores all data as human-readable Markdown and JSON, you can copy `/Boards` manually or track boards with Git. Configure [`.gitignore`](file:///.gitignore) to exclude caches while tracking your boards and `Boards/global_tags.json`.

---

## License

OpenBoard is open-source software provided under the [MIT License](LICENSE). Contributions, issues, and feature requests are welcome!

