# Backend for the new UI (US06, v0.6.0)

See `docs/decisions/frontend_decision.md`. No secret values, journal text, or Oura values are recorded here.

## Settings (issue #16)

Runs on 2026-11-05, Python 3.9.6.

What changed:
- `config.get(name, default="")` reads a setting from the environment, loading `.env` once on first use. Environment variables win over `.env`.
- `db.get_client()`, `oura.get_settings()`, and `tagger.get_api_key()` read only through `config.get`. Their `st.secrets` fallbacks are gone.
- `db.get_client()` raises `RuntimeError("Supabase settings missing.")` when the URL or key is blank, instead of falling through to Streamlit.

Decided while building:
- `.env` loads lazily, on the first `config.get`, not at import. `tests/conftest.py` marks it as already loaded, so **tests never read the real `.env`**. Before this, any test run loaded the real keys into the test process, even though tests patched around them.
- Streamlit Community Cloud exposes root-level secrets as environment variables, so the live app needs no change. AC2 confirms this.
- The default Oura redirect stays `http://localhost:8501/callback/` until the API takes over the callback.

### Check 1 (AC3): only `app.py` imports Streamlit

`git grep -n "streamlit" -- db.py oura.py tagger.py entries.py nights.py sample_data.py config.py` returns nothing (exit 1). `links.py` is on `dev/14-link-nights` and has no Streamlit import either. `test_only_app_imports_streamlit` keeps it that way.

### Check 2 (AC4, AC5): tests

`tests/test_config.py`:
- `test_reads_environment_and_strips`, `test_default_when_missing`
- `test_reads_dotenv_and_environment_wins` (a temp `.env`), `test_dotenv_loaded_once`
- `test_db_raises_plain_error_without_settings` (AC4: plain message, no values, no client built), `test_db_uses_config_values`
- `test_only_app_imports_streamlit` (AC3)

Updated: `test_get_settings_reads_environment` (Oura) and `test_is_configured_reads_environment` (Claude) no longer stub `load_dotenv`.

`pytest`: 134 passed (7 new).

With the real `.env`, a one-off check printed only presence: all six settings present, Oura and Claude configured, and the Supabase client built. No values were printed.

### Check 3 (AC1, AC2): click-through

Pending:
- Locally: done by Ava on 2026-11-05. On http://localhost:8501 (`dev/16-config`), past entries, Oura Refresh, and Suggest tags all work as before.
- Live: dropped on 2026-11-05 by Ava's decision. The Streamlit app won't be the live version of Patterns; the live URL will be the Render deploy of the new UI (US06). AC2 no longer applies.

## API skeleton (issue #17)

Runs on 2026-11-05, Python 3.9.6, FastAPI 0.128.8, uvicorn 0.39.0, supabase 2.32.0.

What it does:
- `GET /api/health` returns `{"status": "ok"}` with no sign-in, for the host's health check.
- `require_user` checks every protected route:
  - It reads `Authorization: Bearer <token>`.
  - It asks Supabase whether the token is valid (`auth.get_user(token)`), which works with both current and legacy signing keys.
  - It allows only the user whose ID matches `ALLOWED_USER_ID`.
- `GET /api/me` returns `{"signed_in": true}` and nothing else: no email, no IDs.
- CORS allows only the Vite dev server, `http://localhost:5173`.

Decided while building:
- A missing or non-Bearer header is refused before Supabase is called.
- If Supabase can't be reached or isn't configured, the answer is 503 "Couldn't check sign-in. Try again.", not 401. A 401 would wrongly tell Ava to sign in again. A token Supabase rejects is still 401.
- A blank `ALLOWED_USER_ID` refuses everyone (403), so a missing setting never opens the API.

### Check 1 (AC1): the API starts

`uvicorn api.main:app --port 8000` started. Against the real `.env`:

```
GET /api/health                                  {"status":"ok"}
GET /api/me (no header)                          {"detail":"Sign in required."} HTTP 401
GET /api/me (Bearer not-a-real-token)            {"detail":"Sign in required."} HTTP 401
```

