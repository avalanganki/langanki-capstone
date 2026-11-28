# CP-M4: Working App + Test Suite

**Checkpoint:** CP-M4, due **Sun Nov 29, 11:59pm** (5 pts, on time only; quality is not scored)
**Final submission:** CP Final, due **Fri Dec 11, 11:59pm** (130 pts + 20 gate pts, no late submissions)
**Sources:** [CP-M4 page](https://mafudge.github.io/p2pcourse/materials/cp-m4-working-app/), [CP Final page](https://mafudge.github.io/p2pcourse/materials/cp-final-submission/)
**Status as of:** 2026-11-28

## Where things stand

| Area | Status |
|---|---|
| Tests | 220 pytest + 41 Vitest, all passing. Oura and Claude are mocked. |
| Must stories (FR-1 to FR-5) | Built end to end in Streamlit. The React UI has Tonight (create + Suggest tags) only. |
| FR-2 score-aware questions | **Not built.** The app asks 3 fixed neutral questions. The PRD marks FR-2 as Must. |
| README "How to run it" | **Missing.** The README still says "no application code yet." |
| `.env.example` | Present at root (7 vars, matches `config.py`) and `web/.env.example` (2 vars). |
| `docs/test-plan.md` | **Missing.** |
| "Prove the suite works" (break, go red, revert) | **Not done or recorded.** |
| Instructor collaborator | `mafudge` is already a collaborator. |
| Pushed | `main` matches `origin/main`. Untracked: `D08-D10.md`, `.agents/`, `.claude/`, `skills-lock.json`. |
| Deployment | **Not required.** Grading clones the repo and follows the README. The Render deploy is optional. |

**Bottom line:** the code and tests are ahead of where CP-M4 needs them. What's missing is the paperwork CP-M4 asks for: the README run steps, the test plan, and the break-the-suite proof. All three can be done tonight. For the final, the main risks are FR-2 and finishing the React UI versus keeping Streamlit.

---

## Part 1: CP-M4 checklist (due tomorrow)

### 1. Name the MVP slice
- [ ] Write down which stories are the MVP slice. `docs/03-architecture.md` says "MVP Slice" but doesn't list them. Suggested slice: Ava signs in, answers tonight's questions, taps Suggest tags, saves, then opens the entry and sees the next night's Oura scores (FR-1, FR-3, FR-4, FR-5).
- [ ] Decide which UI is the demo path for CP-M4: Streamlit (has everything) or React + API (Tonight screen only). Streamlit is the honest "works end to end" answer today. Note that the Nov 19 parity fallback in the US06 backlog has passed.

### 2. README "How to run it"
Replace the "Status: Early planning" section. It needs every part the final rubric lists:
- [ ] **What it is:** one sentence on who it's for and what it does.
- [ ] **You need:** Python version (the venv is 3.9.6), Node version, a free Supabase project, an Anthropic API key, and optionally an Oura account with a membership.
- [ ] **Get the code and install:** `git clone`, `cd`, create a venv, `pip install -r requirements.txt`, `cd web && npm install`.
- [ ] **Secrets:** `cp .env.example .env` and `cp web/.env.example web/.env.local`, and say where each value comes from (Supabase dashboard, Anthropic console, Oura developer portal, `ALLOWED_USER_ID` from Supabase Auth).
- [ ] **Database setup:** how to run `supabase/migrations/0001-0005` against a new Supabase project. Without this, a fresh clone fails.
- [ ] **Start it:** the Streamlit command (port 8501) and/or API (8000) + `npm run dev` (5173), then the URL to open.
- [ ] **Try it:** how to create the login user (`scripts/set_password.py`), and that without Oura credentials the app uses synthetic sample nights.
- [ ] **Run the tests:** `pytest` and `cd web && npm test`.
- [ ] Update the Project docs table (add the architecture doc, backlog, and decisions).
- [ ] **Test it the way it's graded:** clone into a new folder, follow only the README, and fix every gap.

### 3. `docs/test-plan.md`
- [ ] A table with each MVP acceptance criterion and the test(s) that cover it (file and test name).
- [ ] At least one negative case named explicitly (empty, error, or edge). Candidates already in the suite: no Oura data / not connected, Claude error falls back to typing, wrong password, a non-Ava account gets 403, a missing entry gets 404.
- [ ] The flow you'd be most embarrassed to ship broken, and its test (probably: save tonight's entry, and journal text never goes into logs or to Claude along with Oura data).
- [ ] **What is not covered and why** (for example: the real Oura OAuth round trip, real Claude calls outside `scripts/check_tags.py`, the magic-link email, the visual layout).

