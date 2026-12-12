# Risk Management Module — Architecture & Technical Specification

## 1. Overview
The **Risk Management** module implements a project-scoped quantitative risk workflow modeled on Acebes et al. (2024, `s41599-024-03180-5`) while keeping day-to-day usage simple:
- Pre-seeded **Risk Register** (8 risk categories × 5 starter risks = 40 cards) inside `.risk_management/`.
- Configurable **Model Weights** (Figure 3 semantic-to-numeric Probability %, Time days, Cost % Budget, Currency Amount, and Project Budget anchor with inline recalculation prompts).
- Interactive **5×5 Risk Matrix** with drag-and-drop classification, full card preview (`#<id>`, rendered HTML, deep-link to register), and shared search/category filtering.
- **Parent-Board Mitigation Linking** where a linked card's live `progress` drives mitigation status and residual probability.
- **Monte Carlo Simulation & Criticality Report** (`P50 / P80 / P95` distributions, automated Key Insights, Reading Guide, and Markdown/PDF/DOCX/PPTX exports).

### Methodology Citation
> Acebes, F., González-Varona, J. M., López-Paredes, A., & Pajares, J. (2024). *Beyond probability-impact matrices in project risk management: A quantitative methodology for risk prioritisation*. Humanities and Social Sciences Communications, 11(1), 670. https://doi.org/10.1057/s41599-024-03180-5 (ISSN 2662-9992)

---

## 2. Directory Layout
```
modules/risk_management/
├── module.json                  # Manifest & Declarative UI Extensions
├── module.py                    # Flask Blueprint (/modules/risk_management)
├── default_config.json          # Default Figure 3 weights, budget, and 5x5 tier map
├── template.json                # 8 category lists & 40 starter risk cards
├── Architecture Design.md       # Module specification (this document)
├── templates/
│   ├── modals.html              # Model Weights & Criteria modal (#riskWeightsDlg)
│   ├── risk_matrix.html         # 5x5 Risk Matrix, Unassigned drawer & Detail modal
│   └── risk_report.html         # Dedicated Monte Carlo Simulation & Criticality Report page
└── static/
    ├── riskWeights.js           # Weights modal controller & inline budget/cost recalculation
    ├── riskMatrix.js            # Matrix renderer, drag-drop & mitigation linking
    ├── riskRegisterExport.js    # Risk Register Export modal, PDF print & Canvas PNG renderer
    ├── riskReport.js            # Monte Carlo simulation, category filter, insights & MD/PDF/DOCX/PPTX export
    ├── riskSnapshots.js         # Immutable report snapshots, Percentile Fan/Ribbon timeline & evolution grid
    └── riskTemplates.js         # Sample Risks Import Wizard (category/text filter, preview & selective import)
```

---

## 3. Board Data Encapsulation
All module data is confined inside `/Boards/<board_dir>/.risk_management/`:
- `.board_metadata.md` — Sub-board metadata (`id`, `display_name`).
- `risk_config.json` — `project_budget`, `cost_currency`, `cost_mode` (`pct` | `amount`), `objective_weights`, `likelihood_levels`, `impact_levels`, and `matrix_tiers`.
- `.snapshots/<ts>_<id>.json` — Immutable Risk Report snapshots (`description`, `effective_date`, `date_overridden`, `time_stats`, `cost_*_stats`, `by_category`, `ranking`).
- `<Category>-<id>/*.md` — Risk cards storing `risk` metadata (`likelihood`, `impact`, `time_impact`, `cost_impact`, `response_strategy` (`accept` | `mitigate` | `transfer` | `avoid`), `requires_mitigation`, `mitigation_link`) in YAML frontmatter.

---

