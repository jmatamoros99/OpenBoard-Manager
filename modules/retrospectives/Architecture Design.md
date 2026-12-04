# Retrospectives Module — Architecture & Technical Specification

## 1. Overview
The **Retrospectives** module provides project-scoped, multi-session team retrospectives encapsulated inside each project board:
- **Tools → Retrospective Settings:** Configures defaults for the *next* retrospective session (Type: `Start, Stop, Continue` or `Liked, Learned, Lacked, Longed For`; Prefix + `##` / `YYYY-MM` / `YYYY-MM-DD`; Max votes per user; Votes per topic).
- **Views → Retrospectives:** Dedicated multi-session canvas with `localStorage` user identity, session history navigation, intelligent new-session naming, owner Launch/Lock controls, near-real-time state polling, per-user vote files, voter circles modal, and linked parent-board action cards.

---

## 2. Directory Layout
```
modules/retrospectives/
├── module.json                  # Manifest & Declarative UI Extensions
├── module.py                    # Flask Blueprint (/modules/retrospectives)
├── default_config.json          # Default next-retrospective configuration
├── Architecture Design.md       # Module specification (this document)
├── templates/
│   ├── modals.html              # Tools -> Retrospective Settings modal (#retroSettingsDlg)
│   └── retrospectives.html      # Dedicated Retrospectives view (Phase 2)
└── static/
    ├── retroConfig.js           # Settings modal controller
    └── retroBoard.js            # Session view, voting, polling & card linking (Phase 2-4)
```

---

## 3. Board Data Encapsulation
All module data is confined inside `/Boards/<board_dir>/.retrospectives/`:
- `config.json` — Next-retrospective configuration (`type`, `prefix`, `suffix_format`, `max_votes_per_user`, `votes_per_topic`; `0` = Unlimited).
- `<Session Name>/` — Individual retrospective session folder:
  - `session.json` — Session metadata (`owner`, `status`: `locked` | `launched`, `type`, `max_votes_per_user`, `votes_per_topic`, `created_at`).
  - `<Area>-<id>/*.md` — Standard list and Markdown card structures for the 3 or 4 colored areas.
  - `.votes/<user_slug>.json` — Per-user vote map (`{ "<card_id>": <count> }`) preventing concurrent write races.

---

## 4. Routes & API Endpoints
- `GET /modules/retrospectives/api/config/<board_dir>` & `POST /modules/retrospectives/api/config/<board_dir>`: Reads, saves, or resets `.retrospectives/config.json`.
- `GET /modules/retrospectives/board/<board_dir>`: Renders the Retrospectives view (`retrospectives.html`).
- `GET /modules/retrospectives/api/sessions/<board_dir>`, `/suggest`, `/create`: Lists sessions, suggests next session name with collision check, and creates new locked session folders with area lists.
- `POST /modules/retrospectives/api/session/<board_dir>/<session_dir>/status`: Owner-only Launch/Lock toggle.
- `GET /modules/retrospectives/api/session/<board_dir>/<session_dir>/state`: Hash-based state polling for near-real-time updates.
- `POST /modules/retrospectives/api/session/<board_dir>/<session_dir>/card/create` & `/card/delete`: Creates or deletes Markdown cards inside area folders (only while `launched`).
- `POST /modules/retrospectives/api/session/<board_dir>/<session_dir>/vote`: Adds or removes votes in `.votes/<user_slug>.json` enforcing `max_votes_per_user` and `votes_per_topic` (only while `launched`).
- `GET /modules/retrospectives/api/parent_lists/<board_dir>` & `POST /api/session/<board_dir>/<session_dir>/card/link_parent`: Owner-only creation of a linked parent-board card from a voted retrospective card.

---

## 5. UI Extension Declarations
- `board_header_actions`: `🔄 Retrospectives` (Views link), `⚙️ Retrospective Settings` (Tools modal).
- `board_menu`: `🔄 Retrospectives` link.
- `modals`: `retrospectives/templates/modals.html`.
- `scripts`: `/modules/retrospectives/static/retroConfig.js`.

---

## 6. Security Controls
- Module ID `retrospectives` matches `^[a-zA-Z0-9_]+$`.
- All board, session, list, card, and config paths are validated via `is_safe_path()` and `os.path.basename()`.
- Untrusted user names, session names, and card content are HTML-escaped before DOM insertion.
