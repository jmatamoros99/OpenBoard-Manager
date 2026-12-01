# Business Model Canvas Module — Architecture & Technical Specification

## 1. Overview
The **Business Model Canvas** module provides a project-scoped 2D Osterwalder Business Model Canvas (Key Partners, Key Activities, Key Resources, Value Propositions, Customer Relationships, Channels, Customer Segments, Cost Structure, Revenue Streams, and Brainstorming Space) encapsulated inside each project board.

---

## 2. Directory Layout
```
modules/business_model_canvas/
├── module.json              # Manifest & Declarative UI Extensions
├── module.py                # Flask Blueprint (/modules/business_model_canvas) & seeder
├── template.json            # 10-block 2D canvas layout & starter cards
└── Architecture Design.md   # Module specification (this document)
```
*(Reuses core `board.html` and 2D Canvas engine; no custom `templates/` or `static/` assets required.)*

---

## 3. Board Data Encapsulation
All canvas lists and cards are dynamically seeded on first visit and confined inside:
`/Boards/<board_dir>/.business_model_canvas/`

---

## 4. Routes & UI Extensions
- `GET /modules/business_model_canvas/board/<board_dir>`: Seeds `.business_model_canvas/` if absent and renders `board.html` via `get_board_context()`.
- `board_header_actions` & `board_menu`: `🏛️ Business Model Canvas` link.

---

## 5. Security Controls
- `board_dir` is sanitized with `os.path.basename()` and verified with `is_safe_path(BASE_DIR, board_path)` and `is_safe_path(board_path, canvas_dir)`.
