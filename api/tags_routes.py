"""Suggest tags for the new UI (issue #19), reusing `tagger.py`.

Claude sees only the 3 base questions, their answers, at most one follow-up (#23), and the known tags: never Oura data or
anything derived from it (Oura API agreement Sec. 4(d)), and never names, emails, or IDs.
Never log answers, tags, or Claude's response.
"""

from typing import List

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

import entries
import questions
import tagger
from api.auth import require_user
from api.entries_routes import UNKNOWN_QUESTION, Pair
from api.storage import database

TAGS_OFF = "Tag suggestions are off (no Claude API key)."

router = APIRouter(prefix="/api/tags", dependencies=[Depends(require_user)])


class SuggestRequest(BaseModel):
    pairs: List[Pair]
    tags: List[str] = []  # already on the entry (#26): Claude won't repeat them or near-duplicates


@router.post("/suggest")
def suggest(body: SuggestRequest):
    # Checked before anything else, so an unknown question never reaches Claude. Score
    # questions (#22) are refused: they and their lead-ins are derived from Oura scores.
    # One follow-up (#23) may come along: Claude wrote it from the base answers only.
    base = [p for p in body.pairs if p.kind != "follow_up"]
    follow_ups = [p for p in body.pairs if p.kind == "follow_up"]
    if any(p.question not in entries.BASE_QUESTIONS or p.kind != "base" or p.lead_in is not None for p in base):
        raise HTTPException(status_code=400, detail=UNKNOWN_QUESTION)
    if len(follow_ups) > 1 or any(p.lead_in is not None or not questions.is_follow_up_text(p.question) for p in follow_ups):
        raise HTTPException(status_code=400, detail=UNKNOWN_QUESTION)
    if not tagger.is_configured():
        raise HTTPException(status_code=503, detail=TAGS_OFF)
    with database() as client:
        known = tagger.known_tags(client)
    pairs = [(p.question, p.answer) for p in base]
    follow_up = (follow_ups[0].question, follow_ups[0].answer) if follow_ups else None
    try:
        found = tagger.suggest_tags(pairs, known, follow_up=follow_up, added=entries.parse_tags(",".join(body.tags)))
    except tagger.TaggerError as e:
        raise HTTPException(status_code=503, detail=str(e)) from None
    except ValueError:
        raise HTTPException(status_code=400, detail=UNKNOWN_QUESTION) from None
    return {"tags": [{"tag": t, "is_new": is_new} for t, is_new in found]}