## 4. Routes & API Endpoints
- `GET /modules/risk_management/api/templates/<board_dir>`, `POST /api/templates/import/<board_dir>`, `POST /api/templates/convert/<board_dir>`, & `POST /api/templates/delete/<board_dir>`: Lists merged Built-in Sample, Global (`Boards/.risk_management/template.json`), and Project (`Boards/<board>/.risk_management/template.json`) templates, imports selected/all templates, converts risk cards into Global or Project templates (resetting assessment fields), and deletes Project-only templates.
- `GET /modules/risk_management/board/<board_dir>` and `/board/<board_dir>/card/<card_id>`: Auto-seeds `.risk_management/` on first visit and renders `board.html`.
- `GET /modules/risk_management/matrix/<board_dir>`: Renders the 5×5 Risk Matrix (`risk_matrix.html`).
- `GET /modules/risk_management/report/<board_dir>`: Renders the dedicated Monte Carlo Simulation & Criticality Report page (`risk_report.html`).
- `GET / POST /modules/risk_management/api/config/<board_dir>`: Reads, updates, or resets `risk_config.json`.
- `POST /modules/risk_management/api/card/classify`: Updates risk classification and `requires_mitigation` in card frontmatter.
- `GET /modules/risk_management/api/parent_lists/<board_dir>`: Lists parent-board lists and cards for mitigation linking.
- `POST /modules/risk_management/api/mitigation/create` & `/api/mitigation/unlink`: Creates/links or unlinks parent-board mitigation cards.
- `POST /modules/risk_management/api/simulate/<board_dir>`: Runs Monte Carlo simulation (`200–10,000` iterations) and returns `P50/P80/P90/P95` stats, per-category `by_category` percentiles, and criticality rankings.
- `GET / POST /modules/risk_management/api/report/snapshots/<board_dir>`: Lists immutable saved report snapshots (alongside active Roadmap milestones) and saves new snapshots with mandatory description and optional date override tracking (`date_overridden`).
- `POST /modules/risk_management/api/report/export/<board_dir>`: Generates native editable Word (`.docx`) and PowerPoint (`.pptx`) reports (both live simulation and snapshot comparison views) with native tables, charts, delta shading, and clickable risk card hyperlinks.
- `GET /modules/risk_management/api/register/export_data/<board_dir>` & `POST /modules/risk_management/api/register/export/<board_dir>`: Exports Risk Register sections (Summary, Risk Matrix, Assigned Risks, Mitigation Cards, Unassigned Risks) to `.md`, `.docx`, `.pptx`, and frontend `.pdf`/`.png`.

---

## 5. UI Extension Declarations
- `board_header_actions`: `🛡️ Risk Register` (link), `📊 Risk Matrix` (link), `📈 Risk Report` (link), `⚖️ Risk Model Weights` (modal).
- `board_menu`: `🛡️ Risk Register` link.
- `modals`: `risk_management/templates/modals.html`.
- `scripts`: `/modules/risk_management/static/riskWeights.js`.

---

## 6. Security Controls
- All board, list, card, and config paths are validated via `is_safe_path()` and `os.path.basename()`.
- Untrusted card titles, categories, and IDs are HTML-escaped (`escHtml()`) before DOM interpolation or PDF export.


---

## Collaborative Risk Response View (`response/<board_dir>`)

- **Default Strategy (`undefined`)**: Unassessed risk cards default to `undefined` in `_normalize_response_strategy()` so they appear in the **Undefined Risks** right panel, while still counting as 100% exposure in quantitative Risk Matrix / Monte Carlo calculations until finalized as `avoid`, `mitigate`, `transfer`, or `accept`.
- **Session Storage (`response_session.json`)**: Stored under `Boards/<board>/.risk_management/response_session.json` with a `threading.Lock()` and atomic `.tmp` replacement to avoid `.md` file locks during multi-user voting. Tracks `status` (`locked` | `launched`), `coordinator`, `active_card_id`, `votes` (`{ card_id: { user_name: { strategy, reason, updated_at } } }`), and monotonic `version`.
- **Real-time Sync**: Clients poll `/modules/risk_management/api/response-session/<board_dir>/state?version=<v>` (~1.8s), receiving `{ unchanged: true }` when idle or updated `session` + `cards` when changed.
- **Finalization & Mitigation Linking**: Only the coordinator can highlight a card (`active_card_id`), finalize (`response_strategy` + `response_reason` written to the card's `.md` frontmatter), or re-open a card as `undefined`. When finalized as `avoid`, `mitigate`, or `transfer`, the Risk Response detail modal exposes a quick **Create / Link Mitigation Card** action reusing `/modules/risk_management/api/mitigation/create`.


---

## Collaborative Risk Matrix View (`matrix/<board_dir>`)

- **Shared User Identification**: Uses `localStorage.getItem('ob_risk_user')` across both **Risk Matrix** and **Risk Response** (migrating `ob_risk_response_user` automatically).
- **Session Storage (`matrix_session.json`)**: Stored under `Boards/<board>/.risk_management/matrix_session.json` with `_MATRIX_SESSION_LOCK` and atomic `.tmp` replacement. Tracks `status` (`locked` | `launched`), `coordinator`, `active_card_id`, `votes` (`{ card_id: { user_name: { likelihood, impact, time_impact, cost_impact, reason, updated_at } } }`), and monotonic `version`.
- **Voting, Median Helper & Finalization**:
  - Dropping a card onto a 5×5 `(likelihood, impact)` cell while Launched requires a rationale (`#rmVoteDlg`).
  - Unfinalized cards appear in each voted cell with a vote counter badge; finalized cards appear only in their finalized cell with a `✅ Final` stamp while preserving all team votes & rationales in the hover popover and detail modal.
  - Only finalized cards drive KPIs and Monte Carlo simulation; coordinators can use the 1-click **Use Team Median** helper before clicking **Finalize & Save to Card** (writing `likelihood`, `impact`, `time_impact`, `cost_impact`, and `matrix_reason` to `.md` frontmatter).
