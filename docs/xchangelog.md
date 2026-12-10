# Changelog

Completed items moved from `docs/todo.md`.

## v0.1.0

- [x] #1 US00 Foundations: running skeleton. Merged 2026-10-22. Evidence: `docs/features/foundations.md`
- [x] #2 US01 Prototype: apply Oct 1 review notes. Reviewed by Ava and merged 2026-10-22.

## v0.2.0

- [x] #3 US02 Create: save tonight's entry. Merged 2026-11-03. Evidence: `docs/features/entries.md`
- [x] #4 US02 Read: list and open past entries. Merged 2026-11-03. Evidence: `docs/features/entries.md`
- [x] #5 US02 Update: edit answers and tags. Merged 2026-11-03. Evidence: `docs/features/entries.md`
- [x] #6 US02 Delete: remove one entry. Merged 2026-11-03. Evidence: `docs/features/entries.md`. Closes out US02 nightly entries (create, read, update, delete).

## v0.3.0

- [x] #7 US03 Connect: sign in with Oura, store tokens, disconnect. Real sign-in checked by Ava and merged 2026-11-05. Evidence: `docs/features/oura.md`
- [x] #8 US03 Fetch: pull daily sleep score, readiness, and average HRV into `nights`. Merged 2026-11-05. Evidence: `docs/features/oura.md`
- [x] #9 US03 Show: Tonight tab uses stored Oura nights when connected, sample nights otherwise. Merged 2026-11-05. Evidence: `docs/features/oura.md`
- [x] #10 US03 Verify: real Oura checks. Done 2026-11-12: average HRV is present with the `daily` scope, so no extra scope is needed; an expired sign-in renews itself; Disconnect empties `oura_connection`. The live Streamlit check was dropped (no live Streamlit, Ava 2026-11-05). Evidence: `docs/features/oura.md`. Closes out US03 Connect Oura.

## v0.4.0

- [x] #11 US04 Suggest: Claude suggests tags from all answers, reusing known tags. Merged 2026-11-05. Evidence: `docs/features/tags.md`
- [x] #12 US04 Source: remember suggested vs typed tags; suggest on edit. Merged 2026-11-05. Evidence: `docs/features/tags.md`
- [x] #13 US04 Verify: real Claude tag accuracy and cost. 12 of 12 synthetic nights matched, about $0.004 a night, and it works on Streamlit Cloud. Merged 2026-11-05. Evidence: `docs/features/tags.md`. Closes out US04 Claude tags.
- [x] #26 US04 Suggest tags respects tags already added: Claude is told the entry's tags, and code drops near-duplicates ("caffeine" beside "less caffeine"). Found by Ava in the #23 check-in. Merged 2026-12-03 at Ava's request; checked by Ava afterwards the same day. Main after merge: `pytest` 375 passed, `npm test` 112 passed. Evidence: `docs/features/tags.md`
- [x] #32 US04 Tags after the answers change: "Your answers changed. Check your tags." on Tonight and Past entries, and Suggest tags then replaces Claude's earlier tags and keeps typed ones (Ava's "re-suggest replaces"); unchanged answers still only add. Also fixed: a second Suggest no longer saves earlier Claude tags as typed. Found by Ava while testing; checked by Ava on localhost and merged 2026-12-10. `npm test` 137 passed (8 new), `pytest` 445 passed. Evidence: `docs/features/tags.md`

## v0.5.0

- [x] #14 US05 Link: each entry dated D links to the night dated D+1, with scores, "No data", no-ring-data, not-fetched, and connect states; sample nights are never linked. Merged 2026-11-12. Ava checked it connected and disconnected. Evidence: `docs/features/links.md`

## v0.6.0

