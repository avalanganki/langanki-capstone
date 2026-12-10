**Technical Architecture**

**Scope**
MVP Slice. Items in the Won't column are not shown


**Stack** (updated Dec 10, 2026; see `docs/decisions/frontend_decision.md` and `docs/deploy.md`)

Choice | Serves | Downsides
React + TypeScript (Vite) | Fr-2 Fr-3 Fr-6 Fr-7 Fr-8 | A second language; more code than Streamlit
FastAPI (Python) | All: holds secrets, reuses the Python modules, serves the built web app | One more piece to deploy
Render, two web services from one Docker image | Live URLs: `patterns-journal` (Ava's real app) and `patterns-demo` (made-up data for graders) | Free tier sleeps when idle, first load takes about a minute
Supabase (database and Auth) | Fr-3 Fr-4 Fr-5, login | Health data and journal text live on a third-party server. Two projects: Ava's and `patterns-demo`
Oura API | Fr-1 | Requires an active membership. Off in the demo copy
Claude API | Fr-2 Fr-4 | Costs money per call. Sees the three base questions and answers, the follow-up, and the tag list only, never Oura data (Oura agreement Sec. 4(d))

Streamlit (`app.py`) still runs locally only, until it is retired (`docs/todo.md`). It is not deployed.

**Deploy** (issue #30, live since Dec 4, 2026)

Service | Address | Data
`patterns-journal` | https://patterns-journal.onrender.com | Ava's Supabase project, her account only, her Oura ring
`patterns-demo` | https://patterns-demo.onrender.com | The `patterns-demo` Supabase project: synthetic data only (`scripts/seed_demo.py`), `PATTERNS_DEMO=true`, Oura off

- One Docker image builds `web/` and runs FastAPI, which serves `/api/...` and the built pages from the same address. No CORS and no separate frontend host.
- Page paths such as `/oura/callback/` and `/patterns` get `index.html`, so the Oura sign-in and reloads work. Unknown `/api/` paths stay a JSON 404.
- Every setting comes from the service's environment on Render. Nothing secret is in the image or the repo.
- The browser gets only the Supabase URL and the publishable key, from `/env.js`. A secret key put there by mistake is dropped.
- The server runs without an access log, so Render's logs hold startup lines and errors only.

**Trace:**

1. Browser: I open the live app on my phone and sign in with Supabase Auth. The page loads `/env.js` for the Supabase URL and publishable key. The browser holds only my Supabase session, no secrets
2. Browser -> API: Each request carries my Supabase access token. The API checks it and allows only my account (`ALLOWED_USER_ID`)
3. Connect Oura: the API gives the page Oura's sign-in address (`daily` scope only). Oura returns me to `/oura/callback/` on the same site, and the page hands the code to the API, which exchanges it. Oura tokens stay in the API and Supabase
4. API -> Oura: On Refresh, the API fetches recent sleep score, readiness, and average HRV and saves them in Supabase
5. API: App code picks tonight's questions: three base questions, plus at most one score question with a plain lead-in when a score was low or great. Nothing is sent to Claude in this step
6. Browser -> API -> Claude: After the base questions, the API may ask Claude for one short, neutral follow-up written only from the three base questions and answers. It fails quietly and never blocks Save
7. Browser -> API -> Claude: When I tap Suggest tags, only my answers, the base questions, the follow-up, and my tag list go to Claude, which returns tags. No Oura data, score question, or lead-in
8. API -> Supabase: The entry and tags are saved. Each entry links to the next night's scores by date when it's read
9. API -> Browser: After Save I land on Patterns. Past entries shows each entry with its sleep card (the night before and that night)
10. API: Trends and tag comparisons on Patterns are computed and worded by app code from templates, each with its number of nights, over the last 14 days ending on the browser's date. Claude is not involved
