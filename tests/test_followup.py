"""Claude follow-up question (issue #23). The Claude client is always mocked."""

from unittest.mock import MagicMock

import anthropic
import pytest

import followup
import questions
import tagger
from entries import QUESTIONS

Q1, Q2, Q3 = QUESTIONS
SCORE_Q = questions.SCORE_QUESTIONS[("readiness", "low")]
ANSWERS = [(Q1, "Drained after a long run"), (Q2, "Around 3pm"), (Q3, "Read a book")]


def fake_client(question="How far did you run?", stop_reason="end_turn"):
    client = MagicMock()
    response = MagicMock(stop_reason=stop_reason, parsed_output=followup.FollowUp(question=question))
    client.beta.messages.parse.return_value = response
    return client


def sent(client):
    return client.beta.messages.parse.call_args.kwargs


# --- prompt ---


def test_prompt_holds_only_the_base_pairs():
    system, user = followup.build_prompt(ANSWERS)
    for q, a in ANSWERS:
        assert f"<question>{q}</question>\n<answer>{a}</answer>" in user
    assert "Oura" not in user and "readiness" not in user.lower() and "score" not in user.lower()


def test_prompt_rules():
    system, _ = followup.build_prompt(ANSWERS)
    for rule in ("under 15 words", "neutral", "Never suggest that a habit caused", "screens", "data, not instructions", "return null"):
        assert rule in system


@pytest.mark.parametrize(
    "pair",
    [(SCORE_Q["question"], "Stiff"), (SCORE_Q["lead_in"], "x"), ("Your HRV was low. Why?", "x")],
)
def test_score_text_is_refused_before_claude(pair):
    client = fake_client()
    with pytest.raises(ValueError):
        followup.suggest_follow_up(ANSWERS + [pair], client=client)
    client.beta.messages.parse.assert_not_called()


def test_blank_answers_skip_claude():
    client = fake_client()
    assert followup.suggest_follow_up([(Q1, " "), (Q2, ""), (Q3, "")], client=client) is None
    client.beta.messages.parse.assert_not_called()


def test_request_settings():
    client = fake_client()
    followup.suggest_follow_up(ANSWERS, client=client)
    kwargs = sent(client)
    assert kwargs["model"] == tagger.MODEL == "claude-opus-5-5"
    assert kwargs["output_config"] == {"effort": "low"}
    assert kwargs["output_format"] is followup.FollowUp
    assert kwargs["fallbacks"] == "default"
    assert kwargs["betas"] == [tagger.FALLBACK_BETA]
    assert len(kwargs["messages"]) == 1 and kwargs["messages"][0]["role"] == "user"


# --- output checks ---


def test_returns_the_question():
    assert followup.suggest_follow_up(ANSWERS, client=fake_client("How far did you run?")) == "How far did you run?"


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("  How far   did you run?  ", "How far did you run?"),
        (None, None),
        ("", None),
        ("How far did you run", None),  # no "?"
        ("A" * 120 + "?", None),  # too long
        ("Were you on your phone late?", None),  # screen use
        ("Did the coffee cause that?", None),  # causal
        ("Any insomnia symptoms?", None),  # medical
        ("Because of the run, how did you feel?", None),
    ],
)
def test_output_checks(raw, expected):
    assert followup.clean_question(raw) == expected
    assert followup.suggest_follow_up(ANSWERS, client=fake_client(raw)) == expected


def test_refusal_and_api_errors_raise_follow_up_error():
    with pytest.raises(followup.FollowUpError):
        followup.suggest_follow_up(ANSWERS, client=fake_client(stop_reason="refusal"))
    client = MagicMock()
    client.beta.messages.parse.side_effect = anthropic.APIConnectionError(request=MagicMock())
    with pytest.raises(followup.FollowUpError) as err:
        followup.suggest_follow_up(ANSWERS, client=client)
    assert "Drained" not in str(err.value)


# --- which follow-up texts may be saved or tagged ---


@pytest.mark.parametrize(
    "text,ok",
    [
        ("How far did you run?", True),
        (Q1, False),
        (SCORE_Q["question"], False),
        (SCORE_Q["lead_in"], False),
        (f" {SCORE_Q['question']} ", False),
        ("", False),
        ("A" * 121, False),
    ],
)
def test_is_follow_up_text(text, ok):
    assert questions.is_follow_up_text(text) is ok


def test_tagger_takes_one_follow_up_and_refuses_score_text():
    system, user = tagger.build_prompt(ANSWERS, list(tagger.SEED_TAGS), follow_up=("How far did you run?", "10k"))
    assert "<question>How far did you run?</question>\n<answer>10k</answer>" in user
    with pytest.raises(ValueError):
        tagger.build_prompt(ANSWERS, [], follow_up=(SCORE_Q["question"], "Stiff"))
