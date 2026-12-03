"""Score questions through the API (issue #22). Supabase and Claude are faked; no real Oura. Synthetic values only."""

from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from api.auth import require_user
from api.main import app
from entries import QUESTIONS
from fakes import FakeClient

CONNECTION = {"access_token": "test-access", "refresh_token": "test-refresh", "expires_at": "2999-01-01T00:00:00+00:00", "scope": "daily"}
BASE = [{"question": q, "lead_in": None, "kind": "base"} for q in QUESTIONS]
LOW_READINESS = {"question": "How did your body feel today?", "lead_in": "Your readiness was low this morning.", "kind": "score"}
HIGH_SLEEP = {"question": "How did your morning go?", "lead_in": "Your sleep score was high last night.", "kind": "score"}
MARKER = 61  # synthetic readiness, must never appear in logs
SCORE_ANSWER = "Stiff legs after the long run"  # synthetic


def night(date, sleep=None, readiness=None):
    return {"night_date": date, "sleep_score": sleep, "readiness": readiness, "avg_hrv": 40.5}


def connected(*nights):
    client = FakeClient(connection=CONNECTION)
    client.tables["nights"] = list(nights)
    return client


@pytest.fixture
def signed_in():
    app.dependency_overrides[require_user] = lambda: "test-user"
    yield
    app.dependency_overrides.pop(require_user, None)


def call(client, method, path, **kwargs):
    with patch("db.get_client", return_value=client):
        return getattr(TestClient(app), method)(path, **kwargs)


def base_pairs(*answers):
    return [{"question": q, "answer": a} for q, a in zip(QUESTIONS, answers)]


def score_pair(answer=SCORE_ANSWER, pair=LOW_READINESS):
    return {**pair, "answer": answer}


def entry(answers, date="2000-01-05"):
    return {"entry_date": date, "answers": answers, "tags": ["stiff"], "suggested_tags": []}


# --- GET /api/questions ---


def test_needs_sign_in():
    with patch("db.get_client") as get_client:
        response = TestClient(app).get("/api/questions?date=2000-01-05")
    assert response.status_code == 401
    get_client.assert_not_called()


def test_not_connected_is_base_three(signed_in):
    client = FakeClient()
    client.tables["nights"] = [night("2000-01-05", readiness=MARKER)]  # ignored: not connected
    assert call(client, "get", "/api/questions?date=2000-01-05").json() == {"questions": BASE}


def test_sample_data_never_triggers(signed_in):
    # Not connected means sample nights on the Tonight screen; they never pick a question.
    with patch("sample_data.load_nights", return_value=[{"date": "2000-01-05", "readiness": 40, "sleep_score": 40}]):
        response = call(FakeClient(), "get", "/api/questions?date=2000-01-05")
    assert response.json() == {"questions": BASE}


def test_low_night_adds_score_question(signed_in):
    client = connected(night("2000-01-05", sleep=80, readiness=MARKER))
    assert call(client, "get", "/api/questions?date=2000-01-05").json() == {"questions": BASE + [LOW_READINESS]}


def test_high_night_adds_score_question(signed_in):
    client = connected(night("2000-01-05", sleep=88, readiness=80))
    assert call(client, "get", "/api/questions?date=2000-01-05").json() == {"questions": BASE + [HIGH_SLEEP]}


def test_uses_the_night_dated_the_same_as_the_entry(signed_in):
    client = connected(night("2000-01-04", readiness=50), night("2000-01-06", readiness=50), night("2000-01-05", readiness=75))
    assert call(client, "get", "/api/questions?date=2000-01-05").json() == {"questions": BASE}


@pytest.mark.parametrize("nights", [[], [night("2000-01-05")]])
def test_no_ring_data_is_base_three(signed_in, nights):
    assert call(connected(*nights), "get", "/api/questions?date=2000-01-05").json() == {"questions": BASE}


def test_date_defaults_to_today(signed_in):
    import datetime

    client = connected(night(datetime.date.today().isoformat(), readiness=50))
    assert call(client, "get", "/api/questions").json() == {"questions": BASE + [LOW_READINESS]}


def test_bad_date_is_422(signed_in):
    assert call(FakeClient(), "get", "/api/questions?date=yesterday").status_code == 422


def test_database_error_is_503_and_logs_no_scores(signed_in, caplog):
    with patch("db.get_client", side_effect=RuntimeError(f"readiness {MARKER}")):
        response = TestClient(app).get("/api/questions?date=2000-01-05")
    assert response.status_code == 503
    assert response.json() == {"detail": "Couldn't reach the database. Try again."}
    assert str(MARKER) not in caplog.text


