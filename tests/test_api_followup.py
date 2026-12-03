"""Follow-up route, saving, and Suggest with a follow-up (issue #23). Supabase and Claude are faked."""

from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

import followup
import questions
from api.auth import require_user
from api.main import app
from entries import QUESTIONS
from fakes import FakeClient

SECRET = "Drained after the 4pm espresso"  # synthetic; must never appear in logs
FOLLOW = "How long was the run?"
SCORE = questions.SCORE_QUESTIONS[("readiness", "low")]


def base(a1=SECRET, a2="", a3=""):
    return [{"question": q, "answer": a} for q, a in zip(QUESTIONS, (a1, a2, a3))]


def follow_pair(answer="About 40 minutes", question=FOLLOW):
    return {"question": question, "answer": answer, "kind": "follow_up"}


@pytest.fixture
def signed_in():
    app.dependency_overrides[require_user] = lambda: "test-user"
    yield
    app.dependency_overrides.pop(require_user, None)


@pytest.fixture
def api(signed_in):
    client = FakeClient()
    with patch("db.get_client", return_value=client):
        yield TestClient(app), client


@pytest.fixture
def claude_on():
    with patch("tagger.is_configured", return_value=True):
        yield


# --- POST /api/questions/follow-up ---


def test_needs_sign_in():
    with patch("followup.suggest_follow_up") as suggest:
        response = TestClient(app).post("/api/questions/follow-up", json={"pairs": base()})
    assert response.status_code == 401
    suggest.assert_not_called()


def test_returns_the_question(api, claude_on):
    with patch("followup.suggest_follow_up", return_value=FOLLOW) as suggest:
        response = api[0].post("/api/questions/follow-up", json={"pairs": base()})
    assert response.json() == {"question": FOLLOW}
    pairs = suggest.call_args.args[0]
    assert pairs == [(q, a) for q, a in zip(QUESTIONS, (SECRET, "", ""))]


@pytest.mark.parametrize(
    "extra",
    [
        {"question": SCORE["question"], "answer": "Stiff", "kind": "score", "lead_in": SCORE["lead_in"]},
        {"question": SCORE["question"], "answer": "Stiff"},
        {"question": QUESTIONS[0], "answer": "x", "lead_in": SCORE["lead_in"]},
        follow_pair(),  # a follow-up is never sent to write a follow-up
        {"question": "Your HRV was low. Why?", "answer": "x"},
    ],
)
def test_anything_but_base_pairs_is_400_before_claude(api, claude_on, extra):
    with patch("followup.suggest_follow_up") as suggest, patch("tagger.get_client") as claude:
        response = api[0].post("/api/questions/follow-up", json={"pairs": base() + [extra]})
    assert response.status_code == 400
    assert response.json() == {"detail": "Unknown question."}
    suggest.assert_not_called()
    claude.assert_not_called()


def test_blank_answers_skip_claude(api, claude_on):
    with patch("tagger.get_client") as claude:
        response = api[0].post("/api/questions/follow-up", json={"pairs": base(" ", "", "")})
    assert response.json() == {"question": None}
    claude.assert_not_called()


def test_no_key_is_null(api):
    with patch("tagger.is_configured", return_value=False), patch("tagger.get_client") as claude:
        response = api[0].post("/api/questions/follow-up", json={"pairs": base()})
    assert response.json() == {"question": None}
    claude.assert_not_called()


@pytest.mark.parametrize("error", [followup.FollowUpError("x"), RuntimeError(SECRET), ValueError("x")])
def test_claude_error_is_null_and_logs_only_the_type(api, claude_on, caplog, error):
    with patch("followup.suggest_follow_up", side_effect=error):
        response = api[0].post("/api/questions/follow-up", json={"pairs": base()})
    assert response.status_code == 200
    assert response.json() == {"question": None}
    assert f"Follow-up failed: {type(error).__name__}" in caplog.text
    assert SECRET not in caplog.text


def test_null_from_claude(api, claude_on):
    with patch("followup.suggest_follow_up", return_value=None):
        assert api[0].post("/api/questions/follow-up", json={"pairs": base()}).json() == {"question": None}


# --- saving a follow-up pair ---