### 4. Prove the suite works
- [ ] Break a covered path on purpose (for example, flip the D to D+1 date in `links.py`, or drop the allowed-user check in the API).
- [ ] Run the suite, confirm it goes red, and record which tests failed.
- [ ] Revert, confirm it's green again, and record the result in `docs/test-plan.md`.

### 5. Repo hygiene
- [ ] Decide on the untracked files: commit `D08-D10.md` or keep them out, and gitignore or commit `.agents/`, `.claude/`, and `skills-lock.json`.
- [ ] Check `git status` for `.env` and any exports before pushing (CLAUDE.md rule).
- [ ] The deliverable table says the app goes in `src/`. This repo keeps its modules at the root plus `api/` and `web/`. Explain that in the README rather than moving files the day before.

### 6. Submit
- [ ] Push, then submit the repo URL (or commit URL) on Blackboard under **CP-M4**.

---

## Part 2: Final submission (Dec 11)

### Must stories work end to end (30 pts, biggest single item)
- [ ] **FR-2:** planned 2026-11-28 as US07. [#22](https://github.com/avalanganki/langanki-capstone/issues/22) is the score-aware questions; [#23](https://github.com/avalanganki/langanki-capstone/issues/23) is the Claude follow-up. Build after CP-M4 is submitted.
- [ ] **React UI parity, or keep Streamlit:** decide and record it in `docs/decisions/`. If you go React, the remaining US06 pieces are:
  - [ ] Past entries screen (list, open, edit, delete, "(suggested)" marks, "Next night" line, "Evening before" tags)
  - [ ] Nights refresh API route
  - [ ] Oura settings side menu (connect, refresh with "Last updated", disconnect, sign out)
  - [ ] Oura connect, callback, and disconnect API routes. Fix "API logs must not record query strings" (backlog) **before** the callback ships.
  - [ ] Retire Streamlit (`app.py`, its AppTest tests, the dependency, and the CLAUDE.md run table)
- [ ] Render deploy: optional for grading. Decide whether to keep it in scope or mark it cut in the backlog.

### Edge cases (10 pts)
- [ ] Check and test: empty data (no entries, no nights), invalid input (blank answers, bad dates, an over-long tag), and logged-out access (every API route returns 401 without a token, and the UI shows sign-in).

### Runs from the README (10 pts)
- [ ] Do the fresh-clone test again after every big change, and after the D12 breakage board (Tue Dec 1). Fix whatever the classmate hit.

### Meaningful tests (15 pts)
- [ ] Keep `docs/test-plan.md` current as stories are added. Every new acceptance criterion gets a test written from the criterion, not from the code.

### Process (50 pts)
- [ ] **CLAUDE.md:** the tracked file is `CLAUDE.MD` (uppercase). Rename it with `git mv CLAUDE.MD CLAUDE.md` so it is found on case-sensitive systems. Update it to reflect the final stack and run table, and prune rules that are out of date.
- [ ] **Backlog/PRD:** make `docs/backlog.md` match what was built, with cuts marked. Commit each change with a why.
- [ ] **History:** keep committing per story; no squashing or force-pushing. (103 commits since Sep 9 so far, spread across weeks.)
- [ ] **Decisions:** record any architecture change (Streamlit vs React, Render cut, FR-2) in `docs/decisions/`.
- [ ] Optional: drop the `test_entries` table (backlog item).

### Architecture (10 pts) and code quality (5 pts)
- [ ] `docs/03-architecture.md` matches what ships. List the MVP slice under "Scope."
- [ ] No secrets committed. Check the history once before submitting.

### Before you submit (from the CP Final page)
- [ ] `git status` clean, `git push` done
- [ ] README "How to run it" works from a fresh clone in a new folder
- [ ] `.env.example` lists every variable with no values; `.env` is not committed
- [ ] `docs/backlog.md` matches what was built, with cuts marked
- [ ] CLAUDE.md reflects how you work now
- [x] `mafudge` is a collaborator
- [ ] Full commit hash from `git log -1` submitted on Blackboard

### Other dates
- Tue Dec 1: D12 breakage board, then fix that week
- Thu Dec 3: Lab 8, final build studio
- Tue Dec 8: Final exam (EX2)
- Fri Dec 11: CP final + DD recorded demo and reflection (DD requirements not reviewed here)