- [x] #16 US06 Settings: one config module; backend modules no longer import Streamlit. Merged 2026-11-05. Checked locally; the live Streamlit check was dropped (no live Streamlit, Ava decision). Evidence: `docs/features/backend.md`
- [x] #17 US06 API skeleton: FastAPI with Supabase login check for Ava only. Merged 2026-11-05. Evidence: `docs/features/backend.md`
- [x] #18 US06 Frontend skeleton: Vite React app, Patterns theme, Supabase sign-in gated by `/api/me`. Merged 2026-11-12. Ava signed in (by password via #20, Outlook down). Sign-ups off confirmed by Ava 2026-11-12; magic-link retest moved to the backlog. Evidence: `docs/features/frontend.md`
- [x] #19 US06 Entry and tag routes: entries CRUD and Suggest tags in the API, with Streamlit's messages; no journal text in errors or logs. Merged 2026-11-12. Evidence: `docs/features/backend.md`
- [x] #20 US06 Password sign-in: email and password beside the magic link, plus `scripts/set_password.py`; sign-ups still off. Merged 2026-11-12. Ava signed in and checked a wrong password (screenshots waived by Ava). Evidence: `docs/features/frontend.md`
- [x] #21 US06 Tonight screen: last night's rings and HRV, questions one at a time with Back and skip, tag pills, Suggest tags, entry date, and Save through the API. Merged 2026-11-23. Ava did a real check-in and everything worked, including her own Oura nights on the scores card. Her request for a side hamburger menu to resync Oura went to the backlog (Oura settings). Evidence: `docs/features/frontend.md`
- [x] #24 US06 Past entries screen: bottom tab bar (Tonight, Past entries), list newest first with count, open with a sleep card for the night before and that night, answers, "(suggested)" marks, edit and delete with confirm. Merged 2026-12-03 at Ava's request. During review in the running app, Ava asked for both nights and a bigger card, and both were built before the merge. A full AC check-in (AC7 phone width) was not recorded. Evidence: `docs/features/frontend.md`, `docs/features/backend.md`
- [x] #30 US06 Deploy: one Docker image on Render for `patterns-journal` (https://patterns-journal.onrender.com) and `patterns-demo` (https://patterns-demo.onrender.com), created from `render.yaml`; the API serves the web app and `/env.js` (Supabase URL and publishable key only); pinned versions; no request log. Local image check passed (found and fixed the UTC date on the dashboard). Ava did her Render, Supabase, and Oura steps and checked both live sites (2026-12-04: "It's good!"). Evidence: `docs/deploy.md`
- [x] #31 US06 Final submission: README "How to run it" with the guidelines' seven parts; one start command (`uvicorn api.main:app --port 8000` serves the built app); "Try it" runs on made-up demo nights with no Oura ring; `.env.example` lists every setting incl. `PATTERNS_DEMO` with no values (test added); `seed_demo.py` also accepts a `.env` with `PATTERNS_DEMO=true` so a grader loads nights ending today. Fresh clone in a new folder checked by Claude (install, build, start, seed); Ava made a grader login in patterns-demo, set its user ID on Render, and signed in (2026-12-10). Merged 2026-12-10. `pytest` 445 passed, `npm test` 129 passed. Evidence: `docs/test-plan.md`
- [x] #28 US06 Synthetic demo data: `demo_data.py` and `scripts/seed_demo.py` fill only the separate `patterns-demo` project with made-up entries and nights ending the run day (new questions, no excluded topic), refusing anything that could be Ava's; `PATTERNS_DEMO=true` labels scores "Demo data. Not real Oura data." and turns Oura off. Ava created the project and ran the setup SQL; seeded 2026-12-03: 20 entries and 21 nights. Migration 0006 added (grants for newer Supabase projects). Merged 2026-12-03. Main after merge: `pytest` 407 passed, `npm test` 113 passed. Evidence: `docs/features/backend.md`
- [x] #25 US06 Oura settings: Refresh right on Tonight, a ☰ menu on both tabs with refresh, connect or disconnect (with confirm), and sign out; Oura sign-in returns to the new UI; no sample data in the new UI. Merged 2026-12-03 at Ava's request. Ava's check with her own ring, including the Oura setup step for the new return address, came after the merge: checked by Ava 2026-12-03 ("25, 26, 27 ready"). Render names chosen: `patterns-journal` and `patterns-demo`. Main after merge: `pytest` 307 passed, `npm test` 91 passed. Evidence: `docs/features/frontend.md`, `docs/features/backend.md`
- [x] #35 US06 Sign-in setup message names `.env` and the README instead of `web/.env.local`, which only live-reload development uses. Fixed before submitting at Ava's request, merged 2026-12-10. `npm test` 143 passed (1 new). Evidence: `docs/features/frontend.md`
- [x] #36 US06 `.dockerignore` leaves out `.env` files in every folder, so a local Docker build no longer copies `web/.env.local`; confirmed with a throwaway build. Fixed before submitting at Ava's request, merged 2026-12-10. `pytest` 460 passed. Evidence: `docs/features/backend.md`

