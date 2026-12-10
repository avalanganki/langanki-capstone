# Backlog

Grouped by user story. New issues and bugs start here. Items move to `docs/todo.md` when work begins.

## v0.1.0

### US00 Foundations: running skeleton
As the developer, I want a Streamlit app that starts cleanly and shows sample nights, so every later story has something working to build on.

Status: done, issue #1 (see `docs/xchangelog.md`)

### US01 Prototype: apply Oct 1 review notes
As Ava, I want the prototype to reflect my Oct 1 review notes (`docs/notes.md`), so later UI work builds on the right design.

Status: done, issue #2 (see `docs/xchangelog.md`)

## v0.2.0

### US02 Nightly entries: create, read, update, delete
As Ava, I want to save each night's answers as a dated entry with tags, look back at past entries, fix mistakes, and remove an entry I made by mistake, so my log is complete and accurate before it gets linked to Oura scores. Source: `D08.md`. Covers PRD FR-3, FR-8, and single-entry delete from FR-11.

Decisions: entries live in a Supabase `entries` table. Tags are typed by Ava (comma-separated) until Claude extraction (FR-4) is built. The night's questions are 3 fixed, neutral questions until Claude question generation (FR-2) is built. One entry per date.

- Create: answer the night's questions and submit; the app saves a dated entry with the free text and its tags. Issue #3, done, see `docs/xchangelog.md`.
- Read: see a list of past entries by date, and open one to see the answers and tags. Issue #4, done, see `docs/xchangelog.md`.
- Update: fix a wrong tag or edit an answer on a saved entry. Issue #5, done, see `docs/xchangelog.md`.
- Delete: remove one entry made by mistake. Issue #6, done, see `docs/xchangelog.md`.

## v0.3.0

### US03 Connect Oura: sign in and fetch daily summaries
As Ava, I want to connect my Oura account once and have Patterns pull my daily sleep score, readiness, and average HRV, so my entries can later be linked to real scores instead of sample data. Source: PRD FR-1. Registration values: `docs/oura-app-registration.md`.

Decisions (2026-11-03): Oura data is never sent to Claude or any AI model (Oura API and MCP Agreement Sec. 4(d)); PRD v1.2, architecture, and CLAUDE.md updated to match. Oura's MCP Server was ruled out (no public Oura server found, and MCP data can't be stored). Scope `daily` only. Until Oura approves the app, the Oura client ID and secret are blank placeholders: the app shows "Waiting for Oura app approval" and keeps using the synthetic sample nights, and all tests mock Oura. Checks that need the real API are marked "after approval".

- Connect: OAuth sign-in (PKCE, state), callback at `/callback/`, tokens stored in Supabase, disconnect and revoke. Issue #7, done, see `docs/xchangelog.md`.
- Fetch: pull daily sleep score, readiness, and average HRV for a date range into a `nights` table, refreshing tokens as needed. Issue #8, done, see `docs/xchangelog.md`.
- Show: the Tonight tab shows stored Oura nights when connected and sample nights otherwise, labeled, with the night count. Issue #9, done, see `docs/xchangelog.md`.
- Verify: after Oura approves the app, run the real connect, fetch, show, refresh, and disconnect checks; confirm average HRV works with `daily`; add the Streamlit Cloud redirect URI. Issue #10, see `docs/todo.md`.

## v0.4.0

### US04 Claude tags: suggest tags from answers
As Ava, I want Patterns to suggest tags from my written answers, which I check before saving, so tagging is quick and consistent enough to compare against my Oura nights later. Source: PRD FR-4 (and FR-8 for editing).

