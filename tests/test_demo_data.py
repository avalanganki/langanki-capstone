"""Synthetic demo data, the seed script's safety checks, and demo mode (issue #28). No real Supabase."""

import datetime
import importlib.util
import json
import pathlib
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from postgrest.exceptions import APIError

import demo_data
import questions
from api.auth import require_user
from api.entries_routes import Pair, check_questions
from api.main import app
from entries import QUESTIONS
from fakes import FakeClient

ROOT = pathlib.Path(__file__).resolve().parent.parent
TODAY = datetime.date(2026, 12, 3)
NOW = datetime.datetime(2026, 12, 3, 20, 0, tzinfo=datetime.timezone.utc)
WORD = "alco" + "hol"

spec = importlib.util.spec_from_file_location("seed_demo", ROOT / "scripts" / "seed_demo.py")
seed_demo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(seed_demo)


def nxt(iso):
    return (datetime.date.fromisoformat(iso) + datetime.timedelta(days=1)).isoformat()


# --- demo_data.build ---


def test_same_output_for_the_same_date():
    assert demo_data.build(TODAY) == demo_data.build(TODAY)


def test_three_weeks_ending_today_with_one_gap():
    entries, nights = demo_data.build(TODAY)
    dates = [n["night_date"] for n in nights]
    assert dates[-1] == TODAY.isoformat()
    assert dates[0] == (TODAY - datetime.timedelta(days=demo_data.DAYS)).isoformat()
    gap = (TODAY - datetime.timedelta(days=demo_data.NO_RING_DAYS_AGO)).isoformat()
    assert gap not in dates and len(dates) == demo_data.DAYS  # 22 dates, one with no ring data
    skipped = (TODAY - datetime.timedelta(days=demo_data.SKIPPED_DAYS_AGO)).isoformat()
    assert skipped not in [e["entry_date"] for e in entries]
    assert len(entries) == demo_data.DAYS - 1
    assert all(e["entry_date"] < TODAY.isoformat() for e in entries)


def test_dates_follow_the_day_it_runs():
    _, nights = demo_data.build(datetime.date(2027, 3, 1))
    assert nights[-1]["night_date"] == "2027-03-01"


def test_every_entry_passes_the_apps_own_save_checks():
    entries, _ = demo_data.build(TODAY)
    for e in entries:
        check_questions([Pair(**a) for a in e["answers"]])
        assert [a["question"] for a in e["answers"][:3]] == list(QUESTIONS)
        assert set(e["suggested_tags"]) <= set(e["tags"])


def test_score_pairs_only_on_low_or_great_mornings():
    entries, nights = demo_data.build(TODAY)
    by_date = {n["night_date"]: n for n in nights}
    for e in entries:
        expected = questions.pick_score_question(by_date.get(e["entry_date"]))
        score = [a for a in e["answers"] if a["kind"] == "score"]
        assert (score[0]["question"] if score else None) == (expected["question"] if expected else None)
    assert any(a["kind"] == "score" for e in entries for a in e["answers"])
    assert sum(a["kind"] == "follow_up" for e in entries for a in e["answers"]) == 3


def test_values_look_like_oura():
    _, nights = demo_data.build(TODAY)
    for n in nights:
        assert 50 <= n["sleep_score"] <= 97 and 50 <= n["readiness"] <= 97 and n["avg_hrv"] >= 20


def test_nothing_mentions_the_excluded_topic():
    assert WORD not in json.dumps(demo_data.build(TODAY)).lower()


def test_the_made_up_pattern_is_there():
    entries, nights = demo_data.build(TODAY)
    by_date = {n["night_date"]: n["sleep_score"] for n in nights}
    late = [by_date[nxt(e["entry_date"])] for e in entries if "late caffeine" in e["tags"] and nxt(e["entry_date"]) in by_date]
    other = [by_date[nxt(e["entry_date"])] for e in entries if "late caffeine" not in e["tags"] and nxt(e["entry_date"]) in by_date]
    assert len(late) >= 3 and sum(late) / len(late) < sum(other) / len(other)


# --- seed_demo: refusals ---


def write_env(tmp_path, demo=None, main=None):
    if demo is not None:
        (tmp_path / ".env.demo").write_text(demo)
    if main is not None:
        (tmp_path / ".env").write_text(main)


def test_refuses_without_env_demo(tmp_path):
    with pytest.raises(seed_demo.SeedRefused, match="needs SUPABASE_URL"):
        seed_demo.demo_settings(tmp_path)


def test_refuses_placeholders(tmp_path):
    write_env(tmp_path, demo="SUPABASE_URL=YOUR_SUPABASE_URL_HERE\nSUPABASE_KEY=YOUR_KEY_HERE\n")
    with pytest.raises(seed_demo.SeedRefused):
        seed_demo.demo_settings(tmp_path)


def test_refuses_avas_own_project(tmp_path):
    write_env(
        tmp_path,
        demo="SUPABASE_URL=https://same.supabase.co/\nSUPABASE_KEY=sb_secret_demo\n",
        main="SUPABASE_URL=https://same.supabase.co\nSUPABASE_KEY=sb_secret_main\n",
    )
    with pytest.raises(seed_demo.SeedRefused, match="same project"):
        seed_demo.demo_settings(tmp_path)


