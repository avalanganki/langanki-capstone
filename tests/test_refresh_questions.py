"""New nightly questions, old entries still work, and no alcohol anywhere (issue #27). Claude and Supabase faked."""

import pathlib
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from streamlit.testing.v1 import AppTest

import questions
import tagger
from api.auth import require_user
from api.main import app
from entries import BASE_QUESTIONS, LEGACY_QUESTIONS, QUESTIONS
from fakes import FakeClient

ROOT = pathlib.Path(__file__).resolve().parent.parent
WORD = "alco" + "hol"  # spelled in parts so this file doesn't match its own check


def test_new_wording():
    assert QUESTIONS == (
        "How was your energy today?",
        "Did you have caffeine today? When?",
        "What did you do in the last hour before bed?",
    )
    assert LEGACY_QUESTIONS == (
        "How was your energy this afternoon?",
        "When was your last caffeine today?",
        "How did you wind down tonight?",
    )
    assert BASE_QUESTIONS == QUESTIONS + LEGACY_QUESTIONS


@pytest.fixture
def api():
    app.dependency_overrides[require_user] = lambda: "test-user"
    client = FakeClient(rows=[{"entry_date": "2000-01-01", "answers": [{"question": q, "answer": a} for q, a in zip(LEGACY_QUESTIONS, ("Flat", "Noon", "Read"))], "tags": ["reading"]}])
    with patch("db.get_client", return_value=client):
        yield TestClient(app), client
    app.dependency_overrides.pop(require_user, None)


def test_tonight_asks_only_the_new_wording(api):
    assert [q["question"] for q in api[0].get("/api/questions?date=2000-01-05").json()["questions"]] == list(QUESTIONS)


def test_old_entry_opens_edits_and_saves(api):
    http, client = api
    assert [a["question"] for a in http.get("/api/entries/1").json()["answers"]] == list(LEGACY_QUESTIONS)
    edited = [{"question": q, "answer": a} for q, a in zip(LEGACY_QUESTIONS, ("Better", "", "Read"))]
    response = http.put("/api/entries/1", json={"answers": edited, "tags": ["reading"]})
    assert response.status_code == 200
    assert client.rows[0]["answers"][0] == {"question": LEGACY_QUESTIONS[0], "answer": "Better", "kind": "base", "lead_in": None}


def test_old_entry_gets_tag_suggestions(api):
    fake = MagicMock()
    fake.beta.messages.parse.return_value = MagicMock(stop_reason="end_turn", parsed_output=tagger.TagList(tags=["low energy"]))
    pairs = [{"question": q, "answer": a} for q, a in zip(LEGACY_QUESTIONS, ("Flat", "Noon", "Read"))]
    with patch("tagger.is_configured", return_value=True), patch("tagger.get_client", return_value=fake):
        response = api[0].post("/api/tags/suggest", json={"pairs": pairs})
    assert response.status_code == 200
    assert response.json() == {"tags": [{"tag": "low energy", "is_new": False}]}
    assert f"<question>{LEGACY_QUESTIONS[0]}</question>" in fake.beta.messages.parse.call_args.kwargs["messages"][0]["content"]


def test_old_wording_cannot_pose_as_a_follow_up():
    for q in LEGACY_QUESTIONS + QUESTIONS:
        assert questions.is_follow_up_text(q) is False


def test_score_question_still_refused_with_old_wording(api):
    score = questions.SCORE_QUESTIONS[("readiness", "low")]
    pairs = [{"question": q, "answer": "x"} for q in LEGACY_QUESTIONS] + [{"question": score["question"], "answer": "x"}]
    with patch("tagger.is_configured", return_value=True), patch("tagger.get_client") as claude:
        assert api[0].post("/api/tags/suggest", json={"pairs": pairs}).status_code == 400
    claude.assert_not_called()


def test_streamlit_old_entry_opens_edits_and_suggests():
    client = FakeClient(rows=[{"entry_date": "2026-01-05", "answers": [{"question": q, "answer": a} for q, a in zip(LEGACY_QUESTIONS, ("Flat", "Noon", "Read"))], "tags": []}])
    with patch("db.get_client", return_value=client), patch("tagger.is_configured", return_value=True), patch(
        "oura.get_settings", return_value={"client_id": "", "client_secret": "", "redirect_uri": "x"}
    ), patch("tagger.suggest_tags", return_value=[("low energy", False)]) as suggest:
        at = AppTest.from_file("app.py").run(timeout=30)
        assert [a.label for a in at.text_area] == list(QUESTIONS)  # Tonight: new wording
        at = at.button(key="edit").click().run(timeout=30)
        assert [a.label for a in at.text_area[3:]] == list(LEGACY_QUESTIONS)  # the old entry keeps its wording
        at = at.button(key="edit_suggest").click().run(timeout=30)
        assert not at.exception
        pairs, _ = suggest.call_args.args
        assert [q for q, _ in pairs] == list(LEGACY_QUESTIONS)
        at.text_area[3].input("Better")
        at = at.button(key="save_changes").click().run(timeout=30)
        assert not at.exception
    assert client.rows[0]["answers"][0]["answer"] == "Better"


def test_no_alcohol_in_seed_tags_or_prompt():
    assert not any(WORD in t for t in tagger.SEED_TAGS)
    assert WORD not in tagger.SYSTEM.lower()
    system, _ = tagger.build_prompt([(QUESTIONS[0], "Fine")], list(tagger.SEED_TAGS))
    assert WORD not in system.lower()


def test_no_alcohol_anywhere_in_code_tests_or_fixtures():
    found = []
    for path in ROOT.rglob("*"):
        if path.suffix not in {".py", ".ts", ".tsx", ".json", ".sql"} or any(p in path.parts for p in ("node_modules", ".venv", "dist", ".git")):
            continue
        if path == pathlib.Path(__file__).resolve():  # this check names the words it looks for
            continue
        text = path.read_text(errors="ignore").lower()
        if WORD in text or "beer" in text.split() or " wine" in text:
            found.append(str(path.relative_to(ROOT)))
    assert found == []