Decisions (2026-11-05): Ava chose tags before score-aware questions (FR-2). Claude suggests and Ava saves, per the privacy policy ("may be sent to ... suggest tags"). Tags are open, not a fixed list. Ava's idea: Claude gets the known tags (a seed list plus every tag already saved) and must reuse one whenever the meaning matches ("drained" means `low energy`). It creates a new 1 to 3 word tag only when nothing fits, and new tags are flagged so Ava can swap in an existing one. Tags come from every prompt, including energy and wind-down. Claude gets each answer with its neutral question, because "around 3" means nothing without the question, plus the known-tag list. It never gets score-aware lead-ins, Oura data, name, email, or IDs. "Not mentioned" is never tagged as "none" (from the backlog item "Off-topic answers"). Model `claude-opus-5-5` at low effort, in one constant. A privacy line under the form covers PRD 10.2's disclosure.

- Suggest: "Suggest tags" button on Tonight. Claude reuses known tags, new tags are flagged, the output is structured, a privacy caption sits under the form, and errors fall back to typing. Issue #11, done, see `docs/xchangelog.md`.
- Source: store which tags Claude suggested vs. Ava typed, mark them in Past entries, and Suggest on edit. Issue #12, done, see `docs/xchangelog.md`.
- Verify: 12 synthetic nights against real Claude, including variant merging and a question-dependent answer (at least 10 match), cost under one cent a night, and the Streamlit Cloud secret. Issue #13, done, see `docs/xchangelog.md`.

