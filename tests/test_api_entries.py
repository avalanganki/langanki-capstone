"""Entry and tag routes (issue #19). Supabase and Claude are always faked; no real sign-in, Oura, or Claude."""

from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

import tagger
from api.auth import require_user
from api.main import app
from entries import QUESTIONS
from fakes import FakeClient

Q1, Q2, Q3 = QUESTIONS
SECRET_ANSWER = "Wiped out after the 4pm espresso"  # synthetic; must never appear in errors or logs


def pairs(a1="", a2="", a3=""):
    return [{"question": q, "answer": a} for q, a in zip(QUESTIONS, (a1, a2, a3))]


def saved(*answers):
    """Base pairs as stored and returned since #22: with kind and lead_in."""
    return [{**pair, "kind": "base", "lead_in": None} for pair in pairs(*answers)]


def new_entry(date="2026-01-05", answers=None, tags=(), suggested=()):
    return {
        "entry_date": date,
        "answers": answers if answers is not None else pairs(SECRET_ANSWER, "2pm", "Reading"),
        "tags": list(tags),
        "suggested_tags": list(suggested),
    }


def stored_row(date, tags=(), suggested=(), answers=None):
    return {
        "entry_date": date,
        "answers": answers if answers is not None else pairs("Fine", "Noon", "Stretching"),
        "tags": list(tags),
        "suggested_tags": list(suggested),
    }


@pytest.fixture
def fake():
    client = FakeClient()
    with patch("db.get_client", return_value=client):
        yield client


@pytest.fixture
def signed_in():
    app.dependency_overrides[require_user] = lambda: "test-user"
    yield
    app.dependency_overrides.pop(require_user, None)


@pytest.fixture
def api(signed_in, fake):
    return TestClient(app)


@pytest.fixture
def claude_on():
    with patch("tagger.is_configured", return_value=True):
        yield


# --- sign-in ---

ROUTES = [
    ("get", "/api/questions", None),
    ("get", "/api/entries", None),
    ("get", "/api/entries/1", None),
    ("post", "/api/entries", new_entry()),
    ("put", "/api/entries/1", {"answers": pairs("x"), "tags": []}),
    ("delete", "/api/entries/1", None),
    ("post", "/api/tags/suggest", {"pairs": pairs("x")}),
]


@pytest.mark.parametrize("method,path,body", ROUTES)
def test_every_route_needs_sign_in(fake, method, path, body):
    kwargs = {"json": body} if body is not None else {}
    with patch("tagger.suggest_tags") as suggest:
        response = getattr(TestClient(app), method)(path, **kwargs)
    assert response.status_code == 401
    assert response.json() == {"detail": "Sign in required."}
    assert fake.rows == []
    suggest.assert_not_called()


# --- questions ---


def test_questions_without_oura_are_the_base_three(api):
    response = api.get("/api/questions")
    assert response.status_code == 200
    assert response.json() == {"questions": [{"question": q, "lead_in": None, "kind": "base"} for q in QUESTIONS]}


# --- create ---


def test_create_returns_201_with_saved_entry(api, fake):
    response = api.post("/api/entries", json=new_entry(tags=["low energy"], suggested=["low energy"]))
    assert response.status_code == 201
    body = response.json()
    assert body["id"] == 1
    assert body["entry_date"] == "2026-01-05"
    assert body["answers"] == saved(SECRET_ANSWER, "2pm", "Reading")
    assert body["tags"] == ["low energy"]
    assert body["suggested_tags"] == ["low energy"]
    assert body["tag_sources"] == [{"tag": "low energy", "source": "suggested"}]
    assert len(fake.rows) == 1


def test_create_same_date_is_409(api, fake):
    assert api.post("/api/entries", json=new_entry()).status_code == 201
    response = api.post("/api/entries", json=new_entry())
    assert response.status_code == 409
    assert response.json() == {"detail": "You already have an entry for this date. Edit it in Past entries."}
    assert len(fake.rows) == 1


@pytest.mark.parametrize("answers", [pairs(), pairs("   ", "\n", ""), []])
def test_create_blank_is_400(api, fake, answers):
    response = api.post("/api/entries", json=new_entry(answers=answers))
    assert response.status_code == 400
    assert response.json() == {"detail": "Answer at least one question to save."}
    assert fake.rows == []


def test_create_unknown_question_is_400(api, fake):
    answers = [{"question": "Your readiness was 62. How was your energy?", "answer": SECRET_ANSWER}]
    response = api.post("/api/entries", json=new_entry(answers=answers))
    assert response.status_code == 400
    assert response.json() == {"detail": "Unknown question."}
    assert SECRET_ANSWER not in response.text
    assert fake.rows == []


