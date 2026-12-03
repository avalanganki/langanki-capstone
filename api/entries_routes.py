"""Entry routes for the new UI (issues #19, #24), reusing `entries.py`.

Never log request bodies, answers, tags, or scores. Error messages never include them.
Each entry carries the Oura scores of the night before and the night after (#24), for the
browser only, never for Claude (Oura API agreement Sec. 4(d)).
"""

import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel

import entries
import links
import nights
import oura
from api.auth import require_user
from api.storage import database

UNKNOWN_QUESTION = "Unknown question."
NOT_FOUND = "Entry not found."
BLANK = "Answer at least one question to save."
DUPLICATE = "You already have an entry for this date. Edit it in Past entries."

router = APIRouter(prefix="/api", dependencies=[Depends(require_user)])


class Pair(BaseModel):
    question: str
    answer: str


class NewEntry(BaseModel):
    entry_date: datetime.date
    answers: List[Pair]
    tags: List[str] = []
    suggested_tags: List[str] = []


class EntryChanges(BaseModel):
    answers: List[Pair]
    tags: List[str] = []
    suggested_tags: Optional[List[str]] = None  # None keeps the stored suggestion


def normalize_tags(tags):
    """Same cleaning as the Streamlit tags box: lowercase, trimmed, no blanks or repeats."""
    return entries.parse_tags(",".join(tags))


def check_questions(pairs):
    if any(p.question not in entries.QUESTIONS for p in pairs):
        raise HTTPException(status_code=400, detail=UNKNOWN_QUESTION)


def check_not_blank(pairs):
    if all(not p.answer.strip() for p in pairs):
        raise HTTPException(status_code=400, detail=BLANK)


def as_dicts(pairs):
    return [{"question": p.question, "answer": p.answer} for p in pairs]


NOT_CONNECTED = "not_connected"


def night_json(link):
    """One linked night: status and date, plus the scores when linked. Missing stays null."""
    out = {"status": link["status"], "night_date": link["night_date"]}
    if link["status"] == links.LINKED:
        out.update({f: link["night"].get(f) for f in nights.VALUE_FIELDS})
    return out


def linked_nights(client, rows):
    """{entry id: (night_before, next_night)}, loading the stored nights once. Never sample data.

    The night before is dated the same as the entry (Oura dates a night by the morning it ends);
    the next night is dated the day after.
    """
    if oura.load_connection(client) is None:
        return {r["id"]: ({"status": NOT_CONNECTED}, {"status": NOT_CONNECTED}) for r in rows}
    stored = links.load_stored_nights(client)
    before = links.link_entries(rows, stored, offset_days=0)
    after = links.link_entries(rows, stored)
    return {b["entry"]["id"]: (night_json(b), night_json(a)) for b, a in zip(before, after)}


def with_next_nights(client, rows):
    by_id = linked_nights(client, rows)
    return [to_json(r, *by_id[r["id"]]) for r in rows]


def to_json(row, night_before=None, next_night=None):
    return {
        "id": row["id"],
        "entry_date": str(row["entry_date"]),
        "answers": row.get("answers") or [],
        "tags": row.get("tags") or [],
        "suggested_tags": row.get("suggested_tags") or [],
        "tag_sources": [{"tag": t, "source": s} for t, s in entries.tag_sources(row)],
        "night_before": night_before,
        "next_night": next_night,
    }


def find(client, entry_id):
    row = entries.get_entry(client, entry_id)
    if row is None:
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    return row


@router.get("/questions")
def list_questions():
    return {"questions": list(entries.QUESTIONS)}


@router.get("/entries")
def list_all():
    with database() as client:
        rows = entries.list_entries(client)
        return {"entries": with_next_nights(client, rows)}


@router.get("/entries/{entry_id}")
def get_one(entry_id: int):
    with database() as client:
        row = find(client, entry_id)
        return with_next_nights(client, [row])[0]


@router.post("/entries", status_code=201)
def create(body: NewEntry):
    check_questions(body.answers)
    check_not_blank(body.answers)
    with database() as client:
        try:
            result = entries.create_entry(
                client,
                body.entry_date,
                as_dicts(body.answers),
                normalize_tags(body.tags),
                normalize_tags(body.suggested_tags),
            )
        except entries.DuplicateEntryError:
            raise HTTPException(status_code=409, detail=DUPLICATE) from None
        return with_next_nights(client, [result.data[0]])[0]


@router.put("/entries/{entry_id}")
def update(entry_id: int, body: EntryChanges):
    with database() as client:
        stored = find(client, entry_id)
        stored_questions = [a["question"] for a in stored.get("answers") or []]
        if [p.question for p in body.answers] != stored_questions:
            raise HTTPException(status_code=400, detail=UNKNOWN_QUESTION)
        check_not_blank(body.answers)
        suggested = None if body.suggested_tags is None else normalize_tags(body.suggested_tags)
        entries.update_entry(client, entry_id, as_dicts(body.answers), ",".join(body.tags), suggested)
        row = find(client, entry_id)
        return with_next_nights(client, [row])[0]


@router.delete("/entries/{entry_id}", status_code=204)
def delete(entry_id: int):
    with database() as client:
        find(client, entry_id)
        entries.delete_entry(client, entry_id)
    return Response(status_code=204)
