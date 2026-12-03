"""Run the Claude follow-up against the real Claude API on synthetic nights (issue #23, AC6).

Run by hand only: .venv/bin/python scripts/check_follow_up.py
Uses the first 5 cases in tests/fixtures/tag_cases.json (synthetic answers). It never reads
Supabase, entries, or Oura data, and sends only the 3 base questions and those answers.
It costs real money (about a cent or two in total).
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import followup  # noqa: E402
import tagger  # noqa: E402
from entries import QUESTIONS  # noqa: E402

CASES = ROOT / "tests" / "fixtures" / "tag_cases.json"
NIGHTS = 5
PRICE_IN, PRICE_OUT = 4.00, 20.00  # claude-opus-5-5, $ per million tokens


class CountingClient:
    """Wraps the real client to add up token usage. Does not record answers or responses."""

    def __init__(self, client):
        self._client = client
        self.calls = self.tokens_in = self.tokens_out = 0
        self.beta = self
        self.messages = self

    def parse(self, **kwargs):
        response = self._client.beta.messages.parse(**kwargs)
        self.calls += 1
        self.tokens_in += response.usage.input_tokens
        self.tokens_out += response.usage.output_tokens
        return response


def main():
    if not tagger.is_configured():
        sys.exit("No ANTHROPIC_API_KEY in .env.")
    cases = json.loads(CASES.read_text())["cases"][:NIGHTS]
    client = CountingClient(tagger.get_client())
    asked = 0
    for case in cases:
        pairs = list(zip(QUESTIONS, case["answers"]))
        try:
            question = followup.suggest_follow_up(pairs, client=client)
        except followup.FollowUpError:
            question, note = None, " (Claude failed)"
        else:
            note = ""
        asked += question is not None
        print(f"{case['name']}{note}")
        for q, a in pairs:
            print(f"      {q} {a or '(blank)'}")
        print(f"   -> follow-up: {question or '(none)'}\n")
    cost = client.tokens_in * PRICE_IN / 1e6 + client.tokens_out * PRICE_OUT / 1e6
    per_night = cost / client.calls if client.calls else 0
    print(f"{asked} of {len(cases)} nights got a follow-up. {client.calls} Claude calls, "
          f"{client.tokens_in} input and {client.tokens_out} output tokens, "
          f"about ${cost:.4f} total (${per_night:.4f} per night), model {tagger.MODEL}.")


if __name__ == "__main__":
    main()
