"""Patterns dashboard numbers and route (issue #29). Supabase faked; synthetic values only."""

import datetime
import json
import pathlib
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

import demo_data
import patterns
from api.auth import require_user
from api.main import app
from fakes import FakeClient

TODAY = datetime.date(2000, 1, 20)
CONNECTION = {"access_token": "test-access", "refresh_token": "test-refresh", "expires_at": "2999-01-01T00:00:00+00:00", "scope": "daily"}
MARKER = 63.25  # synthetic, distinctive, never logged


def day(n):
    return (TODAY - datetime.timedelta(days=n)).isoformat()


def night(days_ago, sleep=None, readiness=None, hrv=None):
    return {"night_date": day(days_ago), "sleep_score": sleep, "readiness": readiness, "avg_hrv": hrv}


def entry(days_ago, *tags):
    return {"entry_date": day(days_ago), "tags": list(tags), "answers": []}


# --- summarize ---


def test_window_is_14_nights_ending_today_oldest_first():
    s = patterns.summarize([], [night(n, 80, 80, 50) for n in range(20)], TODAY)
    assert [r["date"] for r in s["nights"]] == [day(n) for n in range(13, -1, -1)]
    assert (s["from"], s["to"], s["days"]) == (day(13), day(0), 14)


def test_tags_come_from_the_evening_before():
    s = patterns.summarize([entry(1, "late caffeine")], [night(0, 70, 70, 40), night(1, 80, 80, 50)], TODAY)
    by_date = {r["date"]: r for r in s["nights"]}
    assert by_date[day(0)]["tags"] == ["late caffeine"]  # the entry dated yesterday goes with tonight's night
    assert by_date[day(1)]["tags"] == []


def test_missing_nights_and_values_are_gaps_never_zero():
    s = patterns.summarize([], [night(0, 80, None, 50), night(2, None, None, None)], TODAY)
    by_date = {r["date"]: r for r in s["nights"]}
    assert by_date[day(0)]["readiness"] is None
    assert by_date[day(1)]["sleep_score"] is None  # no row at all
    assert by_date[day(2)]["sleep_score"] is None
    assert s["averages"]["sleep_score"] == {"avg": 80.0, "nights": 1}
    assert s["averages"]["readiness"] == {"avg": None, "nights": 0}


def test_no_ring_nights_are_left_out_of_every_count():
    stored = [night(0, 70, 70, 40), night(1, 70, 70, 40), night(2, 70, 70, 40), night(4, 90, 90, 60), night(5, 90, 90, 60), night(6, 90, 90, 60)]
    # Entries dated day n + 1 go with the night dated day n. Late caffeine before nights 0 to 3,
    # reading before nights 4 to 6. Night 3 has no ring data, so the evening before it isn't counted.
    entries = [entry(n + 1, "late caffeine") for n in (0, 1, 2, 3)] + [entry(n + 1, "reading") for n in (4, 5, 6)]
    card = next(c for c in patterns.summarize(entries, stored, TODAY)["tags"] if c["tag"] == "late caffeine")
    assert card["nights"] == 3 and card["other_nights"] == 3


def test_tag_card_compares_with_and_without_with_counts():
    stored = [night(n, 70 if n < 3 else 85, 72 if n < 3 else 80, 40.0 if n < 3 else 50.0) for n in range(6)]
    entries = [entry(n + 1, "late caffeine") for n in range(3)] + [entry(n + 1, "reading") for n in range(3, 6)]
    card = next(c for c in patterns.summarize(entries, stored, TODAY)["tags"] if c["tag"] == "late caffeine")
    assert card == {
        "tag": "late caffeine",
        "nights": 3,
        "other_nights": 3,
        "with": {"sleep_score": {"avg": 70.0, "nights": 3}, "readiness": {"avg": 72.0, "nights": 3}, "avg_hrv": {"avg": 40.0, "nights": 3}},
        "without": {"sleep_score": {"avg": 85.0, "nights": 3}, "readiness": {"avg": 80.0, "nights": 3}, "avg_hrv": {"avg": 50.0, "nights": 3}},
    }


def test_other_nights_need_an_entry_the_evening_before():
    stored = [night(n, 80, 80, 50) for n in range(10)]
    entries = [entry(n + 1, "nap") for n in range(3)] + [entry(n + 1, "reading") for n in range(3, 5)]  # 5 nights with no entry
    s = patterns.summarize(entries, stored, TODAY)
    assert s["tags"] == []  # nap: 3 with, but only 2 with an entry and without it
    assert {"tag": "nap", "nights": 3, "other_nights": 2} in s["too_few"]


