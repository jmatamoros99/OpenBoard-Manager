# Roadmap & Timeline Module — Architecture & Technical Specification

## 1. Overview
The **Roadmap & Timeline** module provides OpenBoard with:
- Interactive quarterly and monthly Gantt chart view for boards.
- Workstream lifecycle management and visual lane grouping.
- Milestone tracking, auto-sorting, and date validation against card deadlines.
- Cross-card dependency visualization and timeline adjustments.

---

## 2. Directory Layout
```
modules/roadmap/
├── module.json                      # Manifest & Declarative UI Extensions
├── module.py                        # Flask Blueprint backend logic
├── Architecture Design.md           # Module specification (this document)
├── templates/
│   ├── module.html                  # Global Roadmap Hub (All boards overview)
│   ├── modals.html                  # Workstream & Milestone dialog modals
│   ├── card_property.html           # Injected card modal Workstream dropdown
│   └── roadmap.html                 # Board-specific Gantt & Timeline view
└── static/
    ├── roadmap.css                  # Roadmap styling
    ├── roadmap.js                   # Gantt timeline canvas renderer
    ├── workstreamManager.js         # Workstream CRUD & reordering controller
    ├── milestoneManager.js          # Milestone CRUD & date validator
    └── icon-roadmap.svg             # Module icon
```

---

## 3. Board Data Encapsulation
When active, board-scoped roadmap data is persisted to:
`/Boards/<board_dir>/.roadmap/`
- `workstreams.json`: Configured workstream lanes, colors, and descriptions.
- `milestones.json`: Project milestones, deliverables, and target delivery dates.

---

## 4. UI Extension Declarations
- **Slots Injected**:
  - `board_header_actions`: Workstreams (modal), Milestones (modal), Roadmap View (link).
  - `board_menu`: Roadmap View link in dashboard board cards.
  - `card_properties`: Workstream dropdown (`card_property.html`) inside `#cardPropertiesArea`.
  - `modals`: Injects `#workstreamMgmtDlg` and `#milestoneMgmtDlg`.
  - `scripts`: Loads `workstreamManager.js` and `milestoneManager.js`.
  - `styles`: Injects `roadmap.css`.

---

## 5. Security Controls & Sandboxing (OWASP & Module Defense Baseline)

Adhering to OpenBoard's **Secure Coding & OWASP Defenses**, the Roadmap module implements strict isolation and validation controls:

### 1. Identifier Confinement & Path Traversal Prevention
* **Strict Identifier Syntax**: The module identifier `roadmap` strictly satisfies `^[a-zA-Z0-9_]+$`. It cannot contain traversal sequences (`..`), slashes, or null bytes, preventing path manipulation during scanning, Blueprint registration, and asset resolution.
* **Isolated Asset Serving**: All module static assets (`workstreamManager.js`, `milestoneManager.js`, `roadmap.js`, `roadmap.css`, `icon-roadmap.svg`) are strictly served through `/modules/roadmap/static/<filename>` bounded to `modules/roadmap/static/`. Directory escapes outside the static folder are blocked.

### 2. Manifest Validation & Code Injection Defenses
* **Safe Injected Templates**: Declared templates (`roadmap/templates/modals.html` and `roadmap/templates/card_property.html`) are restricted to module-local paths without `..` traversal sequences.
* **Script & Style Protocol Restrictions**: Injected script and stylesheet URLs are strictly root-relative paths (`/modules/roadmap/static/...`). Dangerous protocols such as `javascript:`, `data:`, and `vbscript:` are blocked by the core manifest sanitizer.
* **Declarative Action Constraints**:
  * Button `action_type: "modal"` targets alphanumeric dialog IDs (`workstreamMgmtDlg`, `milestoneMgmtDlg`).
  * Button `action_type: "link"` uses strictly root-relative navigation URLs (`/modules/roadmap/board/{board_dir}`).
  * Event handlers invoke vetted functions (`openWorkstreamManager()`, `openMilestoneManager()`) without arbitrary runtime string evaluation.

### 3. Flat-File Data Isolation & Safe Purge (`drop_data=True`)
* **Strict Encapsulation**: Module data is strictly isolated within the hidden folder `/Boards/<board_dir>/.roadmap/`. The module has zero access to manipulate files outside its board dot-folder.
* **Verified Purge Boundaries**: When deactivating the module with "Eliminate Data", the backend verifies that the target path resolves strictly to `os.path.join(board_dir, ".roadmap")` via `is_safe_path()`. This guarantees that core board folders, lists, and markdown card files cannot be deleted by a purge operation.
* **Zero Database / Zero SQL**: The module uses 100% flat-file JSON serialization (`workstreams.json`, `milestones.json`). No SQL queries or database drop scripts exist, eliminating SQL injection risks by design.

### 4. Client-Side Lifecycle Isolation & Defensive Binding
* **Defensive Card Modal Execution**: The core card controller (`cardEdition.js`) interacts with roadmap controls defensively using existence guards (`typeof populateCardWorkstreamPicker === 'function'`) and null checks.
* **Declarative Frontmatter Binding**: Card workstream IDs are bound via `data-card-meta="workstream_id"` and standard lifecycle events (`openboard:card-modal-opened`, `openboard:card-modal-saving`). If the Roadmap module is deactivated, the host application continues running cleanly without broken DOM references, unhandled exceptions, or leaked handlers.


---

## Collaborative Effort Estimation & 9 Prioritization Frameworks (`estimation/<board_dir>`)

- **Module Naming**: `module.json` displays **Roadmap & Sprint Planning** while preserving `id: "roadmap"` and `/modules/roadmap/` URLs for backward compatibility.
- **Session Storage**: Stored under `Boards/<board>/.roadmap/sessions/<slug>/session.json` with `_PLANNING_SESSION_LOCK` and atomic `.tmp` replacement. Supports multiple sessions (`Sprint Planning` / `Roadmap Planning`).
- **Unified Card Frontmatter (`planning`)**:
  - `effort_points` (numeric Story Points) and `effort_tshirt` (when T-Shirt Poker is used: `XXS=1, XS=2, S=3, M=5, L=8, XL=13, XXL=40, XXXL=100`).
  - `priority_score` (normalized `0–100`), `priority_framework`, `priority_label`, and `priority_reason`.
- **Planning Poker**: Felt-table stage with face-down player seats, Fibonacci (`1,2,3,5,8,13,21,40,100,?`) and T-Shirt (`XXS..XXXL`) hands, 3D CSS `rotateY(180deg)` flip reveal, outlier detection, median/average stats, and owner accept/re-deal.
- **9 Product School Prioritization Frameworks**: RICE, MoSCoW, Kano, Impact–Effort Matrix, DVF, Weighted Scoring, Cost of Delay, Product Tree, and Buy a Feature—implemented via 4 reusable UI patterns and normalized to `priority_score` (`0–100`).