def entry(answers):
    return {"entry_date": "2000-01-05", "answers": answers, "tags": [], "suggested_tags": []}


def test_save_and_edit_a_follow_up_pair(api):
    http, client = api
    response = http.post("/api/entries", json=entry(base() + [follow_pair()]))
    assert response.status_code == 201
    assert client.rows[0]["answers"][3] == {"question": FOLLOW, "answer": "About 40 minutes", "kind": "follow_up", "lead_in": None}
    edited = base("Better") + [{"question": FOLLOW, "answer": "An hour"}]
    body = http.put("/api/entries/1", json={"answers": edited, "tags": []}).json()
    assert body["answers"][3] == {"question": FOLLOW, "answer": "An hour", "kind": "follow_up", "lead_in": None}


@pytest.mark.parametrize(
    "bad",
    [
        follow_pair(question=SCORE["question"]),  # a score question passed off as a follow-up
        follow_pair(question=SCORE["lead_in"]),
        follow_pair(question=QUESTIONS[1]),
        {**follow_pair(), "lead_in": SCORE["lead_in"]},
        follow_pair(question="A" * 121),
    ],
)
def test_save_refuses_a_bad_follow_up(api, bad):
    http, client = api
    assert http.post("/api/entries", json=entry(base() + [bad])).status_code == 400
    assert client.rows == []


def test_save_refuses_two_follow_ups(api):
    http, client = api
    answers = base() + [follow_pair(), follow_pair(question="What did you eat?")]
    assert http.post("/api/entries", json=entry(answers)).status_code == 400


def test_save_with_score_and_follow_up(api):
    http, client = api
    score = {"question": SCORE["question"], "answer": "Stiff", "kind": "score", "lead_in": SCORE["lead_in"]}
    assert http.post("/api/entries", json=entry(base() + [score, follow_pair()])).status_code == 201


# --- Suggest tags with a follow-up ---


def test_suggest_accepts_one_follow_up(api, claude_on):
    with patch("tagger.suggest_tags", return_value=[("workout", False)]) as suggest:
        response = api[0].post("/api/tags/suggest", json={"pairs": base() + [follow_pair()]})
    assert response.status_code == 200
    pairs, known = suggest.call_args.args
    assert pairs == [(q, a) for q, a in zip(QUESTIONS, (SECRET, "", ""))]
    assert suggest.call_args.kwargs["follow_up"] == (FOLLOW, "About 40 minutes")


def test_suggest_without_follow_up_sends_none(api, claude_on):
    with patch("tagger.suggest_tags", return_value=[]) as suggest:
        api[0].post("/api/tags/suggest", json={"pairs": base()})
    assert suggest.call_args.kwargs["follow_up"] is None


@pytest.mark.parametrize(
    "pairs",
    [
        base() + [follow_pair(), follow_pair(question="What did you eat?")],  # two
        base() + [follow_pair(question=SCORE["question"])],  # score text as a follow-up
        base() + [{**follow_pair(), "lead_in": SCORE["lead_in"]}],
        base() + [{"question": SCORE["question"], "answer": "x", "kind": "score", "lead_in": SCORE["lead_in"]}],
    ],
)
def test_suggest_refuses_before_claude(api, claude_on, pairs):
    with patch("tagger.suggest_tags") as suggest, patch("tagger.get_client") as claude:
        response = api[0].post("/api/tags/suggest", json={"pairs": pairs})
    assert response.status_code == 400
    suggest.assert_not_called()
    claude.assert_not_called()


def test_suggest_real_tagger_includes_the_follow_up(api, claude_on):
    from unittest.mock import MagicMock

    import tagger

    fake = MagicMock()
    fake.beta.messages.parse.return_value = MagicMock(stop_reason="end_turn", parsed_output=tagger.TagList(tags=["workout"]))
    with patch("tagger.get_client", return_value=fake):
        api[0].post("/api/tags/suggest", json={"pairs": base() + [follow_pair()]})
    user = fake.beta.messages.parse.call_args.kwargs["messages"][0]["content"]
    assert f"<question>{FOLLOW}</question>\n<answer>About 40 minutes</answer>" in user
    assert SCORE["lead_in"] not in user
