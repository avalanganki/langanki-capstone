# CLAUDE.md

## What this is
Patterns: a nightly reflection app for Oura ring users. The app asks short, contextual questions about the day, Claude turns the written answers into tags and produces its own question based on the user's answers, and app code links them to the next night's Oura scores. The goal is to point to specific lifestyle factors (caffeine, late workouts, stress) that may be affecting sleep, HRV, and readiness, in plain language instead of the Oura app's medical jargon.

## Who uses it
- Ava, a self-described biohacker, is the only user this semester (single user, Oura API v2 via OAuth2).
- Multi-user and other wearables are out of scope.

## Stack
Python FastAPI backend, React + TypeScript (Vite) frontend, Supabase (database and login), Oura API v2, Claude API. The API holds every secret; the browser never does; it gets only the Supabase URL and publishable key from `/env.js`. Decided Nov 5, 2026 (`docs/decisions/frontend_decision.md`), replacing Streamlit.

Deployed on Render (issue #30, `docs/deploy.md`): one Docker image runs as two services, `patterns-journal` (https://patterns-journal.onrender.com, Ava's real app) and `patterns-demo` (https://patterns-demo.onrender.com, its own Supabase project with synthetic data only, Oura off). Each serves the API and the built web app from one address. Streamlit (`app.py`) runs locally only until it is retired (`docs/todo.md`).

## Conventions
- Requirements live in /docs (concept brief, PRD, architecture). If a request contradicts them, say so. Don't guess.
- Commit messages must say what was decided, not vague.
- Not medical advice or diagnosis. Never claim a factor causes a score change.
- Any correlation shown must include the number of nights it is based on.
- Question tone is brief and neutral, never judgmental.

## Privacy rules (never break)
- Never send Oura data, or anything derived from it (scores, correlations, trend sentences), to Claude or any AI model. Oura's API agreement Sec. 4(d) forbids it. Claude sees only journal answer text, with no name, email, or account IDs.
- Never log journal text or health values. Logs hold errors and timestamps only.
- Secrets live in `.env` (gitignored) locally and in each Render service's environment live. Oura tokens are never logged or committed.
- No real Oura data or journal entries in the repo, demos, or screenshots. Use the synthetic dataset.
- Oura scopes: `daily` only (add the smallest extra scope only if average HRV needs it). No information deeper than that such as specific information about the sleep score. Never `email` or `personal`.

## Instructions for Claude

1. Project planning goes on the backlog in `docs/backlog.md`, grouped by user story or feature. New issues and bugs start here.
2. `docs/todo.md` holds items moved from the backlog that we are working on NOW. Finish the todos before starting the next backlog item.
3. We don't write code unless there is a GitHub issue for it.
4. Each todo becomes a GitHub issue, with the issue number tracing back to the item.
5. Every issue is well defined so a programmer of moderate ability can complete it trivially.
6. Every issue has Acceptance Criteria and Definition of Done sections, written for a product manager.
7. Label each issue with its backlog version and story, e.g. v1.10.0, US01.
8. Do not wander off task. If you find a bug, feature, or enhancement idea while working, add it to the backlog and label it.
9. Code each issue on a `dev/<issue-number>-<short-name>` branch. When done, merge to `main`.
10. Test what we write, with unit and integration tests. Mock the Oura and Claude APIs in tests.
11. An issue is not done until tests pass, the server runs, and the app runs without error.
12. When closing a GitHub issue, review `docs/todo.md` and move completed items into `docs/xchangelog.md`.
13. Start the next issue from `main` with a clean working directory.

## Running the stubs

| Folder | Install (once) | Start | Test | Port |
|---|---|---|---|---|
| `/` (API + built web app, as graded) | `pip install -r requirements.txt` and `cd web && npm install && npm run build` | `uvicorn api.main:app --port 8000` | `pytest` | 8000 |
| `web/` (live reload) | `npm install` | `npm run dev` (with the API on 8000) | `npm test` | 5173 |
| `/` (older Streamlit, until retired) | `pip install -r requirements.txt` | `streamlit run app.py` | `pytest` | 8501 |

Gotchas on this machine:
- The Oura redirect URI must match the registered one exactly, including the trailing slash: `http://localhost:5173/oura/callback/` (new UI), `https://patterns-journal.onrender.com/oura/callback/` (live), and `http://localhost:8501/callback/` (Streamlit, until retired).
- Oura API calls can be denied without an active Oura membership.
- Render free-tier services sleep when idle, so the first load after a while is slow.
- Check `git status` for `.env` and any exports before every push.
