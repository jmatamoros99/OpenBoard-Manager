# Roadmap & Timeline Module — Architecture & Technical Specification

## 1. Overview
The **Roadmap & Timeline** module provides OpenBoard with:
- Interactive quarterly and monthly Gantt chart view for boards.
- Workstream lifecycle management and visual lane grouping.
- Milestone tracking, auto-sorting, and date validation against card deadlines.
- Cross-card dependency visualization and timeline adjustments.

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

## 3. Board Data Encapsulation
When active, board-scoped roadmap data is persisted to:
`/Boards/<board_dir>/.roadmap/`
- `workstreams.json`: Configured workstream lanes, colors, and descriptions.
- `milestones.json`: Project milestones, deliverables, and target delivery dates.

## 4. UI Extension Declarations
- **Slots Injected**:
  - `board_header_actions`: Workstreams (modal), Milestones (modal), Roadmap View (link).
  - `board_menu`: Roadmap View link in dashboard board cards.
  - `card_properties`: Workstream dropdown (`card_property.html`) inside `#cardPropertiesArea`.
  - `modals`: Injects `#workstreamMgmtDlg` and `#milestoneMgmtDlg`.
  - `scripts`: Loads `workstreamManager.js` and `milestoneManager.js`.
  - `styles`: Injects `roadmap.css`.
