# Deploying Patterns (issue #30)

Two web services on Render, built from one Docker image:

| Service | Address | Data |
|---|---|---|
| `patterns-journal` | https://patterns-journal.onrender.com | Ava's real app: her account, her Oura ring |
| `patterns-demo` | https://patterns-demo.onrender.com | The `patterns-demo` Supabase project: made-up data only (#28), Oura off |

The image builds the web app, then runs the API, which also serves the pages. Every setting comes from the service's environment at runtime. Nothing secret is in the image or the repo. The browser gets only the Supabase URL and the publishable key, through `/env.js`.

Render's free services sleep when idle, so the first load after a while takes about a minute.

## One-time setup (Ava)

### 1. Supabase, the `patterns-demo` project
- **Authentication → Users → Add user → Create new user:** a demo login for graders. Tick **Auto Confirm User**. Copy the new user's **UID**.
- **Authentication → Sign In / Providers:** turn **Allow new users to sign up** off.
- **Project Settings → API Keys:** copy the **publishable** key (`sb_publishable_...`).
- Tables and data already exist (migrations 0002 to 0006, then `scripts/seed_demo.py`).

### 2. Supabase, both projects
**Authentication → URL Configuration:** set the **Site URL** to that service's live address, so magic links come back to it:
- Ava's project: `https://patterns-journal.onrender.com`
- The demo project: `https://patterns-demo.onrender.com`

Password sign-in works either way.

### 3. Render
1. Sign in at https://dashboard.render.com, then **New → Blueprint**, and pick this repo. Render reads `render.yaml` and creates both services.
2. Render asks for every value marked `sync: false`. Fill them in from the table below. **Paste secrets only into Render, never into chat, a commit, or a screenshot.**
3. Wait for both deploys to say **Live**. Each build takes a few minutes.

### 4. Oura (developer.ouraring.com)
Open the Patterns app and **add** the redirect URI `https://patterns-journal.onrender.com/oura/callback/`, trailing slash included. Keep the localhost ones for development.

## Environment variables

| Variable | `patterns-journal` | `patterns-demo` | Where it comes from |
|---|---|---|---|
| `SUPABASE_URL` | Ava's project URL | Demo project URL | Supabase → Project Settings → API |
| `SUPABASE_KEY` | Ava's **secret** key | Demo **secret** key | Supabase → Project Settings → API Keys (`sb_secret_...`). Server only. |
| `SUPABASE_PUBLISHABLE_KEY` | Ava's **publishable** key | Demo **publishable** key | Same page (`sb_publishable_...`). Sent to the browser. A secret key here is refused, never sent. |
| `ALLOWED_USER_ID` | Ava's user UID | The demo user's UID | Supabase → Authentication → Users |
| `ANTHROPIC_API_KEY` | Ava's Claude key | Optional: blank turns Suggest tags and the follow-up off | Anthropic Console → API Keys |
| `OURA_CLIENT_ID`, `OURA_CLIENT_SECRET` | From the Oura app | Not set: Oura is off in the demo | developer.ouraring.com |
| `OURA_WEB_REDIRECT_URI` | Set by `render.yaml` | Not set | `https://patterns-journal.onrender.com/oura/callback/` |
| `PATTERNS_DEMO` | Not set | `true`, set by `render.yaml` | Labels data as demo data and turns Oura off |

## Check a deploy
1. Go to `https://<service>.onrender.com/api/health` and expect `{"status":"ok"}`.
2. Open `https://<service>.onrender.com/env.js`. It should show the Supabase URL and the `sb_publishable_` key, and **no `sb_secret_`**.
3. Sign in on a phone. Use Tonight, Past entries, and Patterns.
4. On `patterns-journal`: ☰ → Connect Oura, sign in at Oura, and come back to "Connected to Oura." with a clean address bar.
5. On `patterns-demo`: the scores say "Demo data. Not real Oura data." and the menu says "Oura is off in the demo."
6. Render → the service → **Logs**: only startup lines and errors, never request lines, journal text, or scores. The image runs with `--no-access-log`.

## Before a demo
The made-up data ends on the day it was seeded. The day before a demo, run this from the repo root, with `.env.demo` in place:

```bash
.venv/bin/python scripts/seed_demo.py
```

It rewrites only the demo project, and refuses to run against Ava's.

## Build and run the image locally
```bash
docker build -t patterns:local .
docker run --rm --env-file .env.demo -e PATTERNS_DEMO=true -p 8010:8000 patterns:local
# then open http://localhost:8010/api/health
```

Checked on 2026-12-03:
- The image built.
- `/api/health`, `/`, `/oura/callback/`, `/patterns`, the built JavaScript, and `/env.js` all answered, with no secret in `/env.js`.
- An unknown `/api/` path was a JSON 404, and `/api/me` still needed sign-in.
- There were no `.env` files in the image, and the log held only startup lines.
- Inside the container, the dashboard code read the demo project in demo mode.

That check found one bug: the server runs on UTC, which is already tomorrow on a US evening. The dashboard now ends on the browser's own date (`/api/patterns?to=`).
