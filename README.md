# OpenBoard Manager

> **Lightweight, privacy-focused, agile project management**  
> A privacy-first, browser-native project management and task tracking application inspired by Kanban and Trello. Built with a **100% Flat-File architecture (Zero Database)**, OpenBoard stores all boards, lists, and cards as human-readable Markdown files with YAML frontmatter, making your project data fully transparent, portable, and Git-friendly.

[![Python 3.10+](https://img.shields.io/badge/python-3.10+-blue.svg)](https://www.python.org/)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](LICENSE)
[![Docker](https://img.shields.io/badge/docker-compose%20ready-blue.svg)](docker-compose.yml)
[![Zero Telemetry](https://img.shields.io/badge/telemetry-zero%20cloud%20data-success.svg)](https://www.papayasfamily.com/compliance)

---

> Check the [project page](https://www.papayasfamily.com/OpenBoard) to know more about this application and the OpenSuite Tools project.  

---

![OpenBoard Manager OKanban Board](static/Boards01.png)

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
  - [Reverse Proxy Setup (HTTPS)](#reverse-proxy-setup-https)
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
- **Templates & Quick Actions**:
  - **Board Templates**: Out-of-the-box setups for Kanban, Scrum, Waterfall, and custom user templates.
  - **Card Templates & Quick Menu**: Pre-configured card templates plus a card hover `⋯` quick menu to **Duplicate** (preserving or stripping dependencies), **Archive**, **Delete**, or **Copy card link**.
- **Board Export**: Export any standard or 2D board to **PNG** (configurable PPI, 2D canvas or 1×N vertical layout), **PDF**, or **DOCX** (preserving rich formatting, hyperlinks, embedded images, pills, and dependencies).
- **Modular Plugin Suite (`/modules/`)**:
  - **Roadmap & Sprint Planning** (`roadmap`): Interactive quarterly Gantt view (**Roadmap Planning**) with workstream/row drag & arrow-key movement, milestones, **Sprint Planning** (`🃏`) with collaborative Planning Poker (Story Points & T-Shirt decks), 9 prioritization frameworks (RICE, ICE, WSJF, MoSCoW, Kano, Impact–Effort Matrix, Value vs. Complexity, Weighted Scoring Model, Buy a Feature), and PNG/PDF/DOCX exports.
  - **Lean Canvas** (`lean_canvas`): Project-scoped 2D Lean Canvas stored inside `.lean_canvas`.
  - **Business Model Canvas** (`business_model_canvas`): Project-scoped 2D Business Model Canvas stored inside `.business_model_canvas`.
  - **SWOT Analysis** (`swot_analysis`): Project-scoped 2D SWOT Analysis stored inside `.swot_analysis`.
  - **Risk Management** (`risk_management`): Quantitative risk register with a **Sample Risk Wizard** (Built-in Samples, Global & Project templates, plus *Convert into risk template*), configurable model weights, 5×5 matrix with completion %, Monte Carlo **Risk Report** (`P50 / P80 / P95`) with category filtering, immutable **Save / Load / Compare Snapshots** (Percentile Fan/Ribbon timeline & delta grid), and MD (+ PNG), PDF, DOCX, and PPTX exports.
  - **Retrospectives** (`retrospectives`): Multi-session Agile Retrospectives (*Start/Stop/Continue* & *Liked/Learned/Lacked/Longed For*) with voting, owner launch/lock, near-real-time sync, and parent-board action cards.
  - **Decision Log** (`decision_log`): Structured decision tracking (*Proposed*, *Approved*, *Rejected*, *Implemented*, *Superseded*) with rich-text decision templates, auto-tagging, mandatory review deadlines, and locked list structure.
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
        ModuleMgr --> AgileMods[Risk Management, Retrospectives & Decision Log]
    end

    subgraph Storage[100% Flat-File Storage Tier: /Boards/ & /google/]
        GCal <--> GAuth[Google OAuth: google/credentials.json & token.json]
        FlaskApp <--> BoardMeta[Board Metadata: .board_metadata.md]
        FlaskApp <--> ListMeta[List Metadata: .list_metadata.md]
        FlaskApp <--> CardFiles[Cards: CardName-ID.md]
        FlaskApp <--> GlobalTags[Global Tags: global_tags.json]
        FlaskApp <--> BoardTags[Per-Board Tags: custom_tags.json]
        RoadmapMod <--> ModData[Board Module Data: .roadmap/, .risk_management/, .decision_log/, etc.]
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
├── google/                     # Google Calendar OAuth credentials (gitignored)
│   ├── credentials.json        # OAuth 2.0 Client ID downloaded from Google Cloud
│   └── token.json              # Generated OAuth refresh/access token
├── modules/                    # Modular plugins directory
│   ├── modules.json            # Plugin registry and activation states
│   ├── roadmap/                # Roadmap Planning, Value Streams, Sprint Planning & Prioritization
│   ├── lean_canvas/            # Project-scoped 2D Lean Canvas
│   ├── business_model_canvas/  # Project-scoped 2D Business Model Canvas
│   ├── swot_analysis/          # Project-scoped 2D SWOT Analysis
│   ├── risk_management/        # Quantitative Risk Register, Matrix, Snapshots & Monte Carlo
│   ├── retrospectives/         # Multi-session Agile Retrospectives
│   └── decision_log/           # Structured Decision Log & review tracking
├── Boards/                     # Persistent storage root
│   ├── global_tags.json        # Global built-in & custom tag definitions
│   ├── .risk_management/       # Global shared risk templates across projects
│   │   └── template.json
│   ├── Templates/              # Board and card templates
│   └── My-Project-Board-1a2b/  # Specific board directory
│       ├── .board_metadata.md  # Board visual styles, title, and list ordering
│       ├── global_tags.json    # Synced snapshot of global tags for this board
│       ├── custom_tags.json    # Per-board tag overrides, hidden flags & custom tags
│       ├── .roadmap/           # Encapsulated board plugin data (also .lean_canvas/, .decision_log/, etc.)
│       │   ├── workstreams.json
│       │   └── milestones.json
│       ├── .risk_management/   # Risk Register data, config, templates & snapshots
│       │   ├── risk_config.json
│       │   ├── template.json   # Project-scoped custom risk templates
│       │   └── .snapshots/     # Immutable Risk Report JSON snapshots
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
   git clone https://github.com/jmatamoros99/OpenBoard-Manager.git
   cd OpenBoard-Manager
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
   docker build -t openboardmanager:latest .
   ```

2. **Run the container with volume persistence**:
   ```bash
   docker run -d \
     --name openboardmanager \
     -p 5030:5030 \
     -v $(pwd)/Boards:/app/Boards \
     -v $(pwd)/google/credentials.json:/app/google/credentials.json \
     -v $(pwd)/google/token.json:/app/google/token.json \
     openboardmanager:latest
   ```

If port 5030 is already in use in your system you can assign a free one.

---

### Deploying with Docker Compose

OpenBoard includes a ready-to-use `docker-compose.yaml` configuration.

1. **Verify your `docker-compose.yaml` volume mounts**:
   Ensure the host path matches your local environment or NAS storage mount (e.g., `/volume2/docker/openboardmanager` or relative path `./Boards`).

2. **Start the service**:
   ```bash
   docker compose up -d
   ```

3. **Check container logs**:
   ```bash
   docker compose logs -f web
   ```

4. **File Permissions (`UID` & `GID`)**:
   If running on a Linux host or NAS (such as Synology), ensure your host user owns the persistent `Boards` and `google` directories. In the example below (and in `PUID=1000` / `PGID=10` inside `docker-compose.yaml`), **`1000` is the User ID (`UID`) and `10` is the Group ID (`GID`) — both are specific to your system** and should be replaced with your own values:
   ```bash
   # 1. Obtain your system's UID and GID
   id        # Shows uid=<UID>(user) gid=<GID>(group) ...
   id -u     # Prints only your numeric UID
   id -g     # Prints only your numeric GID

   # 2. Apply ownership using your <UID>:<GID> (example: 1000:10)
   sudo chown -R <UID>:<GID> ./Boards ./google
   chmod -R 775 ./Boards ./google
   ```
   Update `PUID` and `PGID` in `docker-compose.yaml` to match the `id -u` and `id -g` values you obtained.
   
---
### Reverse Proxy Setup (HTTPS)

OpenBoard enables Werkzeug `ProxyFix` (`x_for=1, x_proto=1, x_host=1, x_prefix=1`) so it works behind HTTPS reverse proxies (essential for Google Calendar OAuth callbacks and PWA Service Worker support).

**Important Guidelines:**
- **Host at a root domain or subdomain** (e.g., `https://openboard.example.com/`), not a subpath (`/openboard/`), because frontend scripts and the PWA Service Worker (`/sw.js`) use root-relative paths.
- **Upload limit**: Match OpenBoard's `64 MB` limit (`MAX_CONTENT_LENGTH`) so `.zip` board restores and cards with pasted screenshots succeed.

#### Nginx
```nginx
server {
    listen 443 ssl http2;
    server_name openboard.example.com;

    # Match OpenBoard's 64MB payload limit
    client_max_body_size 64M;

    location / {
        proxy_pass http://127.0.0.1:5030;
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $http_host;
        proxy_read_timeout 120s;
    }
}
```

#### Caddy
Caddy automatically terminates HTTPS and sends `X-Forwarded-For`, `X-Forwarded-Proto`, and `X-Forwarded-Host`:
```caddyfile
openboard.example.com {
    reverse_proxy 127.0.0.1:5030
}
```

#### Traefik (Docker Labels)
Add labels to the `web` service in `docker-compose.yaml`:
```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.openboard.rule=Host(`openboard.example.com`)"
  - "traefik.http.routers.openboard.entrypoints=websecure"
  - "traefik.http.routers.openboard.tls.certresolver=myresolver"
  - "traefik.http.services.openboard.loadbalancer.server.port=5030"
```

#### Cloudflare (Proxy or Cloudflare Tunnel)
- **Cloudflare Tunnel (`cloudflared`)**: Point the public hostname (`openboard.example.com`) to `http://127.0.0.1:5030` (or `http://openboard:5030` on the same Docker network). Cloudflare automatically passes `X-Forwarded-Proto: https` and `Host`.
- **Cloudflare Orange-Cloud Proxy + Origin Proxy**: Use **SSL/TLS → Full (strict)** and ensure your origin proxy (Nginx/Caddy/Traefik) forwards `X-Forwarded-Proto: https` and `X-Forwarded-Host`.

---
### Google Calendar Sync Setup (Optional)
**REQUIREMENT:** A Google Cloud project and a Client ID are required to enable Google Calendar integration. For that, you need a personal Google email, or a corporate email with access to Google Workspace (if you use gMail at work, you are likely to have an active Google Workspace acount, but you may not be granted access to the Google Cloud Console).

**IMPORTANT:** This process has no cost from Google associated to you or your company.

To sync card deadlines and meetings to Google Calendar, you need two files inside the `google/` folder (`google/credentials.json` and `google/token.json`).

#### Part A: Generate `google/credentials.json`
1. Open the [Google Cloud Console](https://console.cloud.google.com/), login with your gmail acount and create or select a project.
2. Go to **APIs & Services → Library**, search for **Google Calendar API**, and click **Enable**.
3. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External** if you use a personal account, or choose **Internal** if your company uses Google Workspace and your company's directory is integrated with Google. Fill in the required app name (as _OpenBoard_ or any name you wish) and contact email.
   - While the app status is **Testing**, you need to configure which users can connect to this app. Add your Google account email under **Test users**. If you plan to share the application with more users/colleagues, add their email addresses as well up to a maximum of 100 emails. **IMPORTANT:** In **Testing** mode, Google's authentication screen will warn you that the application is not verified and includes a link to the developer's contact (the email you will provide during the setup), but you can safely ignore this warning and proceed with the authentication.
4. Go to **APIs & Services → Credentials → + Create Credentials → OAuth client ID**:
   - **Local (`localhost`)**: Choose **Desktop app**.
   - **Docker / NAS (non-localhost IP or domain)**: Choose **Web application** and add your OpenBoard callback URL under **Authorized redirect URIs** (e.g., `http://192.168.1.50:5030/api/google/oauth/callback` — shown inside OpenBoard's **📅 Google Calendar** dialog).
   - Click **Create**, then **Download JSON**.

#### Part B: Connect & Generate `google/token.json` (Works Locally & in Docker)
1. Open the OpenBoard Dashboard and click **📅 Google Calendar** in the top bar.
2. Upload or paste your downloaded `credentials.json` (OpenBoard saves it to `google/credentials.json`).
3. Click **🔗 Connect Google Calendar** to open Google's sign-in and consent screen in a browser popup.
4. After authorizing, OpenBoard's Flask callback (`/api/google/oauth/callback`) automatically exchanges the authorization code and writes `google/token.json` inside your mounted `google/` folder.

---

## 4. Basic Training & User Guide

### Board Management

#### 1. Creating a New Board
![Creating A New Board](static/BoardManager01.png)

- From the Dashboard (`http://localhost:5030`), provide a board name, select the template, and click **"Create New Board"**.
- Select a template (e.g., **Kanban** [To Do, Doing, Done], **Scrum**, **Waterfall**, or **Blank**).
- OpenBoard creates a dedicated folder under `/Boards/<BoardName-ID>` with an initialized `.board_metadata.md`.

#### 2. Board Styling & Palettes
![Board Actions Menu](static/BoardManager02.png)
- From the Dashboard (`http://localhost:5030`), identify your board card and click its action button.
- Click on the **Color Palette** option.
- Choose from pre-configured color schemes or set custom background tones and gradients to visually separate projects.

![Color Palettes](static/BoardManager03.png)

#### 3. Archiving and Deleting Boards
![Board Deletion And Cold Storage](static/BoardManager02.png)
- **Archive Board**: Move inactive boards out of view without permanent deletion.
- **Delete Board**: Permanently removes the board directory and all contained lists, cards, and module files.

---

### List (Column) Management
Lists represent stages or categories within a board (e.g., *Backlog*, *In Progress*, *Review*, *Done*).

#### 1. Adding a List
![Adding A List](static/Boards04.png)

- Scroll to the far right of the board and click **"+ Add List"**.
- Enter the list title and press Enter.

#### 2. Reordering Lists
- Click and hold the header of any list.
- Drag horizontally to the desired position and release. The new list order is automatically saved to `.board_metadata.md`.

#### 3. Customizing & Deleting Lists
![List Ations Menu](static/Boards07.png)

- Click the **three dots (...)** menu on a list header.
- **Change Color**: Assign custom accent colors to highlight specific stages (e.g., yellow for *Review*, green for *Done*).
- **Delete List**: Deletes the list and archives or removes all cards inside that list folder.

---

### Card Management
Cards represent individual tasks, issues, or agenda items.

#### 1. Creating a Card
![Card Editor](static/Cards01.png)

- At the bottom of any list, click **"+ New Card"**.
- Enter a title and click 💾 to save.

#### 2. Moving Cards (Drag-and-Drop)
- Click and drag a card to reorder it within the same list.
- Drag across lists to transition its status (e.g., from *Doing* to *Done*).
- Changes update the respective `.md` files and `.list_metadata.md` files instantly.

#### 3. Editing Card Details
![Card Editor](static/Cards01.png)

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
![Global Tag Manager](static/BoardManager08.png)
- **Global Tag Manager (`🏷️ Global Tags` on the Dashboard)**:
  - Manage categories and tags stored in `Boards/global_tags.json`.
  - Built-in categories and tags (`custom: false`) are protected from accidental editing or deletion.
  - Create new categories/tags or **Duplicate** an existing category to customize it (`custom: true`).
![Global Tag Manager](static/Boards02.png)
- **Board Tag Manager (`🏷️ Manage Tags` inside a Board)**:
  - Each board automatically syncs `Boards/<project>/global_tags.json` and stores board-specific customizations in `Boards/<project>/custom_tags.json`.
  - Add board-only custom categories/tags, reorder categories, or **Hide / Show** global categories and tags for that board without affecting other projects.
  - Hidden tags are excluded from the Tag Picker and board card pills, while any hidden tag already attached to a card remains visible and removable inside the Card Editor.

---

### Modules & Extensions
![Global Tag Manager](static/BoardManager07.png)
Click **🧩 Modules** on the Dashboard to enable or disable any plugin in `modules/modules.json`. Active modules appear in the board header and menu:
- **🗺️ Roadmap Planning & 🃏 Sprint Planning**: View tasks on a quarterly Gantt timeline grouped by **Value Streams** (workstreams) and **Milestones** with drag and arrow-key movement across rows/workstreams, or launch **Sprint Planning** (`🃏`) for collaborative **Planning Poker** and **9 prioritization frameworks** (RICE, ICE, WSJF, MoSCoW, Kano, Impact–Effort Matrix, Value vs. Complexity, Weighted Scoring Model, and Buy a Feature).
- **⚡ Lean Canvas**, **🏛️ Business Model Canvas**, & **🎯 SWOT Analysis**: Interactive 2D strategy canvases scoped to each project board.
- **🛡️ Risk Management**: Maintain a quantitative project risk register with the **Sample Risk Register Wizard** (Built-in Samples, Global & Project templates, plus *Convert into risk template*), configurable model weights, a 5×5 probability/impact matrix, Monte Carlo **Risk Report** (`P50 / P80 / P95`) with category filtering, immutable **Save / Load / Compare Snapshots**, and MD/PDF/DOCX/PPTX exports.
- **🔄 Retrospectives**: Run multi-session Agile Retrospectives (*Start/Stop/Continue* and *Liked/Learned/Lacked/Longed For*) with voting, owner launch/lock controls, near-real-time sync, and parent-board action card creation.
- **📜 Decision Log**: Track architectural and product decisions across *Proposed*, *Approved*, *Rejected*, *Implemented*, and *Superseded* stages with rich-text templates, auto-tagging, and mandatory review deadlines.

---

## 5. Backup & Maintenance
OpenBoard features an integrated, automated **Backup & Restore Subsystem** directly accessible from the dashboard navigation bar, alongside flat-file portability.

### Automated Backups & Scheduling
OpenBoard manages board backups using atomic `.zip` archives stored in `/Backup/<board_dir>/`:
![Backup Manager](static/BoardManager04.png)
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
![Restoring From Backup](static/BoardManager05.png)
Click **📥 Restore** in the dashboard header to browse and restore board archives:

1. **Snapshot Browser**: Select any board to review its available archives with timestamps and file sizes.
2. **Two Restore Modes**:
   - **Restore as a New Board (Recommended)**: Extracts the backup into a new, independent board folder with a fresh board ID and custom name. Your existing board remains untouched.
   - **Replace All Existing Data**: Replaces the active board's contents with the selected snapshot.
3. **Safety Snapshot**: When choosing *Replace*, OpenBoard automatically creates a `pre_restore_<timestamp>.zip` snapshot prior to overwriting files, ensuring accidental overwrites can always be undone.
4. **Security**: Zip extraction enforces strict Zip Slip path traversal checks to guarantee files extract solely inside destination boundaries.

---

### Alternative Maintenance Methods
- **Direct Filesystem / Git**:
  Because OpenBoard stores all data as human-readable Markdown and JSON, you can copy `/Boards` manually or track boards with Git. Configure [`.gitignore`](file:///.gitignore) to exclude caches while tracking your boards and `Boards/global_tags.json`.

---

## ⚖️ Legal & Compliance

- **[Suite compliance disclosure](https://www.papayasfamily.com/compliance)**
- **[Terms of Service](https://www.papayasfamily.com/OpenBoard_terms)**: 100% user content ownership guarantee. Zero royalties or license restrictions on your exported media.
- **[Privacy Policy](https://www.papayasfamily.com/OpenBoard_privacy)**: Zero personal data collection, zero cloud storage upload, zero tracking pixels, and no data brokerage.
- **[Cookie Policy](https://www.papayasfamily.com/OpenBoard_cookies)**: Strictly performance cookies reserved for site speed and stability diagnostics. No marketing cookies.
- **[Contributing Guidelines](CONTRIBUTING.md)**: OpenBoard Manager is strictly closed to external code contributions and pull requests.

---

## 📄 License

### Source Code
The source code for this project is licensed under the [GNU Affero General Public License v3.0 (AGPLv3)](LICENSE) - see the [LICENSE](LICENSE) file for details.