def test_three_and_three_rule_and_sorting():
    stored = [night(n, 80, 80, 50) for n in range(14)]
    entries = [entry(n + 1, "stress") for n in range(4)] + [entry(n + 1, "nap") for n in range(4, 7)] + [entry(n + 1, "reading") for n in range(7, 9)]
    s = patterns.summarize(entries, stored, TODAY)
    assert [c["tag"] for c in s["tags"]] == ["stress", "nap"]
    assert s["too_few"] == [{"tag": "reading", "nights": 2, "other_nights": 7}]


def test_a_missing_value_only_drops_out_of_its_own_average():
    stored = [night(0, 70, None, 40), night(1, 70, 70, 40), night(2, 70, 70, 40), night(3, 90, 90, 60), night(4, 90, 90, 60), night(5, 90, 90, 60)]
    entries = [entry(n + 1, "stress") for n in range(3)] + [entry(n + 1, "reading") for n in range(3, 6)]
    card = next(c for c in patterns.summarize(entries, stored, TODAY)["tags"] if c["tag"] == "stress")
    assert card["with"]["readiness"] == {"avg": 70.0, "nights": 2}
    assert card["with"]["sleep_score"] == {"avg": 70.0, "nights": 3}


def test_demo_data_shows_the_made_up_late_caffeine_pattern():
    today = datetime.date(2026, 12, 3)
    s = patterns.summarize(*demo_data.build(today), today)
    card = next(c for c in s["tags"] if c["tag"] == "late caffeine")
    assert card["with"]["sleep_score"]["avg"] < card["without"]["sleep_score"]["avg"]


def test_module_never_talks_about_causes_or_calls_claude():
    source = pathlib.Path(patterns.__file__).read_text()
    code = source.split('"""', 2)[2]  # skip the docstring, which says "never causes"
    assert "caus" not in code.lower() and "anthropic" not in source and "tagger" not in source


# --- GET /api/patterns ---


@pytest.fixture
def signed_in():
    app.dependency_overrides[require_user] = lambda: "test-user"
    yield
    app.dependency_overrides.pop(require_user, None)


def get(client):
    with patch("db.get_client", return_value=client):
        return TestClient(app).get("/api/patterns")


def test_needs_sign_in():
    with patch("db.get_client") as get_client:
        assert TestClient(app).get("/api/patterns").status_code == 401
    get_client.assert_not_called()


def test_not_connected_is_none_and_never_sample(signed_in):
    client = FakeClient()
    client.night_rows.append(night(0, 80, 80, 50))
    with patch("sample_data.load_nights") as sample:
        assert get(client).json() == {"source": "none"}
    sample.assert_not_called()


def test_connected_returns_the_summary(signed_in):
    today = datetime.date.today()
    client = FakeClient(rows=[{"entry_date": (today - datetime.timedelta(days=1)).isoformat(), "tags": ["stress"], "answers": []}], connection=CONNECTION)
    client.night_rows.append({"night_date": today.isoformat(), "sleep_score": 81, "readiness": 77, "avg_hrv": MARKER})
    body = get(client).json()
    assert body["source"] == "oura" and body["to"] == today.isoformat() and len(body["nights"]) == 14
    assert body["nights"][-1] == {"date": today.isoformat(), "sleep_score": 81, "readiness": 77, "avg_hrv": MARKER, "tags": ["stress"]}


def test_demo_source(signed_in):
    with patch("config.is_demo", return_value=True):
        assert get(FakeClient(connection=CONNECTION)).json()["source"] == "demo"


def test_database_error_is_503_and_logs_no_values(signed_in, caplog):
    with patch("db.get_client", side_effect=RuntimeError(str(MARKER))):
        response = TestClient(app).get("/api/patterns")
    assert response.status_code == 503
    assert str(MARKER) not in caplog.text


def test_route_never_logs_values(signed_in, caplog):
    client = FakeClient(connection=CONNECTION)
    client.night_rows.append({"night_date": datetime.date.today().isoformat(), "sleep_score": 81, "readiness": 77, "avg_hrv": MARKER})
    get(client)
    assert str(MARKER) not in caplog.text
    assert "patterns" not in json.dumps([r.message for r in caplog.records]).lower() or str(MARKER) not in caplog.text


def test_window_ends_on_the_browsers_date(signed_in):
    # The live server runs on UTC (#30): the browser sends its own date.
    yesterday = datetime.date.today() - datetime.timedelta(days=1)
    client = FakeClient(connection=CONNECTION)
    with patch("db.get_client", return_value=client):
        body = TestClient(app).get(f"/api/patterns?to={yesterday.isoformat()}").json()
    assert body["to"] == yesterday.isoformat()


def test_a_date_far_ahead_is_refused(signed_in):
    ahead = (datetime.date.today() + datetime.timedelta(days=5)).isoformat()
    with patch("db.get_client", return_value=FakeClient(connection=CONNECTION)):
        assert TestClient(app).get(f"/api/patterns?to={ahead}").status_code == 400
