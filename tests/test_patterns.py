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


# --- tag_tests (#33): Welch's t-test, Holm-adjusted ---

# Reference values from scipy.stats.ttest_ind(a, b, equal_var=False), SciPy 1.13.1, computed outside the app.
SCIPY = {
    "caffeine": ([66, 71, 62, 74, 68, 70], [80, 76, 84, 73, 79, 82, 77, 86], -4.861898393608032, 0.0004882716665321435),
    "close": ([78, 80, 75, 82, 79], [77, 81, 76, 80, 78, 79], 0.21631865576479573, 0.8347771026217329),
    "unequal": ([50, 90, 60, 85, 55, 95, 70], [74, 75, 76, 75, 74], -0.3900882940227972, 0.7098646679052366),
    "small_t": ([1.0, 2.0], [1.5, 2.5, 1.0], -0.2500000000000001, 0.8222060653147669),
    "hrv": ([41.5, 38.25, 45.0, 40.0, 44.75], [47.0, 52.5, 44.0, 49.25, 50.0, 46.5], -3.507525194672473, 0.007016478872064258),
    "huge_t": ([10, 10.1, 9.9, 10.05, 9.95], [20, 20.1, 19.9, 20.05, 19.95], -199.99999999999858, 4.371851443214161e-16),
}


@pytest.mark.parametrize("name", SCIPY)
def test_welch_matches_scipy(name):
    a, b, t, p = SCIPY[name]
    got_t, _df, got_p = patterns.welch(a, b)
    assert got_t == pytest.approx(t, rel=1e-9)
    assert got_p == pytest.approx(p, rel=1e-6, abs=1e-15)


def test_welch_needs_two_values_a_side_and_some_spread():
    assert patterns.welch([70], [80, 81]) is None
    assert patterns.welch([70, 70], [70, 70, 70]) is None
    assert patterns.welch([70, 70], [80, 81])[2] < 1  # one side flat is still a test


def test_holm_worked_example():
    # Sorted 0.01, 0.03, 0.04 times 3, 2, 1 gives 0.03, 0.06, 0.04; step-down keeps it rising: 0.03, 0.06, 0.06.
    assert patterns.holm([0.01, 0.04, 0.03]) == pytest.approx([0.03, 0.06, 0.06])
    assert patterns.holm([0.5, 0.9]) == pytest.approx([1.0, 1.0])  # never above 1
    assert patterns.holm([]) == []


CAFFEINE = [66, 71, 62, 74, 68, 70]
OTHER = [80, 76, 84, 73, 79, 82, 77, 86]


def history(start=40):
    """Synthetic: 6 nights after "late caffeine" and 8 after other entries, spread over 40 days (past the 14-day window)."""
    entries_, nights_ = [], []
    days = list(range(start, start - 28, -2))  # every other day, oldest first
    for d, v in zip(days[:6], CAFFEINE):
        entries_.append(entry(d + 1, "late caffeine", "reading"))
        nights_.append(night(d, sleep=v, readiness=v + 4, hrv=None))
    for d, v in zip(days[6:], OTHER):
        entries_.append(entry(d + 1, "reading"))
        nights_.append(night(d, sleep=v, readiness=v + 4, hrv=50))
    return entries_, nights_


def test_tag_tests_use_every_stored_night_and_report_the_span():
    entries_, nights_ = history()
    out = patterns.tag_tests(entries_, nights_, TODAY)
    assert out["nights"] == 14 and out["from"] == day(40) and out["to"] == TODAY.isoformat()
    assert day(40) < day(13)  # older than the 14-day window, still counted


def test_tag_tests_result_counts_and_holm():
    entries_, nights_ = history()
    out = patterns.tag_tests(entries_, nights_, TODAY)
    caffeine = next(t for t in out["tags"] if t["tag"] == "late caffeine")["tests"]
    sleep = caffeine["sleep_score"]
    assert sleep["with"] == {"avg": 68.5, "nights": 6, "values": CAFFEINE} and sleep["without"] == {"avg": 79.6, "nights": 8, "values": OTHER}
    # Only "late caffeine" is testable for sleep ("reading" is on every night, so it has no other nights): Holm times 1.
    assert sleep["p"] == round(SCIPY["caffeine"][3], 4) and sleep["result"] == "unlikely_chance"
    assert caffeine["readiness"]["result"] == "unlikely_chance"
    # HRV is missing on every caffeine night: skipped, never 0, so too few to test.
    assert caffeine["avg_hrv"] == {
        "with": {"avg": None, "nights": 0, "values": []},
        "without": {"avg": 50.0, "nights": 8, "values": [50] * 8},
        "p": None,
        "result": "too_few",
    }
    reading = next(t for t in out["tags"] if t["tag"] == "reading")["tests"]["sleep_score"]
    assert reading["result"] == "too_few" and reading["without"]["nights"] == 0


