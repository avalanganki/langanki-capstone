"""Nights for the Tonight screen (issues #21, #25), reusing `nights.py`. Read-only. Never sample data.

Oura values go to the browser only, never to Claude or any AI model (Oura API agreement Sec. 4(d)).
Never log health values.
"""

from fastapi import APIRouter, Depends

import config
import nights
import tagger
from api.auth import require_user
from api.storage import database

router = APIRouter(prefix="/api", dependencies=[Depends(require_user)])


@router.get("/nights")
def list_nights():
    with database() as client:
        source, rows = nights.load_display_nights(client, sample=False)  # #25: never sample data
    if config.is_demo() and source == "oura":
        source = "demo"  # #28: made-up nights, labeled as demo data
    shown = [{"date": str(n["date"]), **{f: n.get(f) for f in nights.VALUE_FIELDS}} for n in rows]
    return {"source": source, "nights": shown, "counted": sum(1 for n in shown if nights.has_values(n))}


@router.get("/tags/status")
def tags_status():
    return {"on": tagger.is_configured()}
