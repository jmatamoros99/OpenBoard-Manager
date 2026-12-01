# SWOT Analysis Module — Architecture & Technical Specification

## 1. Overview
The **SWOT Analysis** module provides a project-scoped 2D strategic analysis grid (Strengths, Weaknesses, Opportunities, Threats) encapsulated inside each project board.

---

## 2. Directory Layout
```
modules/swot_analysis/
├── module.json              # Manifest & Declarative UI Extensions
├── module.py                # Flask Blueprint (/modules/swot_analysis) & seeder
├── template.json            # 4-quadrant 2D layout & starter cards
└── Architecture Design.md   # Module specification (this document)
```
*(Reuses core `board.html` and 2D Canvas engine; no custom `templates/` or `static/` assets required.)*

---

## 3. Board Data Encapsulation
All quadrant lists and cards are dynamically seeded on first visit and confined inside:
`/Boards/<board_dir>/.swot_analysis/`

---

## 4. Routes & UI Extensions
- `GET /modules/swot_analysis/board/<board_dir>`: Seeds `.swot_analysis/` if absent and renders `board.html` via `get_board_context()`.
- `board_header_actions` & `board_menu`: `🎯 SWOT Analysis` link.

---

## 5. Security Controls
- `board_dir` is sanitized with `os.path.basename()` and verified with `is_safe_path(BASE_DIR, board_path)` and `is_safe_path(board_path, swot_dir)`.
