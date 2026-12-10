# Patterns

## Step 0: What this app is

Patterns is a nightly check-in for Oura ring users. Each night it asks three short questions about your day (caffeine, workouts, stress, and so on). Claude turns your answers into tags, like `late caffeine` or `evening workout`. The app then matches each entry to the **next** night's Oura sleep score, readiness, and HRV, so you can see which habits line up with better or worse nights.

- **No Oura ring?** That's fine. The Streamlit app shows synthetic sample nights, labeled as sample data. The new UI never shows sample data; it asks you to connect Oura instead.
- **Not medical advice.** It shows possible patterns, never causes, and every pattern lists the number of nights it's based on.
- **Privacy:** Oura data is never sent to Claude or any AI model. Claude sees only your written answers.
- **The demo copy (`patterns-demo`) holds only made-up entries and nights,** labeled "Demo data. Not real Oura data." It's filled by `scripts/seed_demo.py` from `.env.demo`, and Oura connect is off there.

**Quickest way to try it:** the live demo at https://patterns-demo.onrender.com (ask Ava for the demo login; see [Live](#live)). Nothing to install.

To run it yourself there are two front ends. The **new UI** (React + FastAPI) is the main app and is what's deployed. The **Streamlit app** is the older local version, kept until it's retired; it needs fewer setup steps, so the steps below start with it.

## Step 1: Install these first

| What | Version | Why |
|---|---|---|
| [Python](https://www.python.org/downloads/) | 3.9 or newer (tested on 3.9.6). **Windows:** tick **Add python.exe to PATH** in the installer. | Runs the app |
| [Git](https://git-scm.com/downloads) | Any | Gets the code |
| [Node.js](https://nodejs.org) | 20 or newer (tested on 26) | Only for the optional new UI |

## Step 2: Get the code

**Mac (Terminal):**

```bash
cd ~
git clone https://github.com/avalanganki/langanki-capstone.git
cd langanki-capstone
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

**Windows (PowerShell):**

```powershell
cd ~
git clone https://github.com/avalanganki/langanki-capstone.git
cd langanki-capstone
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

For the new UI only, also run: `cd web && npm install && cd ..`

## Step 3: Add the secrets

Copy the example file, then replace each `YOUR_..._HERE` with a real value:

```bash
cp .env.example .env
```

| Name | Where to get it | Why it's needed |
|---|---|---|
| `SUPABASE_URL` | Ask Ava (sent by direct message) | **Required.** The database that stores entries |
| `SUPABASE_KEY` | Ask Ava (sent by direct message) | **Required.** Lets the app read and write that database |
| `ANTHROPIC_API_KEY` | Your own key from [console.anthropic.com](https://console.anthropic.com) → API Keys | Optional. Turns on **Suggest tags**. Without it, you type tags yourself. |
| `OURA_CLIENT_ID`, `OURA_CLIENT_SECRET` | Your own app at [developer.ouraring.com](https://developer.ouraring.com/applications) (Daily scope only) | Optional. Connects a real Oura ring. Without them, you get sample nights. |
| `OURA_REDIRECT_URI` | Already filled in. Don't change it. | Streamlit's return address after Oura sign-in. Must match the Oura app exactly, trailing slash included |
| `OURA_WEB_REDIRECT_URI` | Already filled in. Don't change it. | New UI's return address after Oura sign-in (`http://localhost:5173/oura/callback/`). Must also be added to the Oura app. |
| `ALLOWED_USER_ID` | Ask Ava | New UI only. Controls who can sign in. |

**Skipping an optional key?** Delete its placeholder so the line ends at `=` (for example `ANTHROPIC_API_KEY=`). A leftover placeholder counts as a real key, and that feature will fail.

`.env` is gitignored. Never commit it. Delete it, and the message with the keys, when you're done testing.

## Step 4: Start the app

With the virtual environment active (Mac: `source .venv/bin/activate`, Windows: `.venv\Scripts\activate`), run:

```bash
streamlit run app.py
```

Open **http://localhost:8501**. Then:
1. On the **Tonight** tab, answer the three questions.
2. Add tags, or tap **Suggest tags** if you set an Anthropic key.
3. Click **Save**.
4. Open **Past entries** to view, edit, or delete what you saved.

<details>
<summary>Optional: the new UI (two terminals)</summary>

1. Copy the example file: `cp web/.env.example web/.env.local`
2. Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Get both from Ava.
3. Start both servers:

```bash
# Terminal 1 (repo root, venv active)
uvicorn api.main:app --reload --port 8000

# Terminal 2
cd web && npm run dev
```

4. Open **http://localhost:5173** and sign in with the login Ava gives you.
</details>

## Step 5: Run the tests

```bash
pytest                    # from the repo root, venv active
cd web && npm test        # optional: React tests
```

The tests mock Supabase, Oura, and Claude, so they need no keys and no internet.

## If something breaks

| Problem | Fix |
|---|---|
| `command not found: streamlit` or `pytest` | Turn the venv on. Mac: `source .venv/bin/activate`. Windows: `.venv\Scripts\activate` |
| Windows: "Python was not found; run without arguments to install from the Microsoft Store" | Python isn't installed, or a Microsoft Store shortcut is in the way. Install Python from [python.org](https://www.python.org/downloads/) and tick **Add python.exe to PATH** in the installer. Then turn off the shortcut: **Settings → Apps → Advanced app settings → App execution aliases**, switch off both **python.exe** and **python3.exe**. Close PowerShell, open a new one, and check with `python --version`. |
| `git clone`: "destination path already exists" | You cloned it before. Run `cd langanki-capstone` and then `git pull` to get the latest README, or delete the folder and clone again. |
| Windows: `pip` "is not recognized" | The venv didn't activate, usually because the Python step above failed. Fix Python first, then run the Windows block in Step 2 again. |
| Windows: "running scripts is disabled" when activating | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, then activate again |
| "Supabase settings missing." | `SUPABASE_URL` or `SUPABASE_KEY` is blank in `.env` |
| Suggest tags or Connect Oura fails | A `YOUR_..._HERE` placeholder is still in `.env`. Blank it or add a real key. |
| Oura sign-in fails | The redirect URI must match exactly. Oura also needs an active membership. |

## Live

- Ava's app: https://patterns-journal.onrender.com (her account only)
- Demo with made-up data: https://patterns-demo.onrender.com (ask Ava for the demo login)

The free servers sleep when idle, so the first load takes about a minute. Deploy steps: [docs/deploy.md](docs/deploy.md).

## More

- Code: `app.py` (Streamlit), `api/` (FastAPI), `web/` (React), shared logic in the root `.py` files, tests in `tests/`
- Docs: [Concept brief](docs/01-concept-brief.md) · [PRD](docs/02-prd.md) · [Architecture](docs/03-architecture.md) · [Backlog](docs/backlog.md) · [Changelog](docs/xchangelog.md)