### Tags go stale when answers are edited
Found by Ava while testing, 2026-12-10. If she edits an answer (for example removes "a lot of caffeine"), the tag Claude suggested from it stays, because Suggest tags only ever adds tags (`mergeTags`). Decided by Ava 2026-12-10 ("re-suggest replaces"): when an answer changes, show "Your answers changed. Check your tags." Pressing Suggest tags then replaces the tags Claude suggested before and keeps the ones Ava typed herself (`suggested_tags`, #12). Applies on Tonight (after Back) and in Past entries. Labels: v0.4.0, US04.

## v0.5.0

### US05 Link entries to the next night
As Ava, I want each evening entry linked to the following night's Oura scores, and the tags from the evening before shown beside each night, so I can see how the night went after the day I described. Trends (FR-6/7) build on this. Source: PRD FR-5.

Decisions (2026-11-05): Oura's `day` is the date sleep ended, so the entry dated D links to the night dated D + 1. The link is worked out by date each time, never stored, so it stays right after a re-fetch, an edit, or a delete. Three honest states when there's no night: "No ring data for this night" (fetched, but Oura had nothing), "Not fetched from Oura yet", and "Connect Oura..." when not connected. Sample nights are never linked to real entries. App code only; nothing goes to Claude.

- Link: a "Next night" line on each past entry, with linked, no-ring-data, not-fetched, and not-connected states, and a linked-night count for trends. Issue #14, done, see `docs/xchangelog.md`.
- Evening before: an "Evening before" tags column beside each night, never on sample nights. Issue #15 closed 2026-11-05 as folded into US06: built in the new UI instead of Streamlit.

## v0.6.0

### US06 New UI: React frontend and FastAPI backend
As Ava, I want Patterns to look and feel like the Patterns design on my phone (night-sky Tonight screen, score rings, tag chips, cream Insights cards), so the nightly check-in is pleasant enough to do every night. Source: `docs/decisions/frontend_decision.md` (Nov 5, 2026), `docs/design/themes.md`, `docs/design/wireframes/prototype.html`.

Decisions (2026-11-05): Ava chose option B, a separate frontend. React + TypeScript (Vite) talks to a FastAPI backend that reuses the Python modules and holds every secret. Login is Supabase Auth, limited to Ava's account. Streamlit stays until the new UI matches it, then is removed. The prototype is corrected for the project rules: no causal follow-up, no screen-time question, the tag reuse rule, and a night count on every card. Fallback: if it isn't at parity by Nov 19, keep Streamlit for the demo. Decided 2026-11-05: Streamlit is no longer deployed live. It runs locally only until the new UI replaces it; the first live URL is the Render deploy.

Decisions (2026-12-03, Ava): finish the new UI and deploy it as a real app before the Dec 11 Capstone, so nobody needs a local install or a Supabase key.
- **Two deploys.** Ava's real app on Render (only her account, her real Oura data) and a separate demo copy on its own Render service and its own Supabase project, holding only synthetic data, for graders and classmates. No multi-user code is needed, and Ava's data stays private. Multi-user stays out of scope (PRD).
- **No sample data in the normal flow.** When Oura isn't connected, the app says "Connect your Oura ring" instead of showing sample nights. The synthetic dataset is used only in the demo deploy, seeded into its database (CLAUDE.md: demos use synthetic data, never real data).
- **Order:** Past entries screen, Oura settings (connect, refresh, disconnect, sample data removed), the Patterns dashboard tab (US08), deploy both copies, retire Streamlit. If time runs short before Dec 11, the dashboard shrinks to one table.

Planned pieces (each becomes an issue when moved to `docs/todo.md`):
- Settings (issue #16, done, see `docs/xchangelog.md`): one `config.py` reads `.env` and environment variables for the Supabase, Oura, and Claude settings. It replaces the `st.secrets` fallbacks in `db.py`, `oura.py`, and `tagger.py`, so the modules no longer import Streamlit.
- API skeleton (issue #17, done, see `docs/xchangelog.md`): FastAPI app, Supabase access-token check that allows only Ava's account, health route, and pytest with FastAPI's test client.
- API routes: entries (create, list, get, update, delete) and Suggest tags are issue #19 (see `docs/todo.md`); then nights refresh (display is in #21), entry links, and Oura connect, callback, and disconnect.
- Frontend skeleton (issue #18, see `docs/todo.md`; magic-link sign-in chosen by Ava 2026-11-05, sign-ups off; also creates Ava's Supabase Auth user and sets `ALLOWED_USER_ID`): Vite + React + TypeScript, theme tokens from `themes.md` (night and cream palettes, Fraunces and Nunito Sans), Supabase sign-in, an API client, and Vitest.
- Password sign-in (issue #20, see `docs/todo.md`; added by Ava 2026-11-12 because Outlook was down and the magic link couldn't arrive): email and password beside the magic link, sign-ups still off, plus `scripts/set_password.py` to set the password without email.
- Tonight screen (issue #21, done, see `docs/xchangelog.md`; includes the read-only `GET /api/nights` route, questions one at a time): night-sky header, score rings (sample nights labeled as sample), the three questions, Suggest tags with "New tags" and the privacy line, tag chips, and Save.
- Past entries screen (issue #24, done, see `docs/xchangelog.md`): list, open, edit, delete, "(suggested)" marks, and a sleep card with the night before and that night. The "Evening before" tags beside each night (#15) are left for the Patterns dashboard.
- Oura settings (issue #25, done, see `docs/xchangelog.md`): connect, refresh with "Last updated", and disconnect. Ava confirmed 2026-12-03 (during #24): there must be a way to update the Oura data from the Tonight page itself. Ava asked 2026-11-17, during the #21 check-in, for a hamburger menu at the side of the Tonight screen to resync Oura data (the scores card showed her real but old nights, because the new UI has no refresh yet). The menu opens a side panel with "Refresh Oura data" and "Last updated", and is the home for connect, disconnect, and sign out. Needs the nights refresh API route (see API routes above).
- Deploy: one Render web service per copy (confirmed by Ava 2026-11-05; second copy for the demo decided 2026-12-03), each serving the API and the built frontend, with secrets in its environment. The real copy registers its live Oura redirect URI: set `OURA_WEB_REDIRECT_URI` on Render to `https://patterns-journal.onrender.com/oura/callback/` (added in #25; localhost is only the development default), add that exact URI to the Oura app beside the localhost one, and make the service serve `index.html` for `/oura/callback/` so the sign-in can finish. One service serves both the API and the frontend, so no extra CORS origin is needed. The demo copy uses its own Supabase project (`patterns-demo`, created and seeded 2026-12-03 by #28: migrations 0002 to 0006, then `scripts/seed_demo.py`) and sets `PATTERNS_DEMO=true`, with a demo login for graders. Any new Supabase project needs migration 0006 (grants for the app's secret key). Service names chosen 2026-12-03 (Ava): **`patterns-journal`** (real app, `https://patterns-journal.onrender.com`) and **`patterns-demo`** (synthetic-data demo, `https://patterns-demo.onrender.com`). Both were free on 2026-12-03 (`patterns` is taken by a suspended service); a name is only held once the service is created on Render. Open question for the issue: whether the demo shows Oura connect at all (if it does, it also needs `https://patterns-demo.onrender.com/oura/callback/` registered with Oura).
- ~~Retire Streamlit~~ **Cut for the Dec 11 submission (2026-12-10, Ava).** The new UI is the graded and deployed app, and the README runs it; removing `app.py`, its AppTest tests, and the dependency the night before the deadline risks breaking a working clone for no grading gain. Streamlit stays as the "Older version" in the README. Pick up after the course if the project continues.
- Insights screen: now the Patterns dashboard tab, US08.

### Final submission: README "How to run it" and `.env.example`
From the CP final submission guidelines (read 2026-12-10, due Dec 11 11:59pm): the professor clones the repo, runs `cp .env.example .env`, and follows the README and nothing else. The README needs a "How to run it" section near the top with: What it is, You need, Get the code and install, Secrets, Start it, Try it, Run the tests. `.env.example` must list every variable the app reads, with no values. Decided by Ava 2026-12-10: the "Try it" line says the app runs on made-up demo nights with no Oura ring needed; the professor uses the `patterns-demo` Supabase project and demo login, sent by Ava in the Blackboard submission, never in the repo. Add `PATTERNS_DEMO` to `.env.example`. Closes "Treat `.env.example` placeholders as unset" (values become blank) and the README part of "Let testers use the shared Supabase project". Labels: v0.6.0, US06.

## v0.7.0

### US07 Score-aware questions and Claude follow-up
As Ava, I want an extra question on nights when my scores were low or great, and one short follow-up based on what I wrote, so my check-in fits the day instead of always asking the same three things. Source: PRD FR-2 (Must) and section 7.

Why now (2026-11-28): FR-2 was put off three times: 3 fixed questions "until FR-2" in US02, the rewrite to app code after the Oura Sec. 4(d) decision, then tags first in US04. It never became a story. Found while reviewing CP-M4 (`CP-M4.md`).

Decisions (2026-11-28, Ava): Both pieces are wanted, not one or the other. App code picks at most one score question from a fixed set: low is under 70, great is 85 or higher, HRV is not a trigger, and only real Oura nights count. The score question, its lead-in, and its answer never go to Claude, because a question that only appears on certain nights reveals Oura-derived information. Claude may add one follow-up written only from the 3 base questions and answers, or none, and it fails quietly. Built in the React UI; Streamlit only has to keep opening those entries.

- Score questions: one extra question with a plain lead-in on low or great nights; the entry date moves above the questions. Issue #22, done, see `docs/xchangelog.md`.
- Follow-up: one short neutral Claude follow-up from the base answers, never about screen use. Issue #23. Parked 2026-12-03 (Ava) until after the Dec 11 Capstone, then put back the same day (Ava): it comes right after #25 Oura settings, see `docs/todo.md`.

## v0.8.0

### US08 Patterns dashboard
As Ava, I want a Patterns tab that shows my Oura scores next to my tags, so I can see which habits line up with better or worse nights without reading each entry. Source: PRD FR-6 (Should) and FR-7 (Should).

Decisions (2026-12-03, Ava): a separate tab beside Tonight and Past entries, in the new UI only. Later the same day: it shows trend metrics over the last 14 days, including tags, and after saving on Tonight the app goes straight to it. Past entries stays as it is.

Rules it must follow (CLAUDE.md, PRD):
- App code computes every number. Nothing on this tab, and nothing derived from scores, ever goes to Claude (Oura API agreement Sec. 4(d)).
- Every number shows how many nights it's based on.
- Wording is from fixed templates and never says a habit causes a score, e.g. "Nights after late caffeine: average sleep score 71 (6 nights). Other nights: 80 (18 nights)."
- Each entry pairs with the next night (`links.py`). Nights with no ring data are left out, and out of the count.
- Not medical advice: the tab carries the same "possible patterns, never causes" note as the README.

Planned pieces (each becomes an issue when moved to `docs/todo.md`):
- Tag cards: for each tag, the next night's average sleep score, readiness, and HRV on tagged nights vs. other nights, each with its night count. A minimum night count before a card shows (to decide in the issue).
- Trend chart: sleep score and readiness over time, with tagged nights marked.
- Related: "Merge old tags saved under different names" and "Off-topic answers" (Unscheduled) affect the counts; decide in the issue whether either comes first.

Decisions (2026-12-10, Ava), after testing the live dashboard ("visually unappealing"; wants nights with a tag vs without shown as visuals, and a statistical check):
- **Visual: C + A** from the mockups (https://claude.ai/artifact/4GrfBnkaGMUBNXu92Fxcfh, made-up data). C: every tag in one sleep-score chart, a with-tag dot and a without dot joined by a line, sorted, each row with both night counts and the test result. Tapping a tag opens A: each night as a dot in two rows (with / without), with both averages, for sleep score, readiness, and HRV. Replaces the text-only tag cards.
- **Statistics: Welch's t-test with guard rails.** Only when each group has 5 or more nights. Worded "Unlikely to be chance alone (p = 0.02)" or "Could be chance (p = 0.21)", never "significant", "proves", or "causes". p-values adjusted for testing several tags at once (Holm). The test uses all stored nights with an entry the evening before, not only the 14-day window, and says how many nights. App code computes it; nothing goes to Claude.

Planned pieces (2026-12-10):
- Tag statistics: Welch's t-test and Holm adjustment in `patterns.py`, returned by `GET /api/patterns`. Issue #33, done, see `docs/xchangelog.md`. Labels: v0.8.0, US08.
- Tag comparison visuals: chart C and dot strips (A) with the results in plain words. Cut earlier on 2026-12-10, then **back the same day by Ava's request** after checking #33 on the live demo: the "could be chance" lines and bare p-values were unreadable. Issue #34, see `docs/todo.md`. Labels: v0.8.0, US08.

## Unscheduled

### Retest magic-link sign-in
Found while closing US06 Frontend skeleton (#18), 2026-11-12. Outlook was down, so Ava signed in by password (#20) and the magic-link email was never received end to end. Its code is covered by tests. Once email works, send a link from http://localhost:5173, open it, and confirm the Tonight header with "Signed in." Record the result in `docs/features/frontend.md`. Labels: v0.6.0, US06.

### Setup message names a dev-only file on the live sites
**Done:** merged 2026-12-10. **Scheduled 2026-12-10 as #35** (Ava: fix before submitting).
Found while updating `docs/features/frontend.md` for the Render deploy (#30), 2026-12-10. If the Supabase settings are missing, the app says "Sign-in isn't set up yet. Add the Supabase settings to web/.env.local." (`NOT_SET_UP` in `web/src/App.tsx`). On Render the settings come from `/env.js` and the service's environment, so that advice is wrong there. Reword it to work in both places, for example "Sign-in isn't set up yet." with the fix in `docs/deploy.md`. Labels: v0.6.0, US06.

### `.dockerignore` misses `web/.env.local`
**Done:** merged 2026-12-10. **Scheduled 2026-12-10 as #36** (Ava: fix before submitting).
Found while updating the PRD for the Render deploy (#30), 2026-12-10. `.dockerignore`'s `.env` and `.env.*` lines only match files at the repo root, so a local `docker build` copies `web/.env.local` into the build stage, and Vite can bake its values into the bundle. That file holds only the Supabase URL and publishable key (no secret), `/env.js` overrides them at runtime, and Render builds from Git where the file doesn't exist, so the live sites are not affected. Add `**/.env` and `**/.env.*` (keeping `.env.example` out of the image is fine) and extend `test_deploy.py` to check it. Labels: v0.6.0, US06.

### Sign-ups are on in Ava's Supabase project
Found while helping Ava sign in for the #32 check, 2026-12-10: her project's auth settings report `disable_signup: false`, though the #18 setup turned "Allow new users to sign up" off. Nobody else can use Patterns (the API allows only `ALLOWED_USER_ID`, and the web app signs in with `shouldCreateUser: false`), but anyone could create an account in the project. Turn it off again in Supabase → Authentication → Sign In / Providers, and check the demo project too. Labels: v0.6.0, US06.

### Check #33 tag statistics on the live demo
**Done 2026-12-10:** Ava checked on the live demo; the result lines it describes were replaced by #34's pictures and plain words, which she checked and approved there.
Merged 2026-12-10 at Ava's request before her check: her own account has too few tagged nights to show results. On https://patterns-demo.onrender.com, open Patterns and check that each tag card has a result line per score with p and both counts, a tag with few nights says "too few nights to test" with no p, and the caption names the nights and dates back past 14 days. Record it in `docs/features/frontend.md`. Labels: v0.8.0, US08.

### Question generation: don't ask about screen use
Scheduled in US07 Follow-up, issue #23 (2026-11-28). **Built in #23 (2026-12-03):** the follow-up prompt forbids screens, phones, and screen time, and code drops any follow-up that mentions them.
Found in `docs/notes.md` (Oct 1, item 3). Ava answers on a screen, so a question like "what time did you stop looking at screens?" doesn't work. The Claude prompt for nightly questions should steer away from screen-time questions. Pick up with the question-generation story (FR-2).

### Drop the `test_entries` hello-world table
Found while planning US02. `supabase/migrations/0001_test_entries.sql` is left over from the Supabase hello-world and the app no longer uses it. Add a migration that drops it once `entries` is live.

### Off-topic answers: "not mentioned" is not "none"
Found testing US02 Create (answering the caffeine question with only food). The entry saves as-is, which is right, but a missing `caffeine` tag would later read as "no caffeine" in trends. When tag extraction (FR-4) and trends (FR-6/7) are built, treat a night with no caffeine tag as unknown, not zero, unless the answer says none. Possibly a short neutral follow-up when an answer doesn't address its question.

### Nights with no ring data
Scheduled as US05 Link, issue #14 (the entry view); excluding these nights from correlations is part of FR-7. Found testing US02 Read. If the ring wasn't worn, Oura has no sleep score for that night. When Oura linking (FR-5) is built, the entry should still open and show "No ring data for this night" instead of blanks or zeros, and that night is left out of any correlation (and out of its night count).

### Tag source: typed vs found in answers
Done in US04 Source, issue #12 (see `docs/xchangelog.md`). Found testing US02 Update. Ava can add tags that aren't in her answers, which is allowed (she knows things she didn't write). Once Claude extracts tags (FR-4), record whether each tag was typed by Ava or found by Claude, so an edit never gets silently overwritten by re-extraction.

### Delete a range of entries (e.g. a week)
Found testing US02 Delete. #6 deletes one entry at a time; there is no bulk delete. FR-11 asks for single-entry and delete-all only. If a range delete is wanted, it needs its own confirm step. Trends and correlations must be computed from whatever entries remain and the "based on N nights" count must drop to match; deleted nights show as gaps, never filled in.

### Journal answers that mention Oura scores
Found with the decision above. If Ava types her readiness or sleep score into an answer, that text would reach Claude. When tag extraction (FR-4) is built, decide whether to strip numbers that look like scores before sending, or just note it in the privacy policy.

### Python 3.10+ for the Anthropic SDK 1.x
Found planning US04. The venv runs Python 3.9.6, so `pip` installs the last 0.x `anthropic` SDK; 1.x needs Python 3.10+. Upgrade the local venv and pin the Streamlit Cloud Python version, then move to `anthropic` 1.x.

### Claude follow-up questions
Decided yes by Ava 2026-11-28; scheduled as US07 Follow-up, issue #23. **Built in #23 (2026-12-03).**
Found planning US04. PRD section 7 says Claude *may* add a follow-up based only on written answers; the architecture doc gives Claude only tag extraction. Ava to decide whether follow-ups are wanted before FR-2 work.

### Tag consolidation and tonight's tags on Patterns
**Cut for the Dec 11 submission (2026-12-10, Ava).** Moved back from `docs/todo.md`. Found by Ava 2026-12-04 on the live app: the tag she had just saved didn't show on Patterns (it pairs with tonight's sleep, which Oura doesn't have yet), and "read" and "reading" should be one tag. Ava chose "dashboard + new tags": the dashboard groups variants, and a tag added from now on switches to the existing spelling as it's added. Old entries keep their spelling but group on the dashboard. Patterns also shows "Tonight: …" right after saving. Cut because the tag reuse rule (#11) and the near-duplicate filter (#26) already limit new variants, and grouping old ones touches every count on the dashboard the night before the deadline. Labels: v0.8.0, US08, US04.

### Merge old tags saved under different names
Found planning US04. Tag reuse only applies to new suggestions. Entries saved before it (or with typed variants) can hold `tired` and `low energy` as separate tags, which splits trend counts. Add a "merge tag A into B" action that rewrites past entries after a confirm step. Pick up before trends (FR-6/7).

### Score-aware questions: keep the lead-in separate from the question
Scheduled in US07 Score questions, issue #22 (2026-11-28). Each pair stores `lead_in` and `kind`, and score pairs never go to Claude.
Found planning US04. When FR-2 adds lead-ins like "Your readiness was low this morning.", store the lead-in apart from the neutral question in each entry's answers. Claude tag suggestions send the neutral question only, and `tagger.build_prompt` refuses any question not in the fixed set.


### Fetch nights older than the 14-day window
Found planning US05. "Refresh Oura data" pulls the last 14 days, so entries from before the first refresh show "Not fetched from Oura yet." Add a one-time backfill (or a refresh range that reaches the oldest entry) so every entry can link. Watch the Oura rate limit.

### Draft a request to Oura about AI use of score data
Found 2026-11-05 (Ava asked whether Claude could see scores). Sec. 4(d) of the Oura API agreement forbids giving Oura API data to AI models, including typed-in copies within this app. If Claude wording of insights is ever wanted, email Oura's API team for written permission first. Also save the exact Sec. 4(d) text in `docs/research/` so the rule rests on its actual wording. No change to the rule until Oura answers in writing.

### API logs must not record query strings
Found building #17. uvicorn's access log writes each request's full path, including the query string. When the Oura callback moves to the API (`/callback/?code=...&state=...`), the authorization code would land in the log. Before that route ships, turn off uvicorn's access log or log only method, path without query, and status. CLAUDE.md: logs hold errors and timestamps only.

### Pin dependency versions for a clean clone
Found writing the README for CP-M4 (2026-11-28). `requirements.txt` has no versions, so a grader on Python 3.10+ gets `anthropic` 1.x and newer Streamlit, Supabase, and FastAPI than the ones tested here (anthropic 0.125.0, streamlit 1.50.0, supabase 2.32.0, fastapi 0.128.8, uvicorn 0.39.0, pydantic 2.13.5 on Python 3.9.6). Pin the tested versions, or test on 3.12 and pin those, before the Dec 11 submission. Related: "Python 3.10+ for the Anthropic SDK 1.x". Labels: v0.6.0, US06.

### Streamlit has no sign-in
Found writing the README for CP-M4 (2026-11-28). The final rubric's edge-case row checks for "logged-out access". The new UI is gated by Supabase sign-in and `ALLOWED_USER_ID`, but `app.py` opens for anyone who can reach port 8501. That's fine while it runs only on localhost, but it matters if Streamlit is the demo path for the final. Either retire Streamlit (US06), or state in the README and test plan that it's local-only by design. Labels: v0.6.0, US06.

### Treat `.env.example` placeholders as unset
Found writing D12 run instructions (2026-12-01). `.env.example` now uses `YOUR_..._HERE` placeholders, but `config.get` returns any non-empty value, so `tagger.is_configured()` and `oura.is_configured()` count a leftover placeholder as a real key. Suggest tags or Connect Oura then shows up and fails. The README currently tells people to blank skipped keys. Fix: have `config.get` return `""` for values matching `YOUR_*_HERE`, with a unit test. Labels: v0.6.0, US06.

### Let testers use the shared Supabase project
Raised for D12 (2026-12-01). The README now tells testers to get Supabase keys and a login from Ava instead of making their own project. That conflicts with the PRD's single-user scope note: `ALLOWED_USER_ID` allows one account, and the Streamlit app uses the secret key with no sign-in, so a tester would see every saved entry. Decide how testers get access (a separate demo project with synthetic data only, or multiple allowed users) and update the PRD scope note. Ava owns this. Labels: v0.6.0, US06. **Decided 2026-12-03 (Ava): a separate demo deploy with its own Supabase project and synthetic data (US06 decisions). The README's "Ask Ava for keys" step goes away once the demo URL exists.**

### App test can time out on a fresh clone's first run
Found in the D12 fresh-clone test (2026-12-03). In a brand-new venv, the first `pytest` run had 1 failure (`test_app_shows_title_and_sample_nights`, RuntimeError from Streamlit's AppTest), with 219 passed in 29s. The same test passed alone, and a second full run passed 220/220 in 5.5s. Likely the first cold import (compiling packages) went past the 30s AppTest timeout in `tests/test_app.py` `run_app()`. A grader on a fresh clone could see this. Fix: raise the timeout or warm the import once before the app tests. Labels: v0.6.0, US06.

### Tonight: reuse TagEditor
Found building #24 (2026-12-03). Past entries' edit form uses a new `web/src/screens/TagEditor.tsx` for the tag pills and "Add a tag". Tonight still has its own copy of the same markup. It wasn't switched in #24 to avoid a merge conflict with #22, which also changes `Tonight.tsx`. After #22 merges, make Tonight use `TagEditor`, keeping its tests passing unchanged. Labels: v0.6.0, US06.

### Check #22 score questions in a real check-in
Left open when #22 was merged at Ava's request (2026-12-03). Do one real check-in on a morning whose readiness or sleep was under 70 or 85+. Check that the lead-in and extra question show, that a mid-range date shows only the usual 3, and that changing the date keeps the answers. Then approve or change the four wordings in `questions.py`. No screenshots of real data. Labels: v0.7.0, US07.

### Suggest tags respects tags already added
Found by Ava in the #23 check-in (2026-12-03). She typed "less caffeine", and Suggest tags then added "caffeine". Claude sees the known tags but not the tags already on tonight's entry, and the merge only skips exact matches. Fix: send the entry's current tags with the request, add a prompt rule not to suggest a tag that means the same as one already added, and drop a suggestion in code when it is contained in, or contains, an added tag. Labels: v0.4.0, US04, bug. See `docs/todo.md`.

### Refresh the nightly questions for demo users
Decided by Ava 2026-12-03: the 3 base questions become "How was your energy today?", "Did you have caffeine today? When?", and "What did you do in the last hour before bed?". Same topics, broader, so they fit anyone in a demo while keeping the energy, caffeine, and evening signals the dashboard needs. No alcohol anywhere in the project: remove "alcohol" and "no alcohol" from the seed tags and the synthetic fixtures. The old wording stays accepted for old entries (edit, Suggest tags, follow-up), so nothing saved breaks. Labels: v0.7.0, US07. See `docs/todo.md`.

### Synthetic demo data in the patterns-demo project
Decided by Ava 2026-12-03: a seed script fills the separate `patterns-demo` Supabase project with made-up entries (new questions, no alcohol) and made-up Oura nights, so graders see realistic data and none of Ava's. Ava's own project and test entries are left alone. Comes after the question refresh. Labels: v0.6.0, US06. See `docs/todo.md`.