def test_create_normalizes_tags(api, fake):
    body = new_entry(tags=[" Late Caffeine", "stress", "", "STRESS "], suggested=["Late Caffeine "])
    response = api.post("/api/entries", json=body)
    assert response.json()["tags"] == ["late caffeine", "stress"]
    assert response.json()["suggested_tags"] == ["late caffeine"]
    assert fake.rows[0]["tags"] == ["late caffeine", "stress"]


def test_create_bad_date_is_422_without_answer_text(api, fake):
    response = api.post("/api/entries", json=new_entry(date="not-a-date"))
    assert response.status_code == 422
    assert response.json() == {"detail": "Invalid request."}
    assert SECRET_ANSWER not in response.text
    assert fake.rows == []


def test_create_does_not_log_answer_text(api, caplog):
    with caplog.at_level("DEBUG"):
        api.post("/api/entries", json=new_entry())
        api.post("/api/entries", json=new_entry())  # 409
        api.post("/api/entries", json=new_entry(date="bad"))  # 422
    assert SECRET_ANSWER not in caplog.text


# --- list and get ---


def test_list_newest_first_with_tag_sources(signed_in):
    client = FakeClient(
        rows=[
            stored_row("2026-01-03", tags=["stress"]),
            stored_row("2026-01-05", tags=["low energy", "deadline"], suggested=["low energy", "nap"]),
            stored_row("2026-01-04"),
        ]
    )
    with patch("db.get_client", return_value=client):
        response = TestClient(app).get("/api/entries")
    assert response.status_code == 200
    items = response.json()["entries"]
    assert [e["entry_date"] for e in items] == ["2026-01-05", "2026-01-04", "2026-01-03"]
    assert set(items[0]) == {"id", "entry_date", "answers", "tags", "suggested_tags", "tag_sources", "night_before", "next_night"}
    assert items[0]["tag_sources"] == [
        {"tag": "low energy", "source": "suggested"},
        {"tag": "deadline", "source": "typed"},
    ]
    assert items[1]["tag_sources"] == []
    assert items[2]["tag_sources"] == [{"tag": "stress", "source": "typed"}]


def test_list_empty(api):
    assert api.get("/api/entries").json() == {"entries": []}


def test_get_found(api, fake):
    created = api.post("/api/entries", json=new_entry(tags=["nap"])).json()
    response = api.get(f"/api/entries/{created['id']}")
    assert response.status_code == 200
    assert response.json() == created


def test_get_missing_is_404(api):
    response = api.get("/api/entries/99")
    assert response.status_code == 404
    assert response.json() == {"detail": "Entry not found."}


# --- update ---