The made-up token was checked by the real Supabase project and rejected. The server log shows only method, path, and status; the token does not appear in it.

### Check 2 (AC2 to AC5): tests

`tests/test_api.py`:
- `test_health_needs_no_sign_in`
- `test_me_without_bearer_token_is_401`: four header cases, and Supabase isn't called (AC2).
- `test_rejected_token_is_401`, `test_no_user_in_response_is_401`
- `test_supabase_unreachable_is_503`, `test_missing_supabase_settings_is_503`
- `test_other_account_is_403` (AC3), `test_blank_allowed_user_is_403`
- `test_ava_signed_in` (AC4)
- `test_api_does_not_log_token_or_ids`, and every refusal test checks that the response has no token, ID, or email.
- `test_cors_allows_vite_dev_server`, `test_cors_refuses_other_origins`

`pytest`: 149 passed (15 new). Supabase is always mocked.

### Check 3: real sign-in

Waits for the frontend skeleton issue, which adds a sign-in screen. Until then, AC4 is covered by tests.

Done by Ava on 2026-11-05: http://localhost:8000/api/health shows `{"status":"ok"}`. `ALLOWED_USER_ID` is not in `.env` yet (checked for presence only); setting it, and creating a Supabase Auth user if needed, moves to the frontend skeleton issue.

## Entry and tag routes (issue #19)

Built on 2026-11-12, Python 3.9.6, FastAPI 0.128.8. Every route below needs sign-in (`require_user`, set once on each router).

What it does:
- `GET /api/questions` returns `{"questions": [...]}`, the three fixed questions from `entries.QUESTIONS`.
- `GET /api/entries` returns `{"entries": [...]}`, newest first. Each entry has `id`, `entry_date`, `answers`, `tags`, `suggested_tags`, and `tag_sources` as `[{"tag", "source"}]`, where source is `suggested` or `typed`.
- `GET /api/entries/{id}` returns one entry, or 404 "Entry not found."
- `POST /api/entries` saves a new entry and returns it with 201. It refuses an unknown question (400 "Unknown question."), all-blank answers (400 "Answer at least one question to save."), and a date already used (409 "You already have an entry for this date. Edit it in Past entries."). Tags and suggested tags are cleaned like the Streamlit tags box: lowercase, trimmed, no blanks or repeats.
- `PUT /api/entries/{id}` changes answers and tags. The questions must be the stored ones, in the same order (otherwise 400 "Unknown question."). `suggested_tags: null`, or leaving it out, keeps the stored suggestion. The date never changes.
- `DELETE /api/entries/{id}` returns 204, or 404 if the entry is missing.
- `POST /api/tags/suggest` takes `{"pairs": [{"question", "answer"}]}` and returns `{"tags": [{"tag", "is_new"}]}` from `tagger.suggest_tags`, with the known tags from saved entries. It saves nothing. Without a Claude key it's 503 "Tag suggestions are off (no Claude API key)."; a Claude failure is 503 "Couldn't suggest tags right now. Type them instead."

Decided while building:
- `require_user` moved to `api/auth.py` so the routers can use it without a circular import. `api.main` still re-exports it.
- An unknown question is refused before anything else on Suggest tags, so it never reaches Claude, even if the key is set.
- FastAPI's default 422 response echoes the request body back, which could include journal text. The API now answers any malformed request with 422 "Invalid request." and nothing else.
- Database errors can carry row values (Postgres "Failing row contains ..."). `api/storage.py` turns any unexpected database error into 503 "Couldn't reach the database. Try again." and logs only the error type.
- A blank `answers` list counts as all blank (400), the same as three empty answers.
- `FakeClient` moved from `tests/test_app.py` to `tests/fakes.py`, so the Streamlit and API tests share it.

### Check 1 (AC1 to AC6): tests