def test_seeds_from_a_demo_env_without_env_demo(tmp_path):
    # #31 AC2: a grader's .env pointed at the demo project.
    write_env(tmp_path, main="SUPABASE_URL=https://demo.supabase.co\nSUPABASE_KEY=sb_secret_demo\nPATTERNS_DEMO=true\n")
    assert seed_demo.demo_settings(tmp_path) == ("https://demo.supabase.co", "sb_secret_demo")


def test_refuses_avas_env_without_patterns_demo(tmp_path):
    # #31 AC4: Ava's own .env has no PATTERNS_DEMO, so it is never seeded.
    write_env(tmp_path, main="SUPABASE_URL=https://mine.supabase.co\nSUPABASE_KEY=sb_secret_main\n")
    with pytest.raises(seed_demo.SeedRefused, match="needs SUPABASE_URL"):
        seed_demo.demo_settings(tmp_path)


def test_env_demo_still_wins_over_a_demo_env(tmp_path):
    write_env(
        tmp_path,
        demo="SUPABASE_URL=https://demo.supabase.co\nSUPABASE_KEY=sb_secret_demo\n",
        main="SUPABASE_URL=https://other.supabase.co\nSUPABASE_KEY=sb_secret_other\nPATTERNS_DEMO=true\n",
    )
    assert seed_demo.demo_settings(tmp_path) == ("https://demo.supabase.co", "sb_secret_demo")


def test_accepts_a_separate_project(tmp_path):
    write_env(tmp_path, demo="SUPABASE_URL=https://demo.supabase.co\nSUPABASE_KEY=sb_secret_demo\n", main="SUPABASE_URL=https://mine.supabase.co\n")
    assert seed_demo.demo_settings(tmp_path) == ("https://demo.supabase.co", "sb_secret_demo")


class MissingTables(FakeClient):
    def execute(self):
        if self._name == "nights":
            raise APIError({"code": "PGRST205", "message": "Could not find the table"})
        return super().execute()


def test_refuses_when_tables_are_missing():
    client = MissingTables()
    with pytest.raises(seed_demo.SeedRefused, match="nights table is missing"):
        seed_demo.seed(client, TODAY, NOW)
    assert client.rows == []


def test_refuses_a_project_with_a_real_oura_connection_and_changes_nothing():
    real = {"access_token": "real-access", "refresh_token": "real-refresh", "expires_at": "2999-01-01", "scope": "daily"}
    client = FakeClient(rows=[{"entry_date": "2000-01-01", "answers": [], "tags": []}], connection=real)
    with pytest.raises(seed_demo.SeedRefused, match="real Oura connection"):
        seed_demo.seed(client, TODAY, NOW)
    assert len(client.rows) == 1 and client.connection_rows[0]["access_token"] == "real-access"


# --- seed_demo: writing ---


def test_seed_clears_then_writes_and_can_run_again():
    client = FakeClient(rows=[{"entry_date": "2000-01-01", "answers": [], "tags": []}])
    client.night_rows.append({"night_date": "2000-01-02", "sleep_score": 1})
    counts = seed_demo.seed(client, TODAY, NOW)
    entries, nights = demo_data.build(TODAY)
    assert counts == {"entries": len(entries), "nights": len(nights), "first": nights[0]["night_date"], "last": TODAY.isoformat()}
    assert len(client.rows) == len(entries) and "2000-01-01" not in [r["entry_date"] for r in client.rows]
    assert len(client.night_rows) == len(nights) and all(n["fetched_at"] == NOW.isoformat() for n in client.night_rows)
    assert client.connection_rows[0]["access_token"] == demo_data.DEMO_TOKEN
    again = seed_demo.seed(client, TODAY, NOW)  # the placeholder connection doesn't block a rerun
    assert again == counts and len(client.rows) == len(entries)


# --- demo mode ---


@pytest.fixture
def demo_api():
    app.dependency_overrides[require_user] = lambda: "test-user"
    client = FakeClient(connection=demo_data.placeholder_connection(NOW))
    _, nights = demo_data.build(TODAY)
    client.night_rows.extend({**n, "fetched_at": NOW.isoformat()} for n in nights)
    with patch("db.get_client", return_value=client), patch("config.is_demo", return_value=True):
        yield TestClient(app)
    app.dependency_overrides.pop(require_user, None)


def test_demo_nights_are_labeled_demo(demo_api):
    body = demo_api.get("/api/nights").json()
    assert body["source"] == "demo" and len(body["nights"]) == 14


def test_demo_oura_status_and_actions_are_off(demo_api):
    status = demo_api.get("/api/oura/status").json()
    assert status["demo"] is True and status["configured"] is False and status["connected"] is True
    for path in ("connect", "refresh", "disconnect"):
        response = demo_api.post(f"/api/oura/{path}")
        assert response.status_code == 409 and response.json() == {"detail": "Oura is off in the demo."}
    assert demo_api.post("/api/oura/callback", json={"code": "c", "state": "s"}).status_code == 409


def test_demo_score_questions_still_follow_the_seeded_nights(demo_api):
    _, nights = demo_data.build(TODAY)
    low = next(n for n in nights if questions.pick_score_question(n))
    asked = demo_api.get(f"/api/questions?date={low['night_date']}").json()["questions"]
    assert len(asked) == 4 and asked[3]["kind"] == "score"


@pytest.mark.parametrize("value,expected", [("true", True), ("1", True), ("yes", True), ("", False), ("false", False)])
def test_is_demo(value, expected):
    import config

    with patch("config.get", return_value=value):
        assert config.is_demo() is expected
