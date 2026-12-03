"""Score-aware question picking (issue #22). Pure app code: no Supabase, Oura, or Claude."""

import pathlib
import re

import pytest

import entries
import questions
from questions import HIGH, LOW, SCORE_QUESTIONS, all_questions, pick_score_question


def night(readiness=None, sleep=None):
    return {"night_date": "2000-01-05", "readiness": readiness, "sleep_score": sleep, "avg_hrv": 40}


def picked(readiness=None, sleep=None):
    """The (score, band) key that was picked, or None."""
    result = pick_score_question(night(readiness, sleep))
    if result is None:
        return None
    return next(k for k, v in SCORE_QUESTIONS.items() if v["question"] == result["question"])


def test_thresholds():
    assert (LOW, HIGH) == (70, 85)


@pytest.mark.parametrize(
    "readiness,sleep,expected",
    [
        (69, 75, ("readiness", "low")),  # 69 is low
        (70, 75, None),  # 70 is not low
        (75, 69, ("sleep_score", "low")),
        (84, 80, None),  # 84 is not high
        (85, 80, ("readiness", "high")),  # 85 is high
        (80, 85, ("sleep_score", "high")),
        (60, 50, ("sleep_score", "low")),  # both low: the lower one
        (90, 88, ("readiness", "high")),  # both high: the higher one
        (80, 92, ("sleep_score", "high")),
        (65, 65, ("readiness", "low")),  # tie: readiness wins
        (90, 90, ("readiness", "high")),
        (60, 90, ("readiness", "low")),  # low beats high
        (90, 60, ("sleep_score", "low")),
    ],
)
def test_bands_and_boundaries(readiness, sleep, expected):
    assert picked(readiness, sleep) == expected


@pytest.mark.parametrize(
    "readiness,sleep,expected",
    [
        (None, 60, ("sleep_score", "low")),  # a missing score is skipped
        (60, None, ("readiness", "low")),
        (None, 90, ("sleep_score", "high")),
        (None, 75, None),  # missing is never treated as 0
        (None, None, None),
    ],
)
def test_missing_scores(readiness, sleep, expected):
    assert picked(readiness, sleep) == expected


def test_no_night():
    assert pick_score_question(None) is None
    assert pick_score_question({}) is None


def test_shape():
    assert pick_score_question(night(readiness=60)) == {
        "lead_in": "Your readiness was low this morning.",
        "question": "How did your body feel today?",
        "kind": "score",
    }


def test_all_questions_is_base_then_score():
    assert all_questions()[:3] == entries.QUESTIONS
    assert set(all_questions()[3:]) == {q["question"] for q in SCORE_QUESTIONS.values()}
    assert len(set(all_questions())) == 7  # every question text is unique


def test_wording_is_neutral():
    # CLAUDE.md: brief, neutral, never judgmental, never names a cause.
    banned = ("because", "cause", "due to", "should", "bad", "poor", "good", "why")
    for q in SCORE_QUESTIONS.values():
        text = f"{q['lead_in']} {q['question']}".lower()
        assert not any(re.search(rf"\b{w}\b", text) for w in banned), text
        assert q["question"].endswith("?")
        assert len(q["question"].split()) <= 8


def test_web_fallback_matches_base_questions():
    # The Tonight screen falls back to these when /api/questions fails; they must match exactly.
    source = (pathlib.Path(__file__).parent.parent / "web" / "src" / "questions.ts").read_text()
    for q in entries.QUESTIONS:
        assert f"'{q}'" in source, q


def test_module_never_logs():
    source = pathlib.Path(questions.__file__).read_text()
    assert "logging" not in source and "print(" not in source
