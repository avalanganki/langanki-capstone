# Web app (US06, v0.6.0)

The new Patterns UI in `web/`. See `docs/decisions/frontend_decision.md` and `docs/design/themes.md`. Live on Render as `patterns-journal` and `patterns-demo` since #30 (see "Live on Render" below and `docs/deploy.md`). No secret values, emails, journal text, or Oura values are recorded here.

## Skeleton (issue #18)

Built on 2026-11-12, Node 26.13.0, Vite 8.3, React 19.3, TypeScript 7.0, Vitest 5.1, supabase-js 2.119.

What it does:
- `npm run dev` serves the app on http://localhost:5173 and forwards `/api` to the FastAPI server on port 8000, so the browser only ever calls its own origin.
- Signed out: the sign-in screen. An email field and "Send sign-in link" call `signInWithOtp` with `shouldCreateUser: false`, then show "Check your email for a sign-in link." A failure shows "Couldn't send the link. Try again." The email is cleared once the link is sent.
- Signed in: the app calls `/api/me`.
  - OK: the night-sky Tonight header with today's date, "Signed in.", and "Sign out".
  - 403: signs out and shows "This account can't use Patterns." on the sign-in screen.
  - Anything else: the API's own message (for example "Couldn't check sign-in. Try again.").
- `src/api.ts` `apiGet(path)` adds `Authorization: Bearer <access token>` from the Supabase session and throws `ApiError` with the API's `detail` on a non-2xx answer. If the API can't be reached, or answers with something that isn't JSON, the message is "Couldn't reach Patterns. Try again."
- `src/theme.css` holds the `themes.md` colours as CSS custom properties (`--night`, `--cocoa`, `--mauve`, `--rose`, `--amber`, `--cream`, `--blush`, `--dim`, `--placeholder`, `--cream-border`, `--bar2`), plus Fraunces and Nunito Sans from Google Fonts.