def test_five_and_five_rule():
    entries_, nights_ = history()
    entries_, nights_ = entries_[1:], nights_[1:]  # 5 caffeine nights: still tested
    tested = patterns.tag_tests(entries_, nights_, TODAY)["tags"][1]["tests"]["sleep_score"]
    assert tested["with"]["nights"] == 5 and tested["result"] != "too_few"
    entries_, nights_ = entries_[1:], nights_[1:]  # 4: too few
    four = next(t for t in patterns.tag_tests(entries_, nights_, TODAY)["tags"] if t["tag"] == "late caffeine")
    assert four["tests"]["sleep_score"]["result"] == "too_few" and four["tests"]["sleep_score"]["p"] is None


def test_two_testable_tags_are_holm_adjusted_together():
    # AC3: "tea" and "walk" each have 6 nights with and 6 without, so both are tested for sleep score.
    days = list(range(40, 16, -2))  # 12 nights
    tea = {0, 1, 2, 3, 4, 5}
    walk = {0, 2, 4, 6, 8, 10}
    sleep = [81, 61, 71, 61, 73, 61, 83, 78, 83, 71, 80, 76]  # synthetic: each tag alone looks like p < 0.05
    entries_ = [entry(d + 1, *(["tea"] if i in tea else []) + (["walk"] if i in walk else []) + ["x"]) for i, d in enumerate(days)]
    nights_ = [night(d, sleep=v) for d, v in zip(days, sleep)]
    out = {t["tag"]: t["tests"]["sleep_score"] for t in patterns.tag_tests(entries_, nights_, TODAY)["tags"]}
    raw = [
        patterns.welch([sleep[i] for i in range(12) if i in tea], [sleep[i] for i in range(12) if i not in tea])[2],
        patterns.welch([sleep[i] for i in range(12) if i in walk], [sleep[i] for i in range(12) if i not in walk])[2],
    ]
    adjusted = patterns.holm(raw)
    assert [out["tea"]["p"], out["walk"]["p"]] == [round(adjusted[0], 4), round(adjusted[1], 4)]
    # Alone, both would read "unlikely to be chance" (p about 0.028 and 0.026); tested together, Holm lifts both to 0.0512.
    assert all(p < 0.05 for p in raw) and out["tea"]["p"] == out["walk"]["p"] == 0.0512
    assert out["tea"]["result"] == out["walk"]["result"] == "could_be_chance"
    assert out["x"]["result"] == "too_few"  # on every night: no other nights


def test_close_scores_read_could_be_chance():
    entries_ = [entry(d + 1, "tea" if i < 5 else "x") for i, d in enumerate(range(30, 8, -2))]
    nights_ = [night(d, sleep=v) for d, v in zip(range(30, 8, -2), SCIPY["close"][0] + SCIPY["close"][1])]
    tea = next(t for t in patterns.tag_tests(entries_, nights_, TODAY)["tags"] if t["tag"] == "tea")["tests"]["sleep_score"]
    assert tea["result"] == "could_be_chance" and tea["p"] > 0.05


def test_no_entry_and_no_ring_nights_are_left_out_and_future_nights_too():
    entries_, nights_ = history()
    nights_ = nights_ + [night(5, sleep=99), night(3)]  # no entry the evening before; no ring data
    entries_ = entries_ + [entry(4, "late caffeine")]
    later = {"night_date": (TODAY + datetime.timedelta(days=1)).isoformat(), "sleep_score": 1, "readiness": 1, "avg_hrv": 1}
    out = patterns.tag_tests(entries_ + [entry(0, "late caffeine")], nights_ + [later], TODAY)
    assert out["nights"] == 14


def test_no_nights_at_all():
    assert patterns.tag_tests([], [], TODAY) == {"from": None, "to": TODAY.isoformat(), "nights": 0, "tags": []}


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
    # #33: the test results ride along, over every stored night (here one: too few to test).
    assert body["tests"]["nights"] == 1 and body["tests"]["tags"][0]["tag"] == "stress"
    assert body["tests"]["tags"][0]["tests"]["sleep_score"]["result"] == "too_few"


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