def test_update_changes_answers_and_tags(api, fake):
    entry_id = api.post("/api/entries", json=new_entry(tags=["stress"], suggested=["stress"])).json()["id"]
    response = api.put(
        f"/api/entries/{entry_id}",
        json={"answers": pairs("Better", "", "Bath"), "tags": ["Stress", " Nap "], "suggested_tags": ["nap"]},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["answers"] == saved("Better", "", "Bath")
    assert body["tags"] == ["stress", "nap"]
    assert body["suggested_tags"] == ["nap"]
    assert body["tag_sources"] == [{"tag": "stress", "source": "typed"}, {"tag": "nap", "source": "suggested"}]
    assert body["entry_date"] == "2026-01-05"  # the date never changes on edit


def test_update_null_keeps_suggested_tags(api, fake):
    entry_id = api.post("/api/entries", json=new_entry(tags=["nap"], suggested=["nap", "stress"])).json()["id"]
    response = api.put(f"/api/entries/{entry_id}", json={"answers": pairs("x"), "tags": ["nap"], "suggested_tags": None})
    assert response.json()["suggested_tags"] == ["nap", "stress"]
    response = api.put(f"/api/entries/{entry_id}", json={"answers": pairs("x"), "tags": ["nap"]})
    assert response.json()["suggested_tags"] == ["nap", "stress"]


@pytest.mark.parametrize(
    "answers",
    [
        list(reversed(pairs("a", "b", "c"))),  # same questions, different order
        pairs("a", "b")[:2],  # one question missing
        [{"question": "Your HRV was low. Why?", "answer": "a"}] + pairs("b", "c")[1:],
    ],
)
def test_update_changed_question_is_400(api, fake, answers):
    entry_id = api.post("/api/entries", json=new_entry()).json()["id"]
    response = api.put(f"/api/entries/{entry_id}", json={"answers": answers, "tags": []})
    assert response.status_code == 400
    assert response.json() == {"detail": "Unknown question."}
    assert fake.rows[0]["answers"] == saved(SECRET_ANSWER, "2pm", "Reading")


def test_update_blank_is_400(api, fake):
    entry_id = api.post("/api/entries", json=new_entry()).json()["id"]
    response = api.put(f"/api/entries/{entry_id}", json={"answers": pairs(" ", "", ""), "tags": []})
    assert response.status_code == 400
    assert response.json() == {"detail": "Answer at least one question to save."}
    assert fake.rows[0]["answers"] == saved(SECRET_ANSWER, "2pm", "Reading")


def test_update_missing_is_404(api):
    response = api.put("/api/entries/99", json={"answers": pairs("x"), "tags": []})
    assert response.status_code == 404
    assert response.json() == {"detail": "Entry not found."}


# --- delete ---


def test_delete_then_404(api, fake):
    keep = api.post("/api/entries", json=new_entry(date="2026-01-04")).json()["id"]
    gone = api.post("/api/entries", json=new_entry(date="2026-01-05")).json()["id"]
    response = api.delete(f"/api/entries/{gone}")
    assert response.status_code == 204
    assert response.content == b""
    assert [r["id"] for r in fake.rows] == [keep]
    response = api.delete(f"/api/entries/{gone}")
    assert response.status_code == 404
    assert response.json() == {"detail": "Entry not found."}


# --- database down ---


def test_database_error_is_503_without_details(signed_in, caplog):
    with patch("db.get_client", side_effect=RuntimeError(f"Failing row contains ({SECRET_ANSWER})")):
        with caplog.at_level("DEBUG"):
            response = TestClient(app).post("/api/entries", json=new_entry())
    assert response.status_code == 503
    assert response.json() == {"detail": "Couldn't reach the database. Try again."}
    assert SECRET_ANSWER not in response.text
    assert SECRET_ANSWER not in caplog.text


# --- suggest ---


def test_suggest_returns_tags_with_new_flag(api, fake, claude_on):
    fake.rows.append({"id": 50, **stored_row("2026-01-01", tags=["deadline"])})
    with patch("tagger.suggest_tags", return_value=[("low energy", False), ("espresso", True)]) as suggest:
        response = api.post("/api/tags/suggest", json={"pairs": pairs(SECRET_ANSWER, "4pm", "")})
    assert response.status_code == 200
    assert response.json() == {"tags": [{"tag": "low energy", "is_new": False}, {"tag": "espresso", "is_new": True}]}
    sent_pairs, known = suggest.call_args.args
    assert sent_pairs == [(Q1, SECRET_ANSWER), (Q2, "4pm"), (Q3, "")]
    assert known == tagger.known_tags(fake)
    assert "deadline" in known
    assert fake.rows[0]["id"] == 50 and len(fake.rows) == 1  # suggest saves nothing


def test_suggest_off_when_not_configured(api):
    with patch("tagger.is_configured", return_value=False), patch("tagger.suggest_tags") as suggest:
        response = api.post("/api/tags/suggest", json={"pairs": pairs(SECRET_ANSWER)})
    assert response.status_code == 503
    assert response.json() == {"detail": "Tag suggestions are off (no Claude API key)."}
    suggest.assert_not_called()


def test_suggest_tagger_error_is_503_without_answer_text(api, claude_on, caplog):
    with patch("tagger.suggest_tags", side_effect=tagger.TaggerError(tagger.FAILED)):
        with caplog.at_level("DEBUG"):
            response = api.post("/api/tags/suggest", json={"pairs": pairs(SECRET_ANSWER)})
    assert response.status_code == 503
    assert response.json() == {"detail": "Couldn't suggest tags right now. Type them instead."}
    assert SECRET_ANSWER not in response.text
    assert SECRET_ANSWER not in caplog.text


def test_suggest_unknown_question_sends_nothing(api, claude_on):
    body = {"pairs": [{"question": "Readiness was 58 today. How was your energy?", "answer": SECRET_ANSWER}]}
    with patch("tagger.suggest_tags") as suggest, patch("tagger.get_client") as claude:
        response = api.post("/api/tags/suggest", json=body)
    assert response.status_code == 400
    assert response.json() == {"detail": "Unknown question."}
    assert SECRET_ANSWER not in response.text
    suggest.assert_not_called()
    claude.assert_not_called()


def test_suggest_real_tagger_with_fake_claude(api, fake, claude_on):
    """End to end through tagger.suggest_tags with Claude's client mocked: only questions and answers are sent."""

    class Parsed:
        stop_reason = "end_turn"
        parsed_output = tagger.TagList(tags=["Low Energy", "espresso"])

    with patch("tagger.get_client") as get_client:
        get_client.return_value.beta.messages.parse.return_value = Parsed()
        response = api.post("/api/tags/suggest", json={"pairs": pairs(SECRET_ANSWER)})
    assert response.json() == {"tags": [{"tag": "low energy", "is_new": False}, {"tag": "espresso", "is_new": True}]}
    sent = get_client.return_value.beta.messages.parse.call_args.kwargs["messages"][0]["content"]
    assert sent == f"<question>{Q1}</question>\n<answer>{SECRET_ANSWER}</answer>"


def test_suggest_does_not_log_answer_text(api, claude_on, caplog):
    with patch("tagger.suggest_tags", return_value=[("stress", False)]):
        with caplog.at_level("DEBUG"):
            api.post("/api/tags/suggest", json={"pairs": pairs(SECRET_ANSWER)})
    assert SECRET_ANSWER not in caplog.text


# --- next night on each entry (issue #24) ---

CONNECTION = {"access_token": "test-access", "refresh_token": "test-refresh", "expires_at": "2999-01-01T00:00:00+00:00", "scope": "daily"}
MARKER_HRV = 63.75  # synthetic, distinctive, must never appear in logs


def night(date, sleep=None, readiness=None, hrv=None):
    return {"night_date": date, "sleep_score": sleep, "readiness": readiness, "avg_hrv": hrv}


def connected(rows, nights):
    client = FakeClient(rows=rows, connection=CONNECTION)
    client.tables["nights"] = list(nights)
    return client


def listed(client):
    with patch("db.get_client", return_value=client):
        return {e["entry_date"]: e["next_night"] for e in TestClient(app).get("/api/entries").json()["entries"]}


def test_next_night_in_every_state(signed_in):
    client = connected(
        [stored_row("2026-01-05"), stored_row("2026-01-06"), stored_row("2026-01-20")],
        # The 01-05 entry goes with the night dated 01-06. 01-07 is inside the fetched range with no night.
        [night("2026-01-06", 81, None, MARKER_HRV), night("2026-01-08", 70, 70, 40)],
    )
    assert listed(client) == {
        "2026-01-05": {"status": "linked", "night_date": "2026-01-06", "sleep_score": 81, "readiness": None, "avg_hrv": MARKER_HRV},
        "2026-01-06": {"status": "no_ring_data", "night_date": "2026-01-07"},
        "2026-01-20": {"status": "not_fetched", "night_date": "2026-01-21"},
    }


def test_next_night_not_connected_never_uses_sample_nights(signed_in):
    client = FakeClient(rows=[stored_row("2026-01-05")])
    client.tables["nights"] = [night("2026-01-06", 81, 80, 50)]  # ignored without a connection
    with patch("sample_data.load_nights") as sample:
        assert listed(client) == {"2026-01-05": {"status": "not_connected"}}
    sample.assert_not_called()


def test_nights_load_once_for_the_whole_list(signed_in):
    client = connected([stored_row(f"2026-01-0{d}") for d in range(1, 6)], [night("2026-01-02", 80, 80, 50)])
    with patch("links.load_stored_nights", wraps=__import__("links").load_stored_nights) as load:
        listed(client)
    assert load.call_count == 1


def test_get_create_and_update_carry_next_night(signed_in):
    client = connected([], [night("2026-01-06", 81, 79, 50)])
    with patch("db.get_client", return_value=client):
        api = TestClient(app)
        created = api.post("/api/entries", json=new_entry(date="2026-01-05")).json()
        assert created["next_night"]["status"] == "linked"
        assert api.get(f"/api/entries/{created['id']}").json()["next_night"]["readiness"] == 79
        updated = api.put(f"/api/entries/{created['id']}", json={"answers": pairs("x"), "tags": []}).json()
        assert updated["next_night"]["sleep_score"] == 81


def test_next_night_values_are_never_logged(signed_in, caplog):
    client = connected([stored_row("2026-01-05")], [night("2026-01-06", 81, 79, MARKER_HRV)])
    listed(client)
    assert str(MARKER_HRV) not in caplog.text


def listed_before(client):
    with patch("db.get_client", return_value=client):
        return {e["entry_date"]: e["night_before"] for e in TestClient(app).get("/api/entries").json()["entries"]}


def test_night_before_is_dated_the_same_as_the_entry(signed_in):
    client = connected(
        [stored_row("2026-01-06"), stored_row("2026-01-07"), stored_row("2026-01-20")],
        [night("2026-01-06", 72, 65, MARKER_HRV), night("2026-01-08", 70, 70, 40)],
    )
    assert listed_before(client) == {
        "2026-01-06": {"status": "linked", "night_date": "2026-01-06", "sleep_score": 72, "readiness": 65, "avg_hrv": MARKER_HRV},
        "2026-01-07": {"status": "no_ring_data", "night_date": "2026-01-07"},
        "2026-01-20": {"status": "not_fetched", "night_date": "2026-01-20"},
    }
    # The same entry's next night is the day after, unchanged.
    assert listed(client)["2026-01-06"]["night_date"] == "2026-01-07"


def test_night_before_not_connected(signed_in):
    assert listed_before(FakeClient(rows=[stored_row("2026-01-05")])) == {"2026-01-05": {"status": "not_connected"}}