Decided while building:
- If the Supabase settings are missing, the app shows "Sign-in isn't set up yet. Add the Supabase settings to .env (see the README)." (#35; it named `web/.env.local` until then) instead of a blank page, because `createClient` throws on an empty URL.
- The "not allowed" message is shown on the sign-in screen after sign-out, so it stays visible once the session is gone.
- Errors on dark use blush text with an amber bar on the left, so amber marks caution without being the text colour.
- The template's lint warnings are fixed: `formatToday` moved to `src/dates.ts`, and the `/api/me` result is stored per access token instead of being reset inside an effect.
- Added `@testing-library/user-event` as a dev dependency to type into and click the form in tests.

### Setup (Ava, once)

1. Supabase, Authentication, then Users: add Ava's user by email. Put its user ID in the root `.env` as `ALLOWED_USER_ID=`.
2. Authentication, then Sign In / Providers: turn off "Allow new users to sign up".
3. Authentication, then URL Configuration: add `http://localhost:5173` to Redirect URLs.
4. Copy `web/.env.example` to `web/.env.local` and fill in `VITE_SUPABASE_URL` and the **publishable** key. The secret key never goes in `web/`.

### Check 1 (AC1, AC2, AC4, AC5): sign in on a phone-sized window

Done by Ava on 2026-11-12: completed the Supabase setup (user added, `ALLOWED_USER_ID` set, `web/.env.local` with the publishable key), signed in on http://localhost:5173, and saw the Tonight header with "Signed in." Outlook was down, so she signed in with a password (issue #20) instead of the magic link. The account check through `/api/me` is the same for both. Ava approved merging on that basis. The magic-link delivery retest was moved to the backlog on 2026-11-12.

Done by Claude on 2026-11-12, without real Supabase: with `npm run dev` and the API running, http://localhost:5173 loads, `/api/health` through the proxy returns `{"status":"ok"}`, and `/api/me` through the proxy returns 401 "Sign in required.". Rendered in a 360px-wide frame, the sign-in screen and the setup message fit with no sideways scroll, and the text on dark is blush. Screenshots reviewed in session, not committed.

### Check 2 (AC3): sign-ups off

Done by Ava on 2026-11-12: confirmed "Allow new users to sign up" is off in Supabase. No screenshot. The API already refuses any account but `ALLOWED_USER_ID` (403, issue #17).

### Check 3 (AC6): no secrets committed

`.gitignore` now covers `node_modules/`, `web/dist/`, `.env.local`, and `.env.*.local`. `web/` reads only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. `git grep -n "sb_secret_" -- web` returns nothing (exit 1).

### Check 4 (AC7): tests

`npm test` (Vitest, `src/supabase.ts` and `fetch` mocked through `src/test/supabaseMock.ts`):

```
 ✓ src/api.test.ts (7 tests)
 ✓ src/screens/SignIn.test.tsx (5 tests)
 ✓ src/App.test.tsx (5 tests)

 Test Files  3 passed (3)
      Tests  17 passed (17)
```

- `api.test.ts`: sends the Bearer token and returns the JSON; throws `ApiError` with `detail` on 401 and on 403; plain message when the body isn't JSON or the API is unreachable; no `Authorization` header when signed out; never logs the token.
- `SignIn.test.tsx`: sends the OTP with `shouldCreateUser: false` and shows the check-email message (and the email is gone from the page); an error, or a thrown request, shows the retry message; a blank email can't be sent; never logs the email.
- `App.test.tsx`: signed out shows SignIn and calls no API; `/api/me` OK shows "Tonight" and "Signed in."; 403 shows the not-allowed message and signs out; any other error shows the API's message; Sign out returns to the sign-in screen.

`npm run build` and `npm run lint` pass with no errors or warnings. `pytest -q`: 149 passed.

## Password sign-in (issue #20)

Added on 2026-11-12 by Ava's decision: Outlook was down, so the magic-link email couldn't arrive. The magic link stays; a password is added beside it. Sign-ups stay off.

What it does:
- The sign-in screen has a "Use a password instead" button. It swaps to Email, Password, and "Sign in"; "Use a sign-in link instead" swaps back.
- "Sign in" calls `signInWithPassword`, which never creates an account. Once signed in, `App` checks `/api/me` exactly as with the link, so any other account is refused and signed out.
- A wrong email or password shows "Couldn't sign in. Check your email and password." It never says which was wrong and never shows Supabase's own message. The password field is cleared after every attempt.
- `scripts/set_password.py` sets the password on the `ALLOWED_USER_ID` account with the secret key, with no email. It asks twice with hidden input, needs 12 or more characters, and prints only "Password set." or a plain error.

Decided while building:
- The script also marks the account's email as confirmed. Otherwise an invited user who never opened the email can't sign in with a password, which is the exact situation this issue is for.
- The Email field uses `autocomplete="username"` on the password form, so password managers pair it with the password.

### Setup (Ava, once)

In a terminal at the repo root: `.venv/bin/python scripts/set_password.py`. Skip this if the user was created in the dashboard with a password already.

### Check 1 (AC1, AC2): sign in with a password

AC1 done by Ava on 2026-11-12: ran `scripts/set_password.py`, then signed in with her password on http://localhost:5173 and saw the Tonight header with "Signed in."

AC2 done by Ava on 2026-11-12: a wrong password showed the error and stayed signed out, and the right password signed her in. Ava waived the screenshots.

Done by Claude on 2026-11-12: the running dev server shows "Use a password instead" under the sign-in link form at 360px wide.

### Check 2 (AC3, AC6): tests

`npm test`: 25 passed (8 new).
- `SignIn.test.tsx`: `switches to the password form and back`; `is disabled until both fields are filled`; `signs in with the email and password and never sends a link`; `shows the generic message on error, without Supabase text, and clears the password`; `shows the generic message when the request throws`; `never logs the email or password`. The five magic-link tests from #18 still pass (AC4).
- `App.test.tsx`: `a password sign-in for an account that is not allowed is signed out` (AC3); `a password sign-in for my account shows the Tonight header`.

`pytest -q`: 155 passed on this branch (6 new, in `tests/test_set_password.py`): sets the password on `ALLOWED_USER_ID`; refuses a mismatch, a short password, or a blank `ALLOWED_USER_ID` without calling Supabase; and a Supabase error or missing settings shows the plain message with no password or ID. `npm run build` and `npm run lint` are clean.

### Check 3 (AC5): no secrets

Tests use only synthetic passwords. The script never prints the password, email, ID, or keys.

## Tonight screen (issue #21)

Built on 2026-11-12. Once the account check passes, the app shows this screen in place of the "Signed in." placeholder.

What it does, top to bottom:
- **Night-sky header** with today's date and "Tonight".
- **Scores card** for the latest night from `/api/nights`. Readiness and Sleep are rings (fill `--rose` on a faint `--mauve` track, number inside, label below). HRV is a plain number with no ring. A missing value reads "No data" with an empty ring, never 0. Under the card: "Last night, <Mon D>." and either "From your Oura ring." or "Sample data. Not real Oura data." If the nights call fails, its message shows and the questions still work.
- **Questions one at a time**, from `/api/questions`. Each has an answer box and "Next". A blank "Next" skips the question, and "Back" returns with the answer kept. Answered questions stay above, in serif, with the answer in a Cocoa Card or "Skipped."
- **Tags** after the last question:
  - Tags are pills, and tapping one removes it. "Add a tag" cleans what's typed like `parse_tags`.
  - "Suggest tags" appears only when `/api/tags/status` is on, and adds Claude's tags after the existing ones. It names new tags ("New tags: ... Swap in an existing tag if one fits."), and the privacy line sits under it.
  - Without a Claude key, the screen shows "Tag suggestions are off (no Claude API key)." instead.
- **Entry date**, defaulting to today in the browser's time zone, so a missed night can still be logged.
- **Save** posts all three answers (blank ones included), the tags, and the last suggestion as `suggested_tags`. On success it shows "Saved your entry for <Mon D>." and clears the form. On 400 or 409 it shows the API's message and keeps everything.
- **Sign out** at the bottom.

Decided while building:
- `apiPost` shares one request function with `apiGet`. Types and helpers live outside the components (`nights.ts`, `tags.ts`, `dates.ts`), which keeps the linter clean.
- The rings fill once over 700ms, only when `prefers-reduced-motion` isn't set.
- Pills are 44px tall so each one is a full tap target.
- The entry date can't be set later than today.
- Tests use a URL-routed fake API (`src/test/fakeApi.ts`). The #18 `App` tests now look for the Tonight screen instead of "Signed in."

### Check 1 (AC1 to AC6): one real check-in

Done by Ava (reported 2026-11-23): one real check-in on http://localhost:5173 in a phone-sized window. Everything worked: the scores card showed her own Oura nights (labeled "From your Oura ring"), questions one at a time with Back and skip, tags with Suggest tags, Save, and the entry opened correctly in Streamlit's Past entries. The nights shown were old because the new UI has no Oura refresh yet; Ava asked for a side hamburger menu to resync, added to the backlog under Oura settings (2026-11-17).

Done by Claude on 2026-11-12, with synthetic data on a temporary preview page (deleted afterwards): at 360px wide, the scores card, the answered questions, the wrapped tag pills, the add-tag row, the date field, and Save all fit with no sideways scroll. "No data" shows for a missing HRV.

### Check 2 (AC7, AC8): tests

`npm test`: 41 passed (16 new in `Tonight.test.tsx`):
- scores: rings and HRV, with "No data" for a missing value; the sample label; a nights error still shows the questions
- questions: one at a time with earlier answers above; a blank Next skips; Back keeps the answer; Back from tags
- tags: add cleaned tags and remove on tap; Suggest hidden when off; the suggest body holds only the question/answer pairs, tags merge after typed ones, and new tags are named; a suggest error keeps the tags
- save: sends all answers, tags, and `suggested_tags`, then clears; uses the chosen date; 409 keeps everything; the blank message; never logs answers, tags, or scores

`npm run build` and `npm run lint` are clean. `pytest -q`: 218 passed.

## Score-aware questions (issue #22)

Built on 2026-12-03 on `dev/22-score-questions`.

What changed on the Tonight screen:
- **Entry date moved to the top**, above the questions, because the questions now depend on it.
- **Questions load from `/api/questions?date=<entry date>`** and reload when the date changes.
  - Answers are kept by question text, so changing the date keeps the 3 usual answers.
  - A score answer is kept only if the same score question comes back. Otherwise it's dropped, and it stays dropped if you switch back.
  - If the questions call fails, its message shows and the 3 usual questions are used (from `src/questions.ts`, which a pytest checks against `entries.QUESTIONS`).
- **A score question** comes after the 3 usual ones, with its lead-in as a short plain line above it (for example "Your readiness was low this morning."). The lead-in is the answer box's accessible description, and it stays above the answer once answered.
- **Suggest tags sends only the 3 usual questions and answers.** It never sends the score question, its lead-in, or its answer. The privacy line now reads: "Suggest tags sends only your answers to the three nightly questions, the questions, and your tag list to Anthropic's Claude API, never Oura data, your name, or email. Anthropic deletes API data within 30 days."
- **Save sends every pair with its `kind` and `lead_in`.**

Score question wording (`questions.py`). Ava approves or changes these at the check-in:

| When | Lead-in | Question |
|---|---|---|
| Readiness under 70 | Your readiness was low this morning. | How did your body feel today? |
| Sleep score under 70 | Your sleep score was low last night. | How did you feel when you woke up? |
| Readiness 85+ | Your readiness was high this morning. | What stood out about today? |
| Sleep score 85+ | Your sleep score was high last night. | How did your morning go? |

### Check 1 (AC1 to AC7): one real check-in

To do by Ava, with synthetic or her own data, and no screenshots of real data. Use a morning whose readiness or sleep was under 70 or 85+, and check each of these:
- the lead-in and the extra question show
- a mid-range date shows only the 3 usual questions
- changing the date keeps the usual answers
- the privacy line has the new wording
- after Save, the entry opens and edits in Streamlit's Past entries

### Check 2 (AC8): tests

`npm test`: 49 passed (8 new in `Tonight.test.tsx › score questions`):
- the date comes before the questions and loads that date's questions
- the lead-in shows above the score question and stays with its answer
- no lead-in on an ordinary night
- a date change reloads the questions and keeps the usual answers
- the score answer is dropped when the question changes and stays dropped when you switch back
- the Suggest body holds only the 3 usual pairs (no score answer, lead-in, or question)
- the Save body has `kind` and `lead_in` on every pair
- a questions error falls back to the 3 usual questions

`src/test/fakeApi.ts` now matches a path with its query first, then without it. Before this, `/api/questions?date=...` got the fake's 404, and the old tests passed only because of the fallback.

Proof: making Suggest send every pair fails 2 tests. Keeping the dropped score answer fails 1. Both were reverted.

`npm run build` and `npm run lint` are clean.

## Past entries screen (issue #24)

Built on 2026-12-03 on `dev/24-past-entries`. It matches Streamlit's Past entries tab, so Streamlit can be retired later.

What it does:
- **Tab bar** at the bottom with Tonight and Past entries, with `aria-current="page"` on the current one. Both screens stay mounted, so a half-written check-in survives a tab switch. Past entries reloads its list each time the tab opens, so a new save shows up.
- **List**, newest first: each row shows the date ("Wed, Jan 5, 2000") and its tags, or "No tags". Above it: "1 entry." or "N entries." Empty: "No entries yet. Save one from Tonight." A load error shows the API's message.
- **One entry**, with Back to the list:
  - **a sleep card at the top**, under the date (changed 2026-12-03 at Ava's request, because the one-line next-night text got lost among the answers). It has two rows of the same rings as Tonight (Readiness, Sleep, HRV), with "No data" for a missing score, never 0:
    - **Night before · woke up Jan 5:** the night dated the same as the entry, which set up the day.
    - **That night · woke up Jan 6:** the night after, which patterns compare tags with (FR-5).
    - A row with no scores says "No ring data for this night." or "Not fetched from Oura yet." Not connected: one line, "Connect Oura to see your sleep scores."
  - each question (with its lead-in above it if it's a #22 score question) and the answer in a cocoa card, or "No answer"
  - "Tags: stress, low energy (suggested)", or "Tags: No tags"
- **Edit:**
  - The date shows as text. One box per saved question, tag pills with add and remove (`TagEditor.tsx`), and Suggest tags when it's on, with the privacy line.
  - Suggest sends only the base questions, never a score question or its lead-in.
  - Save changes sends the answers in their saved order, the tags, and `suggested_tags` (`null` if Suggest wasn't used, which keeps the stored suggestion). It then shows "Updated your entry for 2000-01-05."
  - Cancel changes nothing. A 400 shows the API's message and keeps the edits.
- **Delete:** "Delete your entry for 2000-01-05? This can't be undone." with Yes, delete and Cancel. Yes removes it and shows "Deleted your entry for 2000-01-05.", which still shows above the empty state after the last entry.

Decided while building:
- The tab bar is fixed to the bottom, with 56px buttons, and the page has extra bottom padding so nothing hides under it.
- The tag pills are a new `TagEditor` component. Tonight still has its own copy until #22 merges (backlog: "Tonight: reuse TagEditor").
- Wording helpers (`formatLongDate`, `countLine`, `tagsLine`, `nightMessage`, `isBasePair`) live in `src/entries.ts`, with their own tests.
- Why both nights (Ava, 2026-12-03): the night before shows how rested she was going into the day, and the night after is what patterns use, so the order of cause and effect stays right. Oura dates a night by the morning it ends, so each row says "woke up <date>" to avoid reading Jan 6 as the night of Jan 6.
- The card reuses Tonight's `Ring` and `Plain` from `Scores.tsx`. It's dark, not cream, because Past entries may be opened at bedtime (`themes.md`). A mauve border sets it apart from the answer cards.

### Check 1 (AC1 to AC7): one real session

To do by Ava on http://localhost:5173 in a phone-sized window, with synthetic or her own data and no screenshots of real data. Check each of these:
- open Past entries
- open an entry and check the sleep card (both nights, and that it stands out from the answers)
- edit an answer and a tag, then Save changes
- Cancel an edit
- delete an entry (try Cancel first)
- nothing scrolls sideways

### Check 2 (AC8): tests

`npm test`: 67 passed (26 new):
- `PastEntries.test.tsx` (22):
  - tab bar: switches screens and keeps a half-written check-in; the list reloads each time the tab opens
  - list: order with dates, tags, and count; "1 entry."; empty; load error
  - one entry: answers and "No answer"; "(suggested)"; the sleep card above the answers with both nights' rings and "No data"; a lead-in with not-fetched and no-ring-data rows; the not-connected line; Back
  - edit: the date as text; Save changes body with `null` suggestion; Cancel sends nothing; the blank message keeps edits; Suggest sends only the 3 base pairs and then Save sends the suggestion; suggestions off
  - delete: confirm and Cancel; Yes removes it with the message; the last entry
  - never logs answers, tags, or scores
- `entries.test.ts` (4): date format, count, each no-scores message, base-pair filter

Proof: making Suggest send every pair fails 2 tests. Sending `[]` instead of `null` for an unused suggestion fails 1. Swapping the two nights on the card fails 2. All were reverted.

`npm run build` and `npm run lint` are clean. `pytest -q`: 227 passed.

## Oura settings (issue #25)

Built on 2026-12-03 on `dev/25-oura-settings`.

What it does:
- **On Tonight, under the scores card** (Ava, 2026-12-03: a way to update Oura data from the Tonight page):
  - **Connected:** "Last updated Jan 3, 9:14 AM" in the browser's time and a **Refresh** button. Refresh shows "Updating…", then "Updated 14 nights from Oura." The scores and that day's questions both reload. A failure shows Oura's plain message, and the check-in in progress is kept.
  - **Connected with nothing stored yet:** "No nights from Oura yet." and "Not updated yet.", with Refresh.
  - **Not connected:** "Connect your Oura ring to see your scores." and **Connect Oura**, instead of the scores card. No sample data, and the questions still work.
  - **Not configured:** "Oura isn't set up on this server." with no buttons.
- **The ☰ menu** at the top right on both tabs (Ava, 2026-11-17) opens a "Settings" panel with:
  - Oura status, the last-updated time, and Refresh Oura data
  - Connect Oura, or Disconnect. Disconnect asks first: "Disconnect Oura? Your saved nights stay." It then shows "Disconnected from Oura."
  - Sign out, moved here from the bottom of Tonight
  - Close
  - Escape also closes the panel, and focus returns to the ☰ button.
- **Connect and come back:**
  - Connect Oura sends the browser to Oura's sign-in page.
  - Oura sends it back to `/oura/callback/`. The app clears the address bar right away, so the code doesn't stay in it, then posts the code and state to the API. It shows "Connected to Oura." and reloads the status and nights.
  - Cancelling at Oura shows "Oura connection was cancelled." and sends nothing.
  - The return step runs once even though React's strict mode runs effects twice in development.

Decided while building:
- One shared `useOura` hook (`src/oura.ts`) holds the status, the actions, and a version counter. After each connect, refresh, or disconnect, the counter goes up, and Tonight (nights and questions) and Past entries reload.
- Leaving for Oura goes through `browser.go` so tests can replace it.
- Sign out moved into the menu. The App test now opens the menu first.

### Ava's setup step (once)

1. At developer.ouraring.com, open the Patterns app and add the redirect URI `http://localhost:5173/oura/callback/`, trailing slash included. Keep the Streamlit one.
2. In `.env`, add `OURA_WEB_REDIRECT_URI=http://localhost:5173/oura/callback/` (it's also the default), then restart the API.

### Check 1 (AC1 to AC7): with Ava's own ring

To do by Ava on http://localhost:5173, with no screenshots of real data. Check each of these:
- Refresh from Tonight, and confirm the scores and last-updated time change
- open the menu from both tabs
- Disconnect (try Cancel first), and see the Connect prompt with no sample data
- Connect Oura, sign in, and come back to "Connected to Oura." with a clean address bar
- start a Connect, cancel at Oura, and see "Oura connection was cancelled."

### Check 2 (AC8): tests

`npm test`: 91 passed (16 new in `Oura.test.tsx`):
- Tonight: last updated and Refresh; Refresh reloads the scores and questions; a refresh error keeps the check-in; not connected (Connect prompt, no sample data, questions still shown); nothing stored yet; not configured; Connect sends the browser to the API's URL
- menu: opens from both tabs and closes with Close or Escape, returning focus; Connect instead of Disconnect when not connected; Disconnect confirm and Cancel; Yes, disconnect reloads; Sign out
- back from Oura: posts the code once in strict mode, clears the address bar, says Connected, and reloads the status; a failed sign-in message; cancelled sends nothing
- never logs the code, tokens, or scores

Proof:
- Not clearing the address bar fails 3 tests.
- Not reloading the nights after an action fails 3.
- Removing the run-once guard together with the address-bar clearing (so the code would be sent twice) fails the strict-mode test.
- All were reverted.
- Rendering in strict mode also caught a wrong assumption in the first version of that test: it counted status loads, and strict mode doubles the first one. The test now checks the order instead.

`npm run build` and `npm run lint` are clean. `pytest -q`: 307 passed.

## Claude follow-up (issue #23)

Built on 2026-12-03 on `dev/23-follow-up`.

What it does on Tonight:
- After the 3 usual questions (and the score question, if there is one), the screen asks `/api/questions/follow-up` with the 3 usual pairs only. It shows "One more question…" while it waits.
- **A follow-up comes back:** it shows like any other question, with Next, skip, and Back, and the line "Written by Claude from your answers to the three nightly questions." That line is the answer box's accessible description and stays with the answer once it's answered.
- **No follow-up, an error, or no answer within 5 seconds:** straight to tags. Save is never blocked.
- **Not asked for at all** when Suggest tags is off (no Claude key) or every usual answer is blank.
- **Going Back and changing a usual answer** asks again. Going Back without a change doesn't. The follow-up is tied to the exact answers it was written from.
- **Save** stores the follow-up with `kind: "follow_up"` and `lead_in: null`.
- **Suggest tags** sends the 3 usual pairs plus the follow-up, marked `kind: "follow_up"`. It never sends the score question or its lead-in. Past entries' edit form does the same with a saved follow-up.
- **The privacy line** now reads: "The follow-up question and Suggest tags send only your answers to the three nightly questions and the follow-up, those questions, and your tag list to Anthropic's Claude API, never Oura data, your name, or email. Anthropic deletes API data within 30 days."

Decided while building:
- **Privacy change, flagged to Ava:** before #23, answers went to Claude only when Ava tapped Suggest tags. Now the 3 usual answers go to Claude automatically when she finishes them, so it can write the follow-up. Only when Claude is on and at least one answer isn't blank, and never Oura data. The "Written by Claude…" line and the new privacy line make this visible.
- The wait time lives in `followUpWait.ms` (5000), so tests can shorten it.
- The fake API's handlers can now return a Promise, so tests can hold a reply or never answer.

### Check 1 (AC1 to AC5): one real check-in

To do by Ava on http://localhost:5173 with Claude on. Check each of these:
- a follow-up appears and makes sense
- skip it once
- go Back and change an answer, and see a new follow-up
- Save, then open the entry in Past entries
- Suggest tags uses the follow-up answer

No screenshots of real data.

### Check 2 (AC7): tests

`npm test`: 102 passed (11 new):
- `FollowUp.test.tsx` (10):
  - appears with the Claude note and can be answered
  - "One more question…" while waiting
  - null goes to tags
  - sends only the 3 usual pairs, never the score question, lead-in, or answer
  - a timeout and an error both go to tags with Save still working
  - not asked when Claude is off, or when every answer is blank
  - Back without a change keeps it; a change asks again with the new answer
  - Save and Suggest include the follow-up with its kind, and the privacy line mentions it
- `PastEntries.test.tsx` (1): Suggest in edit includes a saved follow-up

Proof: sending the score pair in the follow-up request fails 1 test. Never treating a follow-up as stale fails 1. Both were reverted. While writing these, one first draft of a test turned out not to test what its name said: its "all blank" half still typed an answer. It was split into two clean tests.

`npm run build` and `npm run lint` are clean. `pytest -q`: 361 passed.

## Patterns dashboard (issue #29)

Built on 2026-12-03 on `dev/29-patterns-dashboard`. Decided by Ava: a separate tab, the last 14 days with tags, and saving on Tonight goes straight to it. Past entries stays as it is.

What it shows (`src/screens/Patterns.tsx`, `TrendChart.tsx`, `src/patterns.ts`):
- **A third tab, Patterns.** After Save on Tonight, the app switches here and shows "Saved your entry for…". It reloads on every open and after any Oura action.
- **The source line:** "Last 14 nights, Nov 20 to Dec 3." followed by "From your Oura ring." or, on the demo copy, "Demo data. Not real Oura data."
- **Averages:** three tiles (sleep score, readiness, HRV), each with its night count.
- **Sleep score and readiness chart:**
  - One 0 to 100 axis, 2px lines, 8px dots with a 2px ring, a legend, and end labels.
  - A night with no ring data is a gap, never 0.
  - Hovering, tapping, or using the arrow keys moves a dashed crosshair. A readout **under** the chart (never over it) gives the night's date, both scores, and the tags from the evening before. Escape clears it.
- **HRV chart:** its own small chart with the same behavior and no legend box. HRV has a different scale, so there's no second axis. The ticks are round tens.
- **Tags and the night after:** one card per tag, worded from a fixed template, for example "Nights after late caffeine: sleep score 68 (3 nights). Other nights: 78.3 (9 nights).", with readiness and HRV lines. Below the cards: "Not enough nights yet to compare: …" with both counts per tag.
- **Night by night:** a table, newest first, with "No data" for gaps and the evening's tags. This is the charts' table view.
- **The note:** "Possible patterns from your own nights, never causes. Not medical advice."
- **Not connected:** "Connect your Oura ring to see patterns." and Connect Oura, with no sample data. **Too few nights:** "Not enough nights yet."

Decided while building:
- **Dark, not cream.** The screen opens right after the bedtime check-in, and `themes.md` says no cream screen at bedtime.
- **Chart colors were checked with the dataviz validator** on the cocoa card (`#2a2326`):
  - The app's own rose and amber failed (too pale, and too close even for full color vision).
  - Sleep score `#e24d8b` and readiness `#d28e05` pass every check, including colorblind separation. HRV is `#338ced`.
  - Labels and values stay in the text colors, never the series color.
- **Rendered and looked at, not just tested:** a screenshot with the demo data at a forced 360px width. That first look moved the readout from over the chart to under it, rounded the HRV ticks, made the axis text 10px, and confirmed nothing scrolls sideways (wide children scroll inside their box).

Tests: `Patterns.test.tsx` (13):
- after Save, Patterns opens with the message
- averages with counts
- the chart: legend, gap paths, dot count, and the keyboard readout with tags, "No data", and Escape
- the HRV chart with no legend
- tag cards from the template, the too-few line, and their order
- no cause wording, and the note
- the table
- not connected, demo label, too few nights
- reloads on every open; the API error
- no logging

Three follow-up tests now expect the saved message on both screens, and the fake API has a default `/api/patterns`.

Proof:
- Drawing lines through missing nights fails 1 test.
- Not switching after Save fails 1.
- Both were reverted.

`npm test`: 126 passed. `npm run build` and `npm run lint` are clean.

### Check (AC1 to AC6)

To do by Ava on http://localhost:5173 in a phone-sized window, with her own data or the demo project, and no screenshots of real data:
- save a check-in and land on Patterns
- read a night on the chart (tap, or the arrow keys)
- check that the tag cards make sense, with their night counts

## Live on Render (issue #30)

Built on 2026-12-03, merged 2026-12-03, live sites checked by Ava on 2026-12-04. The runbook, environment variables, and deploy checks are in `docs/deploy.md`. This section covers only what changed in `web/`.

What changed in the frontend:
- **No separate frontend service.** One Docker image builds `web/` and the FastAPI server serves the built pages from the same address as `/api`, so there is no CORS and no Vite proxy in production. Unknown page paths (including `/oura/callback/` and `/patterns`) get `index.html`, so the Oura sign-in and page reloads work.
- **Supabase settings at runtime.** `index.html` loads `/env.js` before the app. The API writes only the Supabase URL and the publishable key into `window.__PATTERNS_ENV__`, so one build serves both `patterns-journal` and `patterns-demo`. `src/supabase.ts` uses those first and falls back to `web/.env.local`'s `VITE_` settings in development. In development, `vite.config.ts` forwards `/env.js` to the API like `/api`.
- **The dashboard uses the browser's date.** The live server runs on UTC, which is already tomorrow on a US evening, so Patterns calls `/api/patterns?to=<today in the browser>`.
- **Demo copy.** With `PATTERNS_DEMO=true` the scores read "Demo data. Not real Oura data." and the menu says "Oura is off in the demo."

Decided (Ava, 2026-12-03): two services, `patterns-journal` (her real account and ring) and `patterns-demo` (synthetic data only, Oura off, a demo login for graders). Only `patterns-journal` has a live Oura redirect URI: `https://patterns-journal.onrender.com/oura/callback/`.

Tests: `supabase.test.ts` (3 new: `/env.js` settings win, the `VITE_` fallback, blank means not set up) and one Patterns test that checks the `?to=` date. `npm test`: 129 passed.

### Check

Done by Ava on 2026-12-04 on both live sites, following the checks in `docs/deploy.md` ("It's good!"). Recorded in `docs/xchangelog.md`.

## Tag statistics (issue #33)

Built on 2026-12-10 on `dev/33-tag-stats`. The numbers come from the API (see `docs/features/backend.md`); the web app only words them (`src/patterns.ts`).

What it shows on Patterns:
- Each tag card gets one line per score, from a fixed template: "Sleep score: unlikely to be chance alone (p < 0.001, 6 vs 8 nights).", "Readiness: could be chance (p = 0.21, 6 vs 8 nights).", or "HRV: too few nights to test (3 vs 8 nights)." p shows to 2 decimals, or "p < 0.001".
- Under the cards: "Tested on all 30 nights with an entry the evening before, Dec 1 to Jan 14 (Welch's t-test, adjusted for several tags)."
- Never "significant", "proves", or "causes"; the "never causes" note stays. The C + A charts (next issue) restyle this.
- An older API with no `tests` shows the cards as before.

Tests: `Patterns (#29) › #33 tag statistics` (4): the result lines with p and counts, too few with no p, the caption, the wording rule, and no results from an older API.

Proof: not drawing the result lines fails 1 test; restored. `npm test`: 141 passed (4 new). `npm run build` and `npm run lint` are clean.

### Check (AC1, AC2, AC4)

Merged 2026-12-10 at Ava's request before her check: her own account has too few tagged nights to show results, so the check moves to the live demo (https://patterns-demo.onrender.com) after the redeploy. Still open (backlog: "Check #33 tag statistics on the live demo"). To do there, no screenshots of real data: open Patterns; each tag card has a result line per score with p and both counts; a tag with few nights says "too few nights to test" with no p; the caption names how many nights and the dates, reaching back past the 14 days.

## Tag results in pictures and plain words (issue #34)

Built on 2026-12-10 on `dev/34-tag-visuals`, by Ava's request after checking #33 on the live demo: "could be chance" on every card was distracting, and a p-value explains nothing to someone who doesn't know a t-test. Visuals C + A from the mockups.

What the Patterns tab shows now, below the averages and trend charts:
- **What stands out:** one card per clear finding, strongest first (`findings` in `src/patterns.ts`). Each card has:
  - a title ("Readiness lower after stress")
  - a sentence with both averages and counts
  - a dot strip with every night as a dot and both averages marked (`DotStrip`, design A)
  - the p-value in plain words: "If this tag made no difference, a gap this big would turn up by luck about 1 time in 35."
  - With no clear findings: "Nothing stands out yet. Patterns get clearer with more nights."
- **Each tag, night after:** one chart per score (chips: Sleep score, Readiness, HRV), with each tested tag's with-tag and other-nights dots joined by a line. Biggest gap first; clear findings bright, the rest muted (`TagOverview`, design C).
- **Two short lines:** "No clear difference yet: …" and "Not enough nights to test yet: nap (3 nights with it), caffeine (only 1 night without it)."
- **How this is worked out:** a closed section explaining the comparison, the 5-night minimum, what "1 time in 35" means, the adjustment for many tags, and "possible patterns, never causes".
- The 14-night text tag cards and the #33 result lines are gone. No "could be chance", "p =", "significant", "proves", or "causes" in the visible text.

Decided while building:
- `tag_tests` also returns each side's night values (`values`), so the dot strips show every night. Browser only, never Claude.
- **Rendered and looked at, not just tested.** Screenshots at 390px with the demo data's real results, in a temporary preview page that wasn't committed. That look changed four things:
  - The first screenshot was cut off on the right; desktop Chrome lays pages out at about 500px, so the preview was forced to 390px, and then everything fit.
  - "hrv averaged" became "HRV averaged".
  - "caffeine (18 nights)" under "not enough nights" became "caffeine (only 1 night without it)", since it's the other side that's short.
  - Chart text went from 10–11px to 12–13px, the `themes.md` minimum.
- Colors: the with-tag dots use each score's validated series color (#29); other nights a light neutral, so the two also differ in lightness.

Tests: `Patterns (#29) › #34 tag results in pictures and plain words` (6): findings first, with the sentence, every-night dots, and "1 time in N"; nothing stands out; the overview chart, highlighting, and score switch (HRV too-few tags not charted); the too-few line and no "could be chance" or p text; the closed method section; and no section from an older API. The wording test now checks the new sections. pytest checks `values`.

Proof: letting unclear results into "What stands out" fails 2 tests; restored. `npm test`: 142 passed. `pytest`: 460 passed. `npm run build` and `npm run lint` are clean.

### Check (AC1 to AC5)

Done by Ava on https://patterns-demo.onrender.com with the synthetic demo data, 2026-12-10 ("that's great"): the clear findings come first with a dot chart and "about 1 time in N"; the overview chart switches score; unclear and untested tags are only in the two short lines; "How this is worked out" opens and reads plainly.

## Sign-in setup message works everywhere (issue #35)

Fixed 2026-12-10 before submitting. The message for missing Supabase settings named `web/.env.local`, which only live-reload development uses. Since #30 the settings come from `.env` through `/env.js`, both locally as graded and on Render. It now reads "Sign-in isn't set up yet. Add the Supabase settings to .env (see the README).", which matches the README's "If something breaks" row. Test: `App › #35 tells you to add the Supabase settings to .env` (fails on the old wording).

