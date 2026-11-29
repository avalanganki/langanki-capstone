# CP-M4: Working App + Test Suite

**Ava Langanki**
**11-29-2026**

**Project:** Patterns, a nightly check-in for Oura ring users
**Repo:** https://github.com/avalanganki/langanki-capstone (branch `main`)

## Deliverables

| Deliverable | Where |
|---|---|
| Working application (MVP slice) | Repo root (`app.py` and shared modules), `api/` (FastAPI), `web/` (React). See "Layout note" below. |
| Test suite that runs and passes | `tests/` (pytest, 220 tests) and `web/src/**/*.test.tsx` (Vitest, 41 tests) |
| Test plan | [`docs/test-plan.md`](docs/test-plan.md) |
| How to run it | [`README.md`](README.md), "How to run it" section, plus [`.env.example`](.env.example) and [`web/.env.example`](web/.env.example) |

## The MVP slice

**The job, start to finish:** at bedtime I open Patterns and answer tonight's three questions. I tap **Suggest tags**, and Claude suggests tags from my answers only; I edit them and save. The next day I open the entry in Past entries and see the following night's Oura sleep score, readiness, and HRV beside it.

| Story | PRD | What works | Issues |
|---|---|---|---|
| US02 Nightly entries | FR-3, FR-11 (single delete) | Save, list, open, edit, and delete a dated entry with tags | #3–#6 |
| US03 Connect Oura | FR-1 | OAuth connect (`daily` scope only), fetch 14 days, show nights; sample nights when not connected | #7–#10 |
| US04 Claude tags | FR-4, FR-8 | Suggest tags reuses known tags and flags new ones; marks suggested vs typed tags | #11–#13 |
| US05 Next-night link | FR-5 | Each entry shows the next night's scores, or a plain reason why not | #14 |
| US06 New UI (in progress) | Login in front of the data | Supabase sign-in limited to my account; Tonight screen with questions, Suggest tags, and Save | #17–#21 |

**The full flow is in the Streamlit app.** The new React UI has sign-in and the Tonight screen so far. Past entries and Oura settings are still being moved over (US06 in [`docs/backlog.md`](docs/backlog.md)).

**Not in the slice:**
- FR-2 score-aware questions. Planned as issues [#22](https://github.com/avalanganki/langanki-capstone/issues/22) and [#23](https://github.com/avalanganki/langanki-capstone/issues/23).
- Trends and correlations (FR-6, FR-7).
- Reminders and CSV export (FR-9, FR-10).

## It runs from a clean clone

On 2026-11-28 I cloned the repo into a new folder and followed only the README:
- `pip install` and `npm install` worked.
- `pytest` gave 220 passed, and `npm test` gave 41 passed, with no `.env` needed.
- The API (`/api/health` returned ok) and the Streamlit app both started.

The Supabase, Anthropic, and Oura values come from `.env.example`. The README says where each one comes from. Claude and Oura are optional: without them, the app types tags by hand and shows labeled synthetic sample nights.

## Tests

The tests were written from each issue's acceptance criteria. Every issue lists its tests beside its ACs.

| What CP-M4 asks for | Where it is in [`docs/test-plan.md`](docs/test-plan.md) |
|---|---|
| Every MVP acceptance criterion has a test, or a reason why not | "AC to test": one table per issue |
| At least one negative case | "Negative and edge cases": empty data, invalid input, signed out or wrong account, an outside service failing, date edges |
| The flow I'd be most embarrassed to ship broken | Saving tonight's entry while keeping it private: no journal text in logs, and no Oura data sent to Claude |
| What is not covered, and why | "Not covered, and why": real Claude choices, the real Oura round trip, the magic-link email, layout, real Supabase |

Every test mocks Supabase, Oura, and Claude, and uses synthetic data only.

### Proof the suite works

I broke three covered paths on purpose, one at a time, ran the suite after each, then reverted.

| Break | Result |
|---|---|
| Entries link to the same night instead of the next (`links.py`) | 14 tests failed |
| Any signed-in account is let through (`api/auth.py`) | 2 tests failed |
| Suggest tags replaces typed tags instead of merging (`Tonight.tsx`) | 2 Vitest tests failed |

After reverting, all 220 + 41 tests pass. The failing test names are in the test plan.

## Layout note and known gaps

- **There is no `src/` folder.** The Python modules sit at the repo root so the Streamlit app and the FastAPI backend can both import them. The README's "Project layout" table maps each folder.
- **Two front ends for now.** Streamlit runs locally only, until the React UI matches it (decision of Nov 5, [`docs/decisions/frontend_decision.md`](docs/decisions/frontend_decision.md)).
- **Streamlit has no sign-in.** It runs on localhost by design. The React UI is the signed-in path. This is logged in the backlog.
- **Dependency versions aren't pinned yet.** This is logged in the backlog, to fix before the final.

## Next steps toward the final (Dec 11)

- Build FR-2: score-aware questions (#22), then the Claude follow-up (#23).
- Decide between React parity and keeping Streamlit, and record it in `docs/decisions/`. If React: the Past entries screen, the Oura settings menu and routes, then retire Streamlit.
- Pin dependency versions, then repeat the clean-clone test after the D12 breakage board (Dec 1).
- Keep `docs/test-plan.md`, `docs/backlog.md`, and CLAUDE.md current. Rename `CLAUDE.MD` to `CLAUDE.md`.
