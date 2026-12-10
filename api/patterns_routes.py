"""The Patterns dashboard for the new UI (issue #29), reusing `patterns.py`. Read-only.

Oura values go to the browser only, never to Claude or any AI model (Oura API agreement
Sec. 4(d)). Never log health values.
"""

import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException

import config
import entries
import links
import oura
import patterns
from api.auth import require_user
from api.storage import database

router = APIRouter(prefix="/api", dependencies=[Depends(require_user)])


@router.get("/patterns")
def get_patterns(to: Optional[datetime.date] = None):
    """`to` is the browser's own date (#30): the server runs on UTC, which is already tomorrow
    on a US evening. Defaults to the server's date; never more than a day ahead of it."""
    today = datetime.date.today()
    if to is not None and to > today + datetime.timedelta(days=1):
        raise HTTPException(status_code=400, detail="Invalid date.")
    with database() as client:
        if oura.load_connection(client) is None:
            return {"source": "none"}  # never sample data
        stored = links.load_stored_nights(client)
        rows = entries.list_entries(client)
    summary = patterns.summarize(rows, stored, to or today)
    tests = patterns.tag_tests(rows, stored, to or today)  # #33: every stored night, not only the 14-day window
    return {"source": "demo" if config.is_demo() else "oura", **summary, "tests": tests}
