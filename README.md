# Patterns

## How to run it

**What it is:** a nightly check-in for Oura ring users. It asks a few short questions about your day, Claude turns the answers into tags, and the app lines each night's tags up with the next night's Oura sleep score, readiness, and HRV, so you can see which habits go with better or worse nights.

- **Not medical advice.** It shows possible patterns, never causes, and every number says how many nights it's based on.
- **Privacy:** Oura data is never sent to Claude or any AI model. Claude sees only your written answers.

### You need

| What | Version | Why |
|---|---|---|
| [Python](https://www.python.org/downloads/) | 3.9 or newer (tested on 3.9.6). **Windows:** tick **Add python.exe to PATH** in the installer. | Runs the API |
| [Node.js](https://nodejs.org) | 20 or newer (tested on 26) | Builds the web app |
| [Git](https://git-scm.com/downloads) | Any | Gets the code |
| The demo values | From Ava | The `patterns-demo` Supabase project (made-up data only) and its demo login. **Graders:** they're in Ava's Blackboard submission. Never in this repo. |

No Oura ring, Oura account, or Supabase account is needed.

### Get the code and install

**Mac (Terminal):**

```bash
cd ~
git clone https://github.com/avalanganki/langanki-capstone.git
cd langanki-capstone
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cd web && npm install && npm run build && cd ..
```

**Windows (PowerShell):**

```powershell
cd ~
git clone https://github.com/avalanganki/langanki-capstone.git
cd langanki-capstone
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
cd web; npm install; npm run build; cd ..
```

`npm run build` makes the web app once. The API serves it, so there's no second server to start.

### Secrets

```bash
cp .env.example .env
```

(Windows: `copy .env.example .env`.) Then fill in each value in `.env`:

| Name | Where it comes from | Needed? |
|---|---|---|
| `SUPABASE_URL` | The demo values (graders: Ava's Blackboard submission). For your own project: Supabase → Project Settings → API. | **Required** |
| `SUPABASE_KEY` | The demo values. Own project: Project Settings → API Keys, the **secret** key (`sb_secret_...`). Stays on the server. | **Required** |
| `SUPABASE_PUBLISHABLE_KEY` | The demo values. Own project: the same page, the **publishable** key (`sb_publishable_...`). The only key the browser gets. | **Required** |
| `ALLOWED_USER_ID` | The demo values: the demo login's user ID. Own project: Authentication → Users. Only this account can sign in. | **Required** |
| `PATTERNS_DEMO` | Type `true` when using the demo project. Labels the data as demo data and turns Oura off. | **Required for the demo** |
| `ANTHROPIC_API_KEY` | Your own key from [console.anthropic.com](https://console.anthropic.com) → API Keys | Optional. Turns on the follow-up question and **Suggest tags**. Blank: you type tags yourself. |
| `OURA_CLIENT_ID`, `OURA_CLIENT_SECRET` | Your own app at [developer.ouraring.com](https://developer.ouraring.com/applications) (Daily scope only) | Optional. Leave blank with the demo. |
| `OURA_REDIRECT_URI`, `OURA_WEB_REDIRECT_URI` | Leave blank. The defaults are right for running locally. | No |

`.env` is gitignored. Never commit it.

### Start it

With the virtual environment on (Mac: `source .venv/bin/activate`, Windows: `.venv\Scripts\activate`), from the repo folder:

```bash
uvicorn api.main:app --port 8000
```

Then open **http://localhost:8000**.

### Try it

The app runs on made-up demo nights; no Oura ring needed.

1. **Load the sample data** (in a second terminal, venv on, repo folder). The demo nights end on the day they were last loaded, so do this before you start:

   ```bash
   python scripts/seed_demo.py
   ```

   It prints how many made-up entries and nights it wrote, ending today. It only runs against a `.env` that says `PATTERNS_DEMO=true`.
2. **Sign in** with the demo login (email and password, from the demo values).
3. **Tonight:** the scores card shows last night's made-up scores. Answer the questions, add tags or tap **Suggest tags** (needs an Anthropic key), and tap **Save**.
4. **Patterns** opens after Save: averages, the sleep score and readiness chart, HRV, and how nights after each tag compare, each with its night count.
5. **Past entries:** open, edit, or delete an entry.

### Run the tests

```bash
pytest                    # repo folder, venv on
cd web && npm test        # the web app's tests
```

The tests mock Supabase, Oura, and Claude, so they need no keys and no internet.

## If something breaks

| Problem | Fix |
|---|---|
| `command not found: uvicorn` or `pytest` | Turn the venv on. Mac: `source .venv/bin/activate`. Windows: `.venv\Scripts\activate` |
| http://localhost:8000 says `{"detail":"Not found."}` | The web app isn't built. Run `cd web && npm install && npm run build`, then start again. |
| "Sign-in isn't set up yet." | `SUPABASE_URL` or `SUPABASE_PUBLISHABLE_KEY` is blank in `.env`. Restart after fixing it. |
| "This account can't use Patterns." | `ALLOWED_USER_ID` isn't the demo login's user ID. |
| "Supabase settings missing." | `SUPABASE_URL` or `SUPABASE_KEY` is blank in `.env` |
| Patterns says "Not enough nights yet." | The demo nights are old. Run `python scripts/seed_demo.py`. |
| `seed_demo.py` says "Not seeded" | `.env` needs the demo project's `SUPABASE_URL` and `SUPABASE_KEY` and `PATTERNS_DEMO=true`. |
| Windows: "Python was not found; run without arguments to install from the Microsoft Store" | Python isn't installed, or a Microsoft Store shortcut is in the way. Install Python from [python.org](https://www.python.org/downloads/) and tick **Add python.exe to PATH** in the installer. Then turn off the shortcut: **Settings → Apps → Advanced app settings → App execution aliases**, switch off both **python.exe** and **python3.exe**. Close PowerShell, open a new one, and check with `python --version`. |
| `git clone`: "destination path already exists" | You cloned it before. Run `cd langanki-capstone` and then `git pull`, or delete the folder and clone again. |
| Windows: `pip` "is not recognized" | The venv didn't activate, usually because the Python step failed. Fix Python first, then run the Windows block again. |
| Windows: "running scripts is disabled" when activating | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, then activate again |

## Live

- Ava's app: https://patterns-journal.onrender.com (her account only)
- Demo with made-up data: https://patterns-demo.onrender.com (the same demo login)

The free servers sleep when idle, so the first load takes about a minute. Deploy steps: [docs/deploy.md](docs/deploy.md).

## For development

- Web app with live reload: run the API with `uvicorn api.main:app --reload --port 8000`, then `cd web && npm run dev` and open http://localhost:5173. This needs `web/.env.local` (copy `web/.env.example`) with the Supabase URL and publishable key.
- **Older version (Streamlit):** `streamlit run app.py` opens the first version at http://localhost:8501. It has no sign-in and shows labeled sample nights when Oura isn't connected. It's kept only until it's retired.

## More

- Code: `api/` (FastAPI), `web/` (React + TypeScript), shared logic in the root `.py` files, `app.py` (older Streamlit version), tests in `tests/` and `web/src/`
- Docs: [Concept brief](docs/01-concept-brief.md) · [PRD](docs/02-prd.md) · [Architecture](docs/03-architecture.md) · [Backlog](docs/backlog.md) · [Changelog](docs/xchangelog.md)
