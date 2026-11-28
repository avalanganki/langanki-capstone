# Patterns

Patterns is a nightly check-in for Oura ring users. It asks a few short questions about your day, uses Claude to suggest tags from your answers, and lines each entry up with the next night's Oura sleep score, readiness, and HRV, so you can spot habits that may affect your sleep.

Patterns is not medical advice. It shows possible patterns, never causes, and each one comes with the number of nights it's based on.

## How to run it

The app has two front ends that share the same Python code and Supabase database:

| | What it covers | Ports |
|---|---|---|
| **Streamlit app** (`app.py`) | The full check-in: questions, Suggest tags, save, Past entries (view, edit, delete), the "Next night" Oura link, and Connect Oura. | 8501 |
| **New UI** (FastAPI `api/` + React `web/`) | The Tonight screen (questions, Suggest tags, save) behind a sign-in. Past entries and Oura settings are still being moved over. | 8000 + 5173 |

To see everything working end to end, start with the Streamlit app.

### You need

- **Python 3.9 or newer.** Tested with 3.9.6.
- **Node.js 20 or newer.** Tested with 26. Only needed for the new UI.
- **A free [Supabase](https://supabase.com) project.** Patterns stores its database and sign-in there.
- **An [Anthropic API key](https://console.anthropic.com).** Optional. Without one, Suggest tags is turned off and you type tags yourself.
- **An Oura developer app and an Oura ring with an active membership.** Optional. Without them, the app shows synthetic sample nights from `data/sample_nights.json`, labeled as sample data.

### Get the code and install

```bash
git clone https://github.com/avalanganki/langanki-capstone.git
cd langanki-capstone
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cd web && npm install && cd ..     # only for the new UI
```

### Set up the database

In your Supabase project, open **SQL Editor**. Run each file in `supabase/migrations/` in number order (`0001` through `0005`). To run a file, paste its contents into the editor and click **Run**. This creates the `entries`, `oura_connection`, and `nights` tables with row-level security on.

### Secrets

```bash
cp .env.example .env
cp web/.env.example web/.env.local     # only for the new UI
```

Fill in `.env`. Never commit it; it's gitignored.

| Variable | Where it comes from | Needed for |
|---|---|---|
| `SUPABASE_URL` | Supabase → Project Settings → API → Project URL | Everything |
| `SUPABASE_KEY` | Supabase → Project Settings → API Keys → **secret** key (`sb_secret_...`). Server-side only. | Everything |
| `ANTHROPIC_API_KEY` | Anthropic Console → API Keys | Suggest tags (optional) |
| `OURA_CLIENT_ID`, `OURA_CLIENT_SECRET` | Your app at [developer.ouraring.com](https://developer.ouraring.com/applications). Register the redirect URI below and the **Daily** scope only (see `docs/oura-app-registration.md`). | Connect Oura (optional) |
| `OURA_REDIRECT_URI` | Leave it as `http://localhost:8501/callback/`. It must match the URI registered with Oura exactly, trailing slash included. | Connect Oura (optional) |
| `ALLOWED_USER_ID` | The user ID of the one account allowed to sign in to the new UI (see "Try it" below). | New UI only |

Fill in `web/.env.local`:

| Variable | Where it comes from |
|---|---|
| `VITE_SUPABASE_URL` | Same as `SUPABASE_URL` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API Keys → **publishable** key (`sb_publishable_...`). Never put the secret key here. |

### Start it

**Streamlit app** (the full check-in):

```bash
streamlit run app.py
```

Then open http://localhost:8501.

**New UI**: run these in two terminals, both started from the repo root with the venv active.

```bash
uvicorn api.main:app --reload --port 8000
cd web && npm run dev
```

Then open http://localhost:5173. In development, Vite forwards `/api` requests to port 8000.

### Try it

**Streamlit app.** There's no sign-in, because it runs on your own machine only.
- The Tonight tab shows sample nights. Answer the three questions, add tags (or tap **Suggest tags** if you set an Anthropic key), and save.
- The Past entries tab lists what you saved. From there you can open, edit, or delete an entry.
- New entries start empty. The sample nights load automatically from `data/sample_nights.json`, so there's nothing to import.

**New UI.** It allows exactly one account, and sign-ups are off. To create that account:
1. In Supabase, go to **Authentication → Users → Add user → Create new user**. Enter an email and password, and tick **Auto Confirm User**.
2. Copy the new user's **UID** into `ALLOWED_USER_ID` in `.env`, then restart the API.
3. At http://localhost:5173, sign in with that email and password. Any other account is refused.

To change the password later without email, run `python scripts/set_password.py`.

### Run the tests

```bash
pytest                       # Python: API, entries, tags, Oura, links (from the repo root)
cd web && npm test           # React: sign-in and Tonight screen
```

The tests mock Supabase, Oura, and Claude, so they don't need any keys or network access.

## Project layout

There is no `src/` folder. The Python modules sit at the repo root so both front ends can import them.

| Path | What's there |
|---|---|
| `app.py` | Streamlit app |
| `api/` | FastAPI backend for the new UI. It holds every secret. |
| `web/` | React + TypeScript (Vite) frontend |
| `entries.py`, `tagger.py`, `oura.py`, `nights.py`, `links.py`, `config.py`, `db.py` | Shared logic: entries, Claude tag suggestions, Oura sign-in and fetch, next-night linking, settings |
| `supabase/migrations/` | Database tables |
| `tests/` | pytest suite. The React tests sit next to their components in `web/src/`. |
| `docs/` | Concept brief, PRD, architecture, backlog, decisions, feature evidence |

## Privacy

- **Oura data never goes to Claude or any AI model** (Oura API agreement Sec. 4(d)). Claude sees only your written answers, the questions, and your tag list.
- **Logs record errors and timestamps only**, never journal text or health values.
- **Demos and tests use synthetic data.**

## Project docs

| Doc | Description |
| --- | --- |
| [Concept brief](docs/01-concept-brief.md) | Pitch, target user, the job the app does, and the biggest unknown |
| [PRD](docs/02-prd.md) | Product requirements |
| [Architecture](docs/03-architecture.md) | Stack, request trace, and data flow |
| [Decisions](docs/decisions/) | Stack and frontend decisions, with reasons |
| [Backlog](docs/backlog.md) | User stories, what's next, and what was cut |
| [Changelog](docs/xchangelog.md) | Finished issues with evidence |