`tests/test_api_entries.py` (Supabase faked with `FakeClient`, `require_user` overridden with `app.dependency_overrides`, `tagger.suggest_tags` or Claude's client mocked):
- Sign-in (AC3): `test_every_route_needs_sign_in`, for all seven routes; nothing is saved and nothing goes to Claude.
- Questions: `test_questions`
- Create (AC1): `test_create_returns_201_with_saved_entry`, `test_create_same_date_is_409`, `test_create_blank_is_400` (three cases), `test_create_unknown_question_is_400` (AC4), `test_create_normalizes_tags`, `test_create_bad_date_is_422_without_answer_text` (AC5)
- List and get (AC1): `test_list_newest_first_with_tag_sources`, `test_list_empty`, `test_get_found`, `test_get_missing_is_404`
- Update (AC1): `test_update_changes_answers_and_tags`, `test_update_null_keeps_suggested_tags`, `test_update_changed_question_is_400` (reordered, missing, and replaced question), `test_update_blank_is_400`, `test_update_missing_is_404`
- Delete (AC1): `test_delete_then_404`
- Database down (AC5): `test_database_error_is_503_without_details`
- Suggest (AC2): `test_suggest_returns_tags_with_new_flag`, `test_suggest_off_when_not_configured`, `test_suggest_tagger_error_is_503_without_answer_text` (AC5), `test_suggest_unknown_question_sends_nothing` (AC4), `test_suggest_real_tagger_with_fake_claude` (only the question and answer are sent), `test_suggest_does_not_log_answer_text` (AC5)
- Logs (AC5): `test_create_does_not_log_answer_text`, plus `caplog` checks in the database and Suggest tests.

`pytest -q`: 185 passed (36 new), with no real Supabase, Oura, or Claude (AC6).

### Check 2: route list

Done by Claude on 2026-11-12: `uvicorn api.main:app --port 8000` started without error. The OpenAPI route list shows `GET /api/health`, `GET /api/me`, `GET /api/questions`, `GET /api/entries`, `POST /api/entries`, `GET`, `PUT`, and `DELETE /api/entries/{entry_id}`, and `POST /api/tags/suggest`. Without sign-in, all seven new routes return 401 "Sign in required." The server log shows only method, path, and status.

Done by Ava on 2026-11-12: opened the API docs page (served from `dev/19-entry-routes` on port 8001, because 8000 was running the #20 branch) and screenshotted the route list: all nine routes and their request schemas (`NewEntry`, `EntryChanges`, `Pair`, `SuggestRequest`), with no data shown. Screenshot reviewed in session, not committed.

## Nights route (issue #21)

Built on 2026-11-12 for the Tonight screen. Read-only; refresh, connect, and disconnect come in the Oura settings issue.

What it does:
- `GET /api/nights` returns `{"source": "oura" | "sample", "nights": [{"date", "sleep_score", "readiness", "avg_hrv"}], "counted": N}`, from `nights.load_display_nights` (the last 14 stored nights when connected, the sample nights otherwise), oldest first. A missing value stays `null`, never 0. `counted` is the number of nights with at least one value.
- `GET /api/tags/status` returns `{"on": true | false}`, so the screen can hide Suggest tags when there's no Claude key.
- Both need sign-in. A database error is 503 "Couldn't reach the database. Try again." with nothing logged but the error type.
- Oura values go only to the browser. These routes never call the tagger or Claude.

### Check: tests

`tests/test_api_nights.py` (Supabase faked, synthetic values only):
- `test_needs_sign_in`, for both routes
- `test_sample_when_not_connected`: stored nights are never shown without a connection
- `test_oura_nights_oldest_first_when_connected`
- `test_missing_values_stay_null_and_empty_nights_are_not_counted`
- `test_connected_with_no_nights_falls_back_to_sample`
- `test_database_error_is_503_without_values`
- `test_nights_never_logs_values_or_calls_claude`
- `test_tags_status`, on and off

`pytest -q`: 218 passed (10 new). With the API running, both routes return 401 "Sign in required." without a token.

## Score-aware questions (issue #22)

Built on 2026-12-03 on `dev/22-score-questions`. Source: PRD FR-2 and section 7.

What it does:
- **`questions.py`** (new) picks at most one extra question a night from a fixed set. `LOW = 70` and `HIGH = 85`.
  - Any score under 70: the lower score's "low" question.
  - Otherwise, any score of 85 or more: the higher score's "high" question.
  - Readiness wins a tie. A missing score is skipped, never treated as 0. HRV never triggers.
  - `all_questions()` is the 3 base questions plus the 4 score questions.
- **`GET /api/questions?date=YYYY-MM-DD`** (the date defaults to today) returns `{"questions": [{"question", "lead_in", "kind"}]}`: the 3 base questions (`kind: "base"`, `lead_in: null`), then the score question if there is one.
  - The night is the stored Oura night dated the same as the entry. Oura's `day` is the date sleep ended, so it's "this morning."
  - Only a real Oura connection counts. Not connected, sample nights, or no ring data for that date all give the base 3.
  - A database error is 503 "Couldn't reach the database. Try again." Scores are never logged.
- **Saving** stores each pair as `{"question", "answer", "kind", "lead_in"}`. Entries from before #22 read back as `kind: "base"`, `lead_in: null`.
  - Create refuses (400 "Unknown question.") any of these: an unknown question, a base question with a lead-in or marked `score`, a score question without its own lead-in, more than one score question, or a repeated question.
  - Edit keeps each pair's saved `kind` and `lead_in` and changes only the answers.
- **`/api/tags/suggest`** still accepts only the 3 base questions. Any pair with a score question, `kind: "score"`, or a lead-in is 400, and Claude is never called. `tagger._clean_pairs` is unchanged.
- **Streamlit:** past entries with a score pair open, edit, and save. Edit keeps `kind` and `lead_in`. Suggest tags in edit sends only the base pairs. This fixed two bugs found while building: save used to rebuild each pair from just question and answer, and edit Suggest would have failed on the score question.

Why the score question never goes to Claude: it appears only on low or great nights, so its question, lead-in, and answer all say something about the scores. That's derived from Oura data (Oura API agreement Sec. 4(d)).

### Check: tests

- `tests/test_questions.py` (new):
  - every band and boundary (69/70, 84/85), both low, both high, ties, low beats high, one or both scores missing, `None`, the response shape
  - `all_questions()`
  - neutral wording (no "because", "cause", "should", "bad", "good", "why")
  - the web fallback list matches `entries.QUESTIONS` word for word
- `tests/test_api_questions.py` (new):
  - sign-in required
  - the base 3 for: not connected, sample data, no ring data, a mid-range night, and other dates' nights
  - low and high nights add the right question; the date defaults to today; a bad date is 422
  - a database error is 503 with no score in the logs
  - save and read back a score pair; edit keeps `kind` and `lead_in`; old entries read as base
  - six kinds of bad pair refused; two score questions refused; a repeated question refused
  - Suggest with a score pair in four shapes is 400 with Claude never called
- `tests/test_app.py`: 2 new Streamlit tests, an entry with a score pair opens, edits, and saves with `kind` and `lead_in` kept, and edit Suggest sends only base pairs. Both fail on the old `app.py` and pass on the new one.
- `tests/test_api_entries.py`: updated for the new pair shape.

`pytest -q`: 273 passed (53 new).

## The nights before and after each entry (issue #24)

Built on 2026-12-03 on `dev/24-past-entries`, for the Past entries screen.

What it does:
- Every entry the API returns (`GET /api/entries`, `GET /api/entries/{id}`, and the bodies of create and update) has two fields from `links.link_entries`:
  - `night_before`: the night dated D, the same as the entry. Oura dates a night by the morning it ends, so this is the sleep that set up the day. Added 2026-12-03 (Ava).
  - `next_night`: the night dated D + 1, the sleep after the day. Patterns (FR-5) use this one.
- `links.link_entries` takes `offset_days` (1 by default, the night after; 0 for the night before). Streamlit's calls are unchanged.
- Both fields use the same shapes:
  - `{"status": "linked", "night_date", "sleep_score", "readiness", "avg_hrv"}`. A missing value stays `null`, never 0.
  - `{"status": "no_ring_data", "night_date"}`: a fetch covered that date and Oura had nothing.
  - `{"status": "not_fetched", "night_date"}`
  - `{"status": "not_connected"}`. Sample nights are never used.
- The stored nights are loaded once per request, not once per entry, for both fields.
- Oura values go only to the browser, never to Claude, and are never logged.

### Check: tests

`tests/test_api_entries.py`, 7 new:
- `test_next_night_in_every_state`
- `test_next_night_not_connected_never_uses_sample_nights`
- `test_nights_load_once_for_the_whole_list`
- `test_get_create_and_update_carry_next_night`
- `test_next_night_values_are_never_logged`
- `test_night_before_is_dated_the_same_as_the_entry`, in every state
- `test_night_before_not_connected`

`pytest -q`: 227 passed.

## Oura settings routes (issue #25)

Built on 2026-12-03 on `dev/25-oura-settings`. New `api/oura_routes.py`. Every route needs sign-in.

What it does:
- `GET /api/oura/status` returns `{"configured", "connected", "last_updated"}`. `last_updated` is the newest `fetched_at` (ISO 8601) or `null`.
- `POST /api/oura/connect` returns `{"url"}` for Oura's sign-in page, built with the new UI's return address. Not configured: 409 "Oura isn't set up on this server."
- `POST /api/oura/callback` with `{"code", "state"}` finishes the sign-in and saves the connection.
  - The code comes in the request body, never a query string, so it never lands in the API's request log.
  - A state can be used only once. A wrong or expired one is 400 "Sign-in expired or didn't match. Try Connect again." and saves nothing.
  - Oura unreachable: 503 "Couldn't reach Oura. Try Connect again."
- `POST /api/oura/refresh` runs `oura.sync_nights` and returns `{"updated", "last_updated"}`.
  - Not connected or expired: 409 with Oura's plain message.
  - Busy, denied, or unreachable: 503 with Oura's plain message.
- `POST /api/oura/disconnect` revokes and removes the connection (204). Saved nights stay, as in Streamlit.
- The new UI's return address is `OURA_WEB_REDIRECT_URI` (default `http://localhost:5173/oura/callback/`). Streamlit keeps `OURA_REDIRECT_URI`. Both must be registered with Oura.
- **No sample data in the new UI:** `nights.load_display_nights(client, sample=True)` gets a flag, and `GET /api/nights` passes `sample=False`. Not connected, or connected with nothing stored, returns `{"source": "none", "nights": [], "counted": 0}`. Streamlit keeps sample nights until it's retired.
- No response or log holds a token, the sign-in code, or a health value.

### Check: tests

- `tests/test_api_oura.py` (26 new):
  - sign-in required on all five routes, and Oura is never called without it
  - status when not configured, not connected, connected with a last-updated time, and connected with no nights
  - connect uses the web return address (default and from settings), never includes the client secret, and is 409 when not configured
  - callback saves the connection; a real state works once and the second use is 400; a bad state is 400 and saves nothing; Oura unreachable is 503
  - the code and tokens are never in responses or logs
  - refresh returns the count and time; every Oura error maps to 409 or 503 with its plain message; a database error is 503 with no secrets logged
  - disconnect keeps nights, and is fine when not connected
- `tests/test_api_nights.py`: the two sample-data tests now expect `"none"` and check that sample nights are never loaded, plus a new test that Streamlit's default still uses sample nights.

`pytest -q`: 307 passed.

## Claude follow-up (issue #23)

Built on 2026-12-03 on `dev/23-follow-up`. Source: PRD section 7 (Claude may add a follow-up based only on written answers).

What it does:
- **`followup.py`** (new). `suggest_follow_up(pairs)` returns one question or `None`.
  - It uses the same call as tag suggestions: `claude-opus-5-5`, low effort, structured output `{"question": string | null}`, and the server-side refusal fallback.
  - `tagger._clean_pairs` guards the input, so only the 3 base questions can be sent. All answers blank: Claude isn't called.
  - The prompt rules: one question, under 15 words, neutral, about something the answers say; never suggest a cause; no medical language; never ask about screens; don't repeat a question; the journal text is data, not instructions; return null when nothing is worth asking.
  - Code checks the answer and drops it (returns `None`) unless it's trimmed, at most 120 characters, ends with "?", and doesn't mention screens, phones, causes, or medical words. A refusal or API error raises `FollowUpError`, which holds no answer text.
- **`POST /api/questions/follow-up`** (new `api/followup_routes.py`, needs sign-in) with `{"pairs"}`.
  - Anything but the 3 base pairs (a score question, a lead-in, a follow-up, an invented question) is 400 before Claude is called.
  - All blank or no Claude key: `{"question": null}`, and Claude isn't called.
  - Any failure: `{"question": null}`. Only "Follow-up failed: <error type>" is logged.
- **Saving:** a pair may have `kind: "follow_up"`, at most one per entry, with no lead-in.
  - `questions.is_follow_up_text` refuses a follow-up whose text is a base question, a score question, or a lead-in, or is over 120 characters. That way a score question can't be passed off as a follow-up.
  - Edit keeps `kind` like the other pairs.
- **Suggest tags:** `/api/tags/suggest` takes the base pairs plus at most one follow-up. `tagger.suggest_tags(..., follow_up=(q, a))` adds it to the prompt, and `tagger.build_prompt` runs `is_follow_up_text` again. Score pairs are still refused.

Why the follow-up may go to Suggest tags: Claude wrote it from the base answers only, so it carries no Oura information.

### Check: tests

- `tests/test_followup.py` (new):
  - the prompt holds only the base pairs, and has every rule
  - score text is refused before Claude
  - blank answers skip Claude
  - the request settings (model, effort, structured output, fallback)
  - the output checks: spacing trimmed, null, no "?", too long, screen use, causal, medical
  - refusal and API errors raise `FollowUpError` with no answer text
  - `is_follow_up_text` cases; the tagger takes one follow-up and refuses score text
- `tests/test_api_followup.py` (new):
  - the route: sign-in; returns the question with only base pairs sent; 5 kinds of non-base pair are 400 before Claude; blank and no key skip Claude; 3 kinds of error give null and log only the type
  - saving: save and edit a follow-up; 5 bad follow-ups refused; two refused; a score question plus a follow-up is fine
  - Suggest: one follow-up accepted and passed along; none when absent; 4 bad cases refused before Claude; the real tagger prompt holds the follow-up and no lead-in

Proof: letting any text pass as a follow-up fails 8 tests. It was reverted.

`pytest -q`: 361 passed (54 new).

### Check: real Claude (AC6)

`scripts/check_follow_up.py` runs the first 5 synthetic nights in `tests/fixtures/tag_cases.json` against the real API. It prints each night's answers, the follow-up it wrote (or none), and the cost per night. Run by hand only. Results go in `docs/features/tags.md`.

## Demo data (issue #28)

Built on 2026-12-03 on `dev/28-demo-data`. Decided by Ava: made-up data goes only into the separate `patterns-demo` Supabase project. Her own project is left alone.

What it does:
- **`demo_data.py`** (pure) `build(today)` returns made-up rows for the 3 weeks ending `today`. It's seeded, so it's the same for a given date.
  - 21 nights, with one gap for no ring data, and 20 entries, with one evening skipped.
  - Entries use the new questions (#27). On low or great mornings they add a score question (#22), and 3 have a follow-up (#23).
  - Tags come from the seed tags, mostly marked as suggested. Only the tracked habits appear: caffeine, workouts, stress, naps, and the last hour before bed.
  - In this made-up data, late caffeine, late workouts, late screens, late meals, and stress nudge the next night down, and reading and meditation nudge it up, plus noise. This is so the dashboard has something to show, never a claim about real causes.
- **`scripts/seed_demo.py`** (run by hand) reads only `.env.demo`, which is gitignored. It refuses, changing nothing, if:
  - `.env.demo` is missing or holds placeholders
  - its URL is the same as `.env`'s, which is Ava's project
  - a table is missing (it says to run migrations 0002 to 0005 in the demo SQL Editor)
  - the project holds an Oura connection that isn't the demo placeholder

  Otherwise it clears the demo entries, nights, and connection, then writes the made-up data and a placeholder connection (`demo-not-a-real-token`) so the app shows the nights. It prints counts only, and it's safe to rerun.
- **Demo mode** (`PATTERNS_DEMO=true`, set on the demo copy only):
  - `/api/nights` returns `source: "demo"`.
  - `/api/oura/status` returns `demo: true, configured: false`. Connect, callback, refresh, and disconnect are 409 "Oura is off in the demo."
  - The web shows "Demo data. Not real Oura data." under the scores, and "Oura is off in the demo." with no Oura buttons, on Tonight and in the menu.

Tests:
- `tests/test_demo_data.py` (23):
  - the builder: same output for the same date; three weeks ending today with the gap and the skipped evening; dates follow the run day; every entry passes the app's own save checks; score pairs only on low or great mornings; 3 follow-ups; realistic values; no excluded topic; the made-up pattern is there
  - every refusal, including "nothing changed"
  - clear, then write, then rerun
  - demo mode in the API, and the `PATTERNS_DEMO` values
- Vitest: the demo labels on Tonight and in the menu. This test caught a real bug: the placeholder connection counted as connected, so Tonight still showed a Refresh button. It's now hidden in the demo.

Proof: turning off the real-connection check fails 1 test, and turning off the same-project check fails 1. Both were reverted.

`pytest -q`: 407 passed. `npm test`: 113 passed.

### Seed run (2026-12-03)

Ava created the `patterns-demo` project and ran migrations 0002 to 0005 in its SQL Editor.
- **First seed attempt:** refused, with nothing changed. The tables weren't visible yet, then the API answered `42501 permission denied`. Newer Supabase projects don't grant new tables to the API roles automatically, so the app's secret key (service_role) couldn't use them. Ava's older project has these grants.
- **Fix:** new migration `0006_grant_service_role.sql` grants the three tables only to service_role. The browser's publishable key still gets nothing, and RLS stays on with no policies. Ava ran it in the demo project.
- **Any new Supabase project needs 0002 to 0006.** It's safe to run 0006 on a project that already has the grants.

Result of `scripts/seed_demo.py`: "Seeded patterns-demo: 20 entries and 21 nights, 2026-11-12 to 2026-12-03, plus the placeholder Oura connection. All made up."

Read back through the app's own code:
- Tonight shows the 14 latest nights, ending 2026-12-03.
- 19 entries link to a next night with values, and 1 shows "No ring data".
- 7 entries have a score question and 3 have a follow-up.
- Nothing mentions the excluded topic.

## Patterns dashboard (issue #29)

Built on 2026-12-03 on `dev/29-patterns-dashboard`. Source: PRD FR-6 and FR-7.

What it does:
- **`patterns.py`** (new, pure app code). `summarize(entries, nights, today, days=14)` returns:
  - the 14 nights ending today, oldest first, each with its scores and the tags from the evening before. The entry dated D goes with the night dated D + 1. A missing night or value is `None`, a gap, never 0.
  - `averages`: each `{"avg", "nights"}`, over nights with a value
  - `tags`: one card per tag with at least 3 nights with it and 3 without. Each score's average is given with the tag and without it, each with its own count. "Without" means nights after an evening that has an entry without the tag: a night with no entry says nothing either way. Sorted by night count, then name.
  - `too_few`: every other tag, with both counts, so "11 with, 1 without" reads as too few to compare, not as missing
- **`GET /api/patterns`** (new `api/patterns_routes.py`, needs sign-in). Not connected: `{"source": "none"}`, never sample data. The demo copy gives `source: "demo"`. A database error is 503, and no values are logged.
- Nothing here goes to Claude, and the module never words a cause.

Tests: `tests/test_patterns.py` (16):
- the 14-night window; tags from the evening before; gaps never 0
- no-ring nights out of every count; the card numbers; "other nights" need an entry
- the 3-and-3 rule and sorting; a missing value drops only out of its own average
- the demo pattern shows; no cause wording or Claude in the module
- the route: sign-in, not connected (never sample), connected, demo, 503, no value in logs

Proof:
- Counting nights with no entry as "other nights" fails 2 tests.
- That was reverted.

`pytest -q`: 423 passed.

## Tag statistics (issue #33)

Built on 2026-12-10 on `dev/33-tag-stats`. Decided by Ava: Welch's t-test with guard rails.

What it does (`patterns.py`, `GET /api/patterns` adds `tests`):
- `tag_tests(entries, stored_nights, to)`: for each tag and each score, nights after the tag vs other nights (after an entry without the tag), over **every** stored night up to `to`, not only the 14-day window. Nights with no entry the evening before, no ring data, or after `to` are left out; missing values are skipped, never 0.
- A score is tested only with 5 or more nights on each side. Otherwise `result` is `too_few` and `p` is `None`.
- Welch's t-test gives a two-sided p. p is Holm-adjusted across the tags tested for that score. Under 0.05: `unlikely_chance`; otherwise `could_be_chance`.

Decided while building:
- **Plain Python, no SciPy.** The p-value uses the regularized incomplete beta function (continued fraction, `math.lgamma`). It matches `scipy.stats.ttest_ind(equal_var=False)` (SciPy 1.13.1, run in a scratch folder outside the app) to within 1e-6 relative on 6 cases, from 2-value groups to t = -200. SciPy would have added a large install for the grader.
- With no spread on either side there's nothing to test; if both sides are flat at all, the result is "could be chance" (p = 1), never a division by zero.
- A tag on every night has no "other nights", so it's too few to test.

Tests (`tests/test_patterns.py`, synthetic): `test_welch_matches_scipy` (6), `test_welch_needs_two_values_a_side_and_some_spread`, `test_holm_worked_example`, `test_tag_tests_use_every_stored_night_and_report_the_span`, `test_tag_tests_result_counts_and_holm`, `test_five_and_five_rule`, `test_two_testable_tags_are_holm_adjusted_together` (each tag alone p about 0.028 and 0.026; together 0.0512, so "could be chance"), `test_close_scores_read_could_be_chance`, `test_no_entry_and_no_ring_nights_are_left_out_and_future_nights_too`, `test_no_nights_at_all`, and the route test now checks `tests`.

Proof: dropping the 5-and-5 rule fails 1 test; dropping Holm fails 1 (the two-tag test, added after the first proof showed no test covered it). Both restored.

Demo data (seeded 2026-12-10, 19 testable nights): stress reads "unlikely to be chance alone" for readiness and HRV, late screens for HRV; most others "could be chance"; tags under 5 nights, and caffeine (18 with, 1 without), "too few nights to test".

`pytest`: 460 passed (15 new).

## `.env` files stay out of the Docker image in every folder (issue #36)

Fixed 2026-12-10 before submitting. `.dockerignore` had only root-level `.env` and `.env.*` rules, so a local `docker build` copied `web/.env.local` (the Supabase URL and publishable key, no secret) into the build. Added `**/.env` and `**/.env.*`. Render builds from Git, where that file doesn't exist, so the live sites were never affected.

Checked with a throwaway build that lists the copied files: the old `.dockerignore` copied `web/.env.example` and `web/.env.local`; the new one copies neither. `test_dockerfile_and_dockerignore` requires the new lines and failed without them. `pytest` 460 passed, `npm test` 143 passed.

