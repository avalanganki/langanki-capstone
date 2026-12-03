"""Claude follow-up question for the new UI (issue #23), reusing `followup.py`.

Claude sees only the 3 base questions and their answers: never the score question, its
lead-in, Oura data or anything derived from it (Oura API agreement Sec. 4(d)), and never
names, emails, or IDs. The follow-up is optional: any failure returns no question, so the
check-in carries on. Logs hold the error type and a timestamp only, never answers.
"""

import logging
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

import entries
import followup
import tagger
from api.auth import require_user
from api.entries_routes import UNKNOWN_QUESTION, Pair

logger = logging.getLogger("patterns.api")

router = APIRouter(prefix="/api/questions", dependencies=[Depends(require_user)])


class FollowUpRequest(BaseModel):
    pairs: List[Pair]


@router.post("/follow-up")
def follow_up(body: FollowUpRequest):
    # Checked before anything else, so nothing but the 3 base questions ever reaches Claude.
    if any(p.question not in entries.BASE_QUESTIONS or p.kind != "base" or p.lead_in is not None for p in body.pairs):
        raise HTTPException(status_code=400, detail=UNKNOWN_QUESTION)
    if all(not p.answer.strip() for p in body.pairs) or not tagger.is_configured():
        return {"question": None}
    try:
        question = followup.suggest_follow_up([(p.question, p.answer) for p in body.pairs])
    except Exception as e:  # noqa: BLE001 - the follow-up never blocks the check-in
        logger.error("Follow-up failed: %s", type(e).__name__)
        return {"question": None}
    return {"question": question}
