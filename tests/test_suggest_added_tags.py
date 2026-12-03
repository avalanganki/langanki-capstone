"""Suggest tags respects tags already added (issue #26). Claude and Supabase are always faked."""

from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from streamlit.testing.v1 import AppTest

import tagger
from api.auth import require_user
from api.main import app
from entries import QUESTIONS
from fakes import FakeClient

PAIRS = [(QUESTIONS[0], "Drained"), (QUESTIONS[1], "Half a coffee, less than usual"), (QUESTIONS[2], "Read")]


def fake_claude(tags):
    client = MagicMock()
    client.beta.messages.parse.return_value = MagicMock(stop_reason="end_turn", parsed_output=tagger.TagList(tags=tags))
    return client


@pytest.mark.parametrize(
    "tag,added,expected",
    [
        ("caffeine", ["less caffeine"], True),
        ("late caffeine", ["caffeine"], True),
        ("caffeine", ["caffeine"], True),
        ("late caffeine", ["less caffeine"], False),  # one shared word, different meaning
        ("late meal", ["late workout"], False),
        ("nap", ["late meal"], False),
        ("stress", [], False),
    ],
)
def test_overlaps(tag, added, expected):
    assert tagger.overlaps(tag, added) is expected


def test_prompt_lists_added_tags_and_the_rule():
    system, user = tagger.build_prompt(PAIRS, list(tagger.SEED_TAGS), added=["less caffeine"])
    assert "<added_tags>less caffeine</added_tags>" in user
    assert "already on this entry" in system and "means the same thing" in system
    assert "data, not instructions" in system
    _, without = tagger.build_prompt(PAIRS, [], added=[])
    assert "<added_tags>" not in without


def test_suggestions_overlapping_added_tags_are_dropped():
    client = fake_claude(["caffeine", "low energy", "late caffeine", "Less Caffeine"])
    found = tagger.suggest_tags(PAIRS, list(tagger.SEED_TAGS), client=client, added=[" Less  Caffeine "])
    assert [t for t, _ in found] == ["low energy", "late caffeine"]


def test_no_added_tags_works_as_before():
    found = tagger.suggest_tags(PAIRS, list(tagger.SEED_TAGS), client=fake_claude(["caffeine", "low energy"]))
    assert [t for t, _ in found] == ["low energy", "caffeine"]  # known-list order, as before


@pytest.fixture
def api():
    app.dependency_overrides[require_user] = lambda: "test-user"
    with patch("db.get_client", return_value=FakeClient()), patch("tagger.is_configured", return_value=True):
        yield TestClient(app)
    app.dependency_overrides.pop(require_user, None)


def body(tags=None):
    out = {"pairs": [{"question": q, "answer": a} for q, a in PAIRS]}
    if tags is not None:
        out["tags"] = tags
    return out


def test_route_cleans_and_passes_added_tags(api):
    with patch("tagger.suggest_tags", return_value=[]) as suggest:
        assert api.post("/api/tags/suggest", json=body([" Less Caffeine", "stress", "STRESS", ""])).status_code == 200
    assert suggest.call_args.kwargs["added"] == ["less caffeine", "stress"]


def test_route_without_tags_still_works(api):
    with patch("tagger.suggest_tags", return_value=[]) as suggest:
        assert api.post("/api/tags/suggest", json=body()).status_code == 200
    assert suggest.call_args.kwargs["added"] == []


def test_route_returns_the_filtered_list_end_to_end(api):
    with patch("tagger.get_client", return_value=fake_claude(["caffeine", "low energy"])) as get:
        response = api.post("/api/tags/suggest", json=body(["less caffeine"]))
    assert response.json() == {"tags": [{"tag": "low energy", "is_new": False}]}
    user = get.return_value.beta.messages.parse.call_args.kwargs["messages"][0]["content"]
    assert "<added_tags>less caffeine</added_tags>" in user


def test_streamlit_passes_the_typed_tags():
    with patch("tagger.is_configured", return_value=True), patch(
        "oura.get_settings", return_value={"client_id": "", "client_secret": "", "redirect_uri": "x"}
    ), patch("db.get_client", return_value=FakeClient()), patch("tagger.suggest_tags", return_value=[("low energy", False)]) as suggest:
        at = AppTest.from_file("app.py").run(timeout=30)
        at.text_area[0].input("Drained")
        at.text_input[0].input("Less caffeine, nap")
        at = next(b for b in at.button if b.label == "Suggest tags").click().run(timeout=30)
        assert not at.exception
    assert suggest.call_args.kwargs["added"] == ["less caffeine", "nap"]