## v0.7.0

- [x] #22 US07 Score questions: one extra question with a plain lead-in when readiness or sleep was under 70 or 85+, picked by app code and never sent to Claude; the entry date moved above the questions. Merged 2026-12-03 at Ava's request. Ava's real check-in and her approval of the four wordings were not recorded before the merge, so they're still open (backlog: "Check #22 score questions in a real check-in"). Fixed while building: Streamlit's edit save dropped `kind` and `lead_in`, and the web tests had been passing on the fallback questions. Evidence: `docs/features/frontend.md`, `docs/features/backend.md`

- [x] #23 US07 Claude follow-up: one short neutral follow-up after the usual questions, written from the 3 base answers only, or none; optional, never blocks Save; Suggest tags may use it. Merged 2026-12-03. Ava did a real check-in ("Worked well!", "I liked the follow ups"). Real-Claude check: 5 of 5 synthetic nights got a sensible follow-up at $0.0027 a night. Main after merge: `pytest` 361 passed, `npm test` 102 passed. Evidence: `docs/features/frontend.md`, `docs/features/backend.md`, `docs/features/tags.md`. Closes out US07 with #22.

- [x] #27 US07 New nightly questions and no alcohol: "How was your energy today?", "Did you have caffeine today? When?", "What did you do in the last hour before bed?"; old entries keep their wording and still work; alcohol removed from seed tags, prompt, synthetic data, and the PRD. Merged 2026-12-03 at Ava's request; checked by Ava afterwards the same day. Real-Claude tag check: 12 of 12 at $0.0036 a night. Main after merge: `pytest` 384 passed, `npm test` 112 passed. Evidence: `docs/features/tags.md`

Combined `main` after both merges: `pytest` 280 passed, `npm test` 75 passed, build and lint clean.

## v0.8.0

- [x] #29 US08 Patterns dashboard: a third tab with the last 14 nights of sleep score, readiness, and HRV, the tags from the evening before each, tag cards comparing nights after a tag with other nights (every number with its night count), a night-by-night table, and the not-medical-advice note; saving on Tonight opens it. Colors checked with the dataviz validator; rendered and looked at at 360px. Merged 2026-12-03 at Ava's request. Main after merge: `pytest` 423 passed, `npm test` 126 passed. Evidence: `docs/features/frontend.md`, `docs/features/backend.md`
- [x] #33 US08 Tag statistics: Welch's t-test per tag and score over every stored night, 5 or more nights a side, Holm-adjusted; tag cards say "unlikely to be chance alone", "could be chance", or "too few nights to test" with p and both counts, plus a caption with the span. Plain-Python p-value matches SciPy. Merged 2026-12-10 at Ava's request before her check (her own data has too few tagged nights); the check moves to the live demo (backlog). `pytest` 460 passed (15 new), `npm test` 141 passed (4 new). Evidence: `docs/features/backend.md`, `docs/features/frontend.md`
- [x] #34 US08 Tag results in pictures and plain words: "What stands out" cards for clear findings with a dot chart of every night and "about 1 time in N" instead of p; one overview chart per score with clear tags bright; unclear and untested tags in two short lines; the method in a closed section; no "could be chance" or p text. Back by Ava's request after the #33 check. Merged 2026-12-10 and checked by Ava on the live demo the same day. `npm test` 142 passed, `pytest` 460 passed. Evidence: `docs/features/frontend.md`
