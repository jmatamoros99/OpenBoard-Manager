# Decision Log Module (`SPEC-OB-MODULES-001`)

## 1. Overview
The **Decision Log** module provides a board-scoped decision register (`Boards/<board_dir>/.decision_log/`) seeded from the 5-list Decision Log workflow (**Strategy**, **Scope**, **Architecture**, **Budget**, **Timeline**). It reuses the core `board.html` UI with Decision-only tag visibility, a structured decision template button, automatic `Proposed` tagging and today's `Start Date` on new cards, and mandatory `Deadline` (review date) enforcement.

## 2. Directory Layout
```text
modules/decision_log/
├── Architecture Design.md
├── module.json
├── module.py
├── template.json
└── static/
    └── decisionLog.js
```

## 3. Board Data Encapsulation
- All board-scoped state is stored flat-file inside `Boards/<board_dir>/.decision_log/`:
  - `.board_metadata.md`
  - `<ListName>-<4char_id>/.list_metadata.md` and `<Title>-<6char_id>.md` cards
  - `global_tags.json` (copied from `Boards/global_tags.json` on first initialization)
  - `custom_tags.json` (hides all categories except `Decision` / `cat-1796891785397` by default)

## 4. API Endpoints & Routes
- `GET /modules/decision_log/board/<board_dir>`: Validates `board_dir` via `is_safe_path()`, seeds `.decision_log/` on first visit if missing, and renders `board.html` via `app.get_board_context()`.

## 5. UI Extensions (`module.json`)
- **Scripts**: `/modules/decision_log/static/decisionLog.js`
  - Listens to `openboard:card-modal-opened` to show the Decision Log hint banner and `+ Decision Template` button on both new and existing cards, and pre-fills `Start Date` (today) and `Decision -> Proposed` (`tag-1796891801916`) on new cards.
  - Listens to `openboard:card-modal-saving` to require a non-empty `Deadline` before saving.
- **Buttons**:
  - `btn_decision_log_view` (`board_header_actions`, `order: 40`)
  - `menu_decision_log_link` (`board_menu`, `order: 25`)

## 6. Security Controls
- Path confinement enforced via `is_safe_path()` and `os.path.basename()` on `<board_dir>`.
- Zero hardcoded Decision Log logic in core templates; all module behavior is isolated in `modules/decision_log/`.