# --- saving and editing a score pair ---


def test_save_and_read_back_a_score_pair(signed_in):
    client = connected()
    response = call(client, "post", "/api/entries", json=entry(base_pairs("Fine", "", "") + [score_pair()]))
    assert response.status_code == 201
    stored = client.rows[0]["answers"]
    assert stored[3] == {**LOW_READINESS, "answer": SCORE_ANSWER}
    assert stored[0] == {"question": QUESTIONS[0], "answer": "Fine", "kind": "base", "lead_in": None}
    assert call(client, "get", "/api/entries/1").json()["answers"][3] == {**LOW_READINESS, "answer": SCORE_ANSWER}


def test_edit_keeps_kind_and_lead_in(signed_in):
    client = connected()
    call(client, "post", "/api/entries", json=entry(base_pairs("Fine", "", "") + [score_pair()]))
    # The edit body may leave out kind and lead_in; the saved ones are kept.
    edited = base_pairs("Better", "", "") + [{"question": LOW_READINESS["question"], "answer": "Loosened up"}]
    response = call(client, "put", "/api/entries/1", json={"answers": edited, "tags": []})
    assert response.status_code == 200
    assert response.json()["answers"][3] == {**LOW_READINESS, "answer": "Loosened up"}
    assert client.rows[0]["answers"][3]["lead_in"] == LOW_READINESS["lead_in"]


def test_old_entries_read_as_base(signed_in):
    client = FakeClient(rows=[{"entry_date": "2000-01-01", "answers": base_pairs("Old", "", ""), "tags": []}])
    answers = call(client, "get", "/api/entries/1").json()["answers"]
    assert [a["kind"] for a in answers] == ["base"] * 3
    assert [a["lead_in"] for a in answers] == [None] * 3


@pytest.mark.parametrize(
    "bad",
    [
        {**score_pair(), "lead_in": "Your readiness was terrible."},  # wrong lead-in
        {**score_pair(), "lead_in": None},  # score question with no lead-in
        {**score_pair(), "kind": "base"},  # score question marked base
        {"question": QUESTIONS[0], "answer": "x", "kind": "score", "lead_in": None},  # base question marked score
        {"question": QUESTIONS[0], "answer": "x", "lead_in": "Your readiness was low this morning."},
        {"question": "Your HRV was low. Why?", "answer": "x", "kind": "score", "lead_in": "Your HRV was low."},
    ],
)
def test_save_refuses_a_bad_pair(signed_in, bad):
    client = connected()
    response = call(client, "post", "/api/entries", json=entry(base_pairs("Fine", "", "") + [bad]))
    assert response.status_code == 400
    assert response.json() == {"detail": "Unknown question."}
    assert client.rows == []


def test_save_refuses_two_score_questions(signed_in):
    client = connected()
    answers = base_pairs("Fine", "", "") + [score_pair(), score_pair(pair=HIGH_SLEEP)]
    assert call(client, "post", "/api/entries", json=entry(answers)).status_code == 400
    assert client.rows == []


def test_save_refuses_a_repeated_question(signed_in):
    client = connected()
    answers = base_pairs("Fine", "", "") + base_pairs("Again")
    assert call(client, "post", "/api/entries", json=entry(answers)).status_code == 400


# --- Suggest tags never gets a score pair ---


@pytest.mark.parametrize(
    "pair",
    [
        score_pair(),
        {"question": LOW_READINESS["question"], "answer": SCORE_ANSWER},  # even without kind
        {"question": QUESTIONS[0], "answer": "x", "lead_in": LOW_READINESS["lead_in"]},  # a lead-in on a base question
        {"question": QUESTIONS[0], "answer": "x", "kind": "score"},
    ],
)
def test_suggest_with_a_score_pair_is_400_and_claude_is_never_called(signed_in, pair):
    with patch("tagger.is_configured", return_value=True), patch("tagger.suggest_tags") as suggest, patch(
        "tagger.get_client"
    ) as claude:
        response = call(FakeClient(), "post", "/api/tags/suggest", json={"pairs": base_pairs("Fine", "", "") + [pair]})
    assert response.status_code == 400
    assert response.json() == {"detail": "Unknown question."}
    suggest.assert_not_called()
    claude.assert_not_called()
