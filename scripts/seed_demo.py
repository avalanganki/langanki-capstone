"""Fill the patterns-demo Supabase project with made-up data (issue #28).

Run by hand only: .venv/bin/python scripts/seed_demo.py
Reads .env.demo (gitignored). Without .env.demo it reads .env, but only when .env says
PATTERNS_DEMO=true (a grader's copy pointed at the demo project, #31). It clears and rewrites
the DEMO project's entries, nights, and Oura connection, ending today. It refuses to touch any
project that could be Ava's:
  - neither file is set up that way, or .env.demo's SUPABASE_URL is the same as .env's
  - the app's tables are missing (prints how to set them up)
  - the project holds an Oura connection that isn't the demo placeholder
Prints counts only, never the data.
"""

import datetime
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dotenv import dotenv_values  # noqa: E402
from postgrest.exceptions import APIError  # noqa: E402

import demo_data  # noqa: E402

TABLES = ("entries", "nights", "oura_connection")
SETUP = "In the patterns-demo project's SQL Editor, run supabase/migrations/0002 to 0005 once, then try again."


class SeedRefused(Exception):
    """Why the seed won't run. Safe to print: never holds keys or data."""


def is_demo_env(values):
    return (values.get("PATTERNS_DEMO") or "").strip().lower() in ("1", "true", "yes")


def demo_settings(root=ROOT):
    """(demo URL, demo key) from .env.demo, or from .env if it says PATTERNS_DEMO=true. Never Ava's project."""
    has_demo_file = (root / ".env.demo").exists()
    demo = dotenv_values(root / ".env.demo") if has_demo_file else {}
    main = dotenv_values(root / ".env") if (root / ".env").exists() else {}
    if not has_demo_file and is_demo_env(main):
        demo, main = main, {}  # a grader's .env pointed at the demo project (#31)
    url, key = (demo.get("SUPABASE_URL") or "").strip(), (demo.get("SUPABASE_KEY") or "").strip()
    if not url or not key or url.startswith("YOUR_") or key.startswith("YOUR_"):
        raise SeedRefused(
            ".env needs SUPABASE_URL and SUPABASE_KEY for the patterns-demo project and PATTERNS_DEMO=true (or use .env.demo)."
        )
    if url.rstrip("/") == (main.get("SUPABASE_URL") or "").strip().rstrip("/"):
        raise SeedRefused(".env.demo points at the same project as .env (Ava's). Nothing was changed.")
    return url, key


def check_project(client):
    for table in TABLES:
        try:
            client.table(table).select("*").limit(1).execute()
        except APIError:
            raise SeedRefused(f"The {table} table is missing. {SETUP}") from None
    rows = client.table("oura_connection").select("*").execute().data
    if any(r.get("access_token") != demo_data.DEMO_TOKEN for r in rows):
        raise SeedRefused("This project has a real Oura connection, so it isn't the demo project. Nothing was changed.")


def seed(client, today, now):
    """Check, clear, then write. Returns the counts written."""
    check_project(client)
    entries, nights = demo_data.build(today)
    client.table("entries").delete().neq("id", -1).execute()
    client.table("nights").delete().neq("night_date", "1900-01-01").execute()
    client.table("oura_connection").delete().eq("id", 1).execute()
    for row in entries:
        client.table("entries").insert(row).execute()
    fetched_at = now.isoformat()
    client.table("nights").upsert([{**n, "fetched_at": fetched_at} for n in nights], on_conflict="night_date").execute()
    client.table("oura_connection").upsert(demo_data.placeholder_connection(now), on_conflict="id").execute()
    return {"entries": len(entries), "nights": len(nights), "first": nights[0]["night_date"], "last": nights[-1]["night_date"]}


def main():
    from supabase import create_client

    try:
        url, key = demo_settings()
        counts = seed(create_client(url, key), datetime.date.today(), datetime.datetime.now(datetime.timezone.utc))
    except SeedRefused as err:
        sys.exit(f"Not seeded: {err}")
    print(f"Seeded patterns-demo: {counts['entries']} entries and {counts['nights']} nights, "
          f"{counts['first']} to {counts['last']}, plus the placeholder Oura connection. All made up.")


if __name__ == "__main__":
    main()
