"""Score-aware questions (issue #22, PRD FR-2).

App code picks at most one extra question a night from a fixed set, using this
morning's Oura readiness and sleep score. Claude never sees these questions, their
lead-ins, or their answers: a question that only appears on low or great nights says
something about the scores, which is derived from Oura data (Oura API agreement Sec. 4(d)).
Never log scores.
"""

import entries

LOW = 70  # under this is low (Oura's "pay attention" band)
HIGH = 85  # this or more is high

SCORES = ("readiness", "sleep_score")  # on a tie, the first one wins

SCORE_QUESTIONS = {
    ("readiness", "low"): {
        "lead_in": "Your readiness was low this morning.",
        "question": "How did your body feel today?",
    },
    ("sleep_score", "low"): {
        "lead_in": "Your sleep score was low last night.",
        "question": "How did you feel when you woke up?",
    },
    ("readiness", "high"): {
        "lead_in": "Your readiness was high this morning.",
        "question": "What stood out about today?",
    },
    ("sleep_score", "high"): {
        "lead_in": "Your sleep score was high last night.",
        "question": "How did your morning go?",
    },
}

LEAD_INS = {q["question"]: q["lead_in"] for q in SCORE_QUESTIONS.values()}


def _pick(present, values, choose):
    """The score whose value is `choose(values)`; readiness wins a tie."""
    target = choose(values)
    return next(score for score, value in present if value == target)


def pick_score_question(night):
    """{"lead_in", "question", "kind": "score"} for a night dict, or None.

    A missing score is skipped, never treated as 0.
    """
    if not night:
        return None
    present = [(s, night.get(s)) for s in SCORES if night.get(s) is not None]
    low = [v for _, v in present if v < LOW]
    high = [v for _, v in present if v >= HIGH]
    if low:
        key = (_pick(present, low, min), "low")
    elif high:
        key = (_pick(present, high, max), "high")
    else:
        return None
    picked = SCORE_QUESTIONS[key]
    return {"lead_in": picked["lead_in"], "question": picked["question"], "kind": "score"}


def all_questions():
    """Every question an entry may hold: the 3 base questions, then each score question."""
    return tuple(entries.QUESTIONS) + tuple(LEAD_INS)


FOLLOW_UP_MAX_CHARS = 120


def is_follow_up_text(text):
    """A Claude follow-up (#23) may be saved or tagged only if it isn't a fixed question or lead-in.

    This keeps a score question (or its lead-in) from being passed off as a follow-up, so nothing
    derived from Oura scores can reach Claude through Suggest tags.
    """
    if not text or not text.strip() or len(text) > FOLLOW_UP_MAX_CHARS:
        return False
    fixed = set(all_questions()) | set(entries.LEGACY_QUESTIONS) | set(LEAD_INS.values())
    return text not in fixed and text.strip() not in fixed
