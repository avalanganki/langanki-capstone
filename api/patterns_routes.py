"""The Patterns dashboard for the new UI (issue #29), reusing `patterns.py`. Read-only.

Oura values go to the browser only, never to Claude or any AI model (Oura API agreement
Sec. 4(d)). Never log health values.
"""

import datetime

from fastapi import APIRouter, Depends

import config
import entries
import links
import oura
import patterns
from api.auth import require_user
from api.storage import database

router = APIRouter(prefix="/api", dependencies=[Depends(require_user)])


@router.get("/patterns")
def get_patterns():
    with database() as client:
        if oura.load_connection(client) is None:
            return {"source": "none"}  # never sample data
        stored = links.load_stored_nights(client)
        rows = entries.list_entries(client)
    summary = patterns.summarize(rows, stored, datetime.date.today())
    return {"source": "demo" if config.is_demo() else "oura", **summary}
