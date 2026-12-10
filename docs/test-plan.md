# Test Plan

This plan pairs each acceptance criterion (AC) in the MVP slice with the test that covers it. It also records what is not covered, and why, and the proof that the suite fails when the app breaks.

**Last run:** 2026-11-28. `pytest` gave 220 passed, and `npm test` gave 41 passed. Both were also run from a fresh clone.

## How to run

```bash
pytest                 # from the repo root, with the venv active
cd web && npm test     # Vitest
```

Every test mocks Supabase (`tests/fakes.py` `FakeClient`), Oura (fixtures in `tests/fixtures/`), and Claude (a fake client). No keys or network are needed. All data in the tests is synthetic.

## MVP slice

The slice is the smallest end-to-end job: **Ava answers tonight's questions, gets tag suggestions, saves the entry, and later opens it to see the next night's Oura scores.**

| Story | PRD | Issues |
|---|---|---|
| US02 Nightly entries (create, read, update, delete) | FR-3, FR-11 (single delete) | #3, #4, #5, #6 |
| US03 Connect Oura (connect, fetch, show) | FR-1 | #7, #8, #9 |
| US04 Claude tags (suggest, source) | FR-4, FR-8 | #11, #12 |
| US05 Link entries to the next night | FR-5 | #14 |
| US06 Sign-in and Tonight screen in the new UI | Login in front of the data | #17, #19, #20, #21 |

**Not in the slice:**
- FR-2 score-aware questions and the Claude follow-up. Planned as #22 and #23, after CP-M4.
- FR-6 and FR-7 trends.
- FR-9 and FR-10 (reminder, CSV export).

Each story's tests were written from the AC list in its issue, and each issue lists them beside its ACs.

Files are abbreviated in the tables below:
- `app` = `tests/test_app.py`
- `api` = `tests/test_api.py`
- `api_e` = `tests/test_api_entries.py`
- `api_n` = `tests/test_api_nights.py`
- `entries`, `links`, `nights`, `oura`, `tagger` = `tests/test_<name>.py`
- `Tonight`, `SignIn`, `App` = the matching `web/src/**/*.test.tsx` files

The "every test passes without real services" AC appears in each issue. The whole suite covers it, so it isn't repeated in each table.

## AC to test

### #3 Create: save tonight's entry
| AC | Test(s) |
|---|---|
| AC1 Save shows a confirmation and stores one row | `app::test_save_shows_confirmation_and_stores_row`, `entries::test_create_entry_inserts_row`, `api_e::test_create_returns_201_with_saved_entry` |
| AC2 All blank is refused | `app::test_blank_form_is_refused`, `entries::test_create_entry_all_blank_raises`, `api_e::test_create_blank_is_400` |
| AC3 Same date is refused, not overwritten | `app::test_second_save_for_same_date_is_refused`, `entries::test_create_entry_duplicate_raises`, `api_e::test_create_same_date_is_409` |
| AC4 Tags cleaned (case, spaces, blanks, repeats) | `entries::test_parse_tags`, `api_e::test_create_normalizes_tags` |
| AC6 Enter doesn't save | `app::test_enter_key_does_not_save` |

### #4 Read: list and open past entries
| AC | Test(s) |
|---|---|
| AC1 Empty state | `app::test_past_entries_empty_state`, `api_e::test_list_empty` |
| AC2 Newest first, with count | `app::test_past_entries_listed_newest_first_with_count`, `app::test_single_entry_count_is_singular`, `entries::test_list_entries_orders_newest_first` |
| AC3 Opens with answers ("No answer") and tags | `app::test_selecting_entry_shows_answers_and_tags`, `api_e::test_get_found`, `api_e::test_get_missing_is_404` |

### #5 Update: edit answers and tags
| AC | Test(s) |
|---|---|
| AC1 and AC2 Edit an answer and tags | `app::test_edit_answer_and_tag_then_save`, `entries::test_update_entry_sends_answers_and_tags_not_date`, `api_e::test_update_changes_answers_and_tags` |
| AC3 Cancel leaves it unchanged | `app::test_cancel_leaves_entry_unchanged` |
| AC4 Date can't change | `app::test_edit_mode_date_is_not_an_input`, `entries::test_update_entry_sends_answers_and_tags_not_date` |
| Negative: all blank on edit | `app::test_edit_all_blank_is_refused`, `api_e::test_update_blank_is_400` |

### #6 Delete: remove one entry
| AC | Test(s) |
|---|---|
| AC1 Confirm deletes it | `app::test_delete_confirm_removes_only_selected_entry`, `api_e::test_delete_then_404` |
| AC2 Cancel keeps it | `app::test_delete_cancel_keeps_entry` |
| AC3 Other entries unchanged | `app::test_delete_confirm_removes_only_selected_entry`, `entries::test_delete_entry_deletes_by_id_only` |
| Edge: delete the last one | `app::test_deleting_last_entry_shows_empty_state` |

### #7 Connect Oura
| AC | Test(s) |
|---|---|
| AC1 Not set up shows "Waiting..." and the app still works | `app::test_oura_not_configured_shows_waiting_message`, `oura::test_is_configured_needs_id_and_secret` |
| AC2 Asks for `daily` only | `oura::test_authorize_url_asks_for_daily_only_with_s256` |
| AC3 Callback connects | `app::test_callback_saves_connection`, `oura::test_finish_sign_in_exchanges_code` |
| AC4 Stale or forged state is refused | `app::test_callback_with_bad_state_saves_nothing`, `oura::test_unknown_state_refused_before_any_network_call`, `oura::test_expired_state_refused`, `oura::test_state_works_only_once` |
| AC5 Cancelled | `app::test_callback_cancelled` |
| AC6 Disconnect removes the tokens | `app::test_disconnect_removes_tokens`, `oura::test_disconnect_deletes_tokens_even_if_revoke_fails` |
| AC7 Tokens are never shown or logged | `oura::test_token_error_never_includes_code_or_body` |

### #8 Fetch nights
| AC | Test(s) |
|---|---|
| AC1 Refresh saves 14 days and shows the count | `app::test_refresh_saves_nights_and_shows_count`, `oura::test_sync_nights_saves_merged_window_and_returns_count` |
| AC2 Missing value stays empty, never 0 | `oura::test_merge_missing_readiness_stays_none`, `oura::test_merge_never_fills_zero` |
| AC3 HRV comes from the main sleep, not a nap | `oura::test_merge_nap_ignored_for_hrv`, `oura::test_merge_two_long_sleeps_longer_wins` |
| AC4 Refresh twice gives one row per night | `oura::test_save_nights_upserts_on_night_date_with_fresh_fetched_at` |
| AC5 Expiring sign-in renews itself | `oura::test_expiring_token_refreshed_and_saved_before_fetch` |
| AC6 Oura refuses: plain message, nothing overwritten | `oura::test_fetch_error_status_maps_to_message`, `oura::test_failed_refresh_raises_expired_message`, `oura::test_sync_nights_saves_nothing_if_a_fetch_fails`, `app::test_refresh_on_403_shows_membership_message_and_saves_nothing` |

### #9 Show nights
| AC | Test(s) |
|---|---|
| AC1 Sample label when not connected | `app::test_tonight_sample_label_when_not_connected`, `nights::test_not_connected_gives_sample`, `api_n::test_sample_when_not_connected` |
| AC2 Oura nights when connected | `app::test_tonight_shows_oura_nights_when_connected`, `nights::test_connected_with_rows_gives_newest_14_oldest_first`, `api_n::test_oura_nights_oldest_first_when_connected` |
| AC3 "No data", never 0 | `nights::test_show_value_never_zero_for_missing`, `api_n::test_missing_values_stay_null_and_empty_nights_are_not_counted`, `Tonight › shows last night's rings and HRV, with No data for a missing value` |
| AC4 Caption gives the night count | `app::test_app_shows_title_and_sample_nights` ("Based on 4 nights.") |

### #11 Suggest tags
| AC | Test(s) |
|---|---|
| AC1 Fills tags, doesn't save | `app::test_suggest_fills_tags_and_does_not_save` |
| AC2 Reuses known tags ("drained" becomes `low energy`) | `tagger::test_request_has_answers_with_questions_and_known_tags` checks that the known tags are sent. Whether the model actually reuses them is checked against real Claude (see "Not covered"). |
| AC3 New tags are named | `app::test_new_tags_caption_only_for_new`, `api_e::test_suggest_returns_tags_with_new_flag` |
| AC4 Merge after typed tags | `app::test_suggest_merges_after_typed_tags`, `tagger::test_results_known_first_in_known_order_then_new_deduped`, `Tonight › Suggest tags sends only the pairs, merges after typed tags...` |
| AC5 "Not mentioned" isn't "no caffeine" | A prompt rule. Checked against real Claude (see "Not covered"). |
| AC6 Claude fails: message, typing still works | `app::test_suggest_error_shows_message_and_keeps_typed_tags`, `tagger::test_api_errors_raise_plain_message_without_answers`, `tagger::test_refusal_raises_plain_message`, `api_e::test_suggest_tagger_error_is_503_without_answer_text`, `Tonight › a suggest error shows the message and keeps the tags` |
| AC7 Only answers, questions, and tags are sent, never Oura data | `tagger::test_request_has_no_oura_data`, `tagger::test_question_not_in_fixed_set_refused_before_call`, `api_e::test_suggest_unknown_question_sends_nothing`, `api_n::test_nights_never_logs_values_or_calls_claude`, `app::test_privacy_caption_sits_under_the_form` |
| AC8 No key: Suggest is off | `app::test_suggest_disabled_when_not_configured`, `api_e::test_suggest_off_when_not_configured`, `Tonight › hides Suggest tags when off and says so` |
| AC9 No answer text logged | `tagger::test_tagger_does_not_log`, `api_e::test_suggest_does_not_log_answer_text` |

### #12 Tag source
| AC | Test(s) |
|---|---|
| AC1 "(suggested)" marks | `app::test_past_entries_marks_only_suggested_tags`, `entries::test_tag_sources_marks_suggested_and_typed`, `app::test_save_after_suggest_stores_suggested_tags` |
| AC2 A removed suggestion stays removed | `app::test_removed_tag_stays_removed_on_later_edit` |
| AC3 Suggest on edit saves only on "Save changes" | `app::test_suggest_in_edit_saves_only_on_save_changes`, `app::test_cancel_after_suggest_in_edit_changes_nothing` |
| AC4 Old entries show as typed | `app::test_old_entry_shows_tags_as_before`, `entries::test_tag_sources_old_entry_all_typed` |

### #14 Link to the next night
| AC | Test(s) |
|---|---|
| AC1 Entry D shows night D+1 | `links::test_next_night_date` (month, year, and leap-day edges), `links::test_statuses_and_order`, `app::test_linked_entry_shows_next_night_with_no_data` |
| AC2 "No data", never 0 | `app::test_linked_entry_shows_next_night_with_no_data`, `links::test_partial_night_still_linked` |
| AC3 No ring data | `app::test_entry_in_range_without_night_shows_no_ring_data` |
| AC4 Not fetched yet | `app::test_entry_after_newest_night_shows_not_fetched`, `links::test_no_nights_means_not_fetched` |
| AC5 Not connected, and sample data is never linked | `app::test_not_connected_shows_connect_message_and_no_scores`, `links::test_load_linked_none_when_not_connected_and_never_reads_samples` |
| AC6 Link stays right after edits and refresh | `app::test_link_follows_edits_and_refresh` |
| Night count for trends | `links::test_linked_count_skips_empty_nights` |

### #17, #19, #20 Sign-in and API access
| AC | Test(s) |
|---|---|
| #17 AC1 Health route | `api::test_health_needs_no_sign_in` |
| #17 AC2, #19 AC3 Not signed in gives 401 | `api::test_me_without_bearer_token_is_401`, `api::test_rejected_token_is_401`, `api_e::test_every_route_needs_sign_in`, `api_n::test_needs_sign_in` |
| #17 AC3, #20 AC3 Another account gives 403 and is signed out | `api::test_other_account_is_403`, `api::test_blank_allowed_user_is_403`, `App › on 403 shows the not-allowed message and signs out`, `App › a password sign-in for an account that is not allowed is signed out` |
| #17 AC4 No email or IDs in the response or log | `api::test_ava_signed_in`, `api::test_api_does_not_log_token_or_ids` |
| #19 AC1 CRUD works through the API | `api_e` create, list, get, update, and delete tests (see #3 to #6 above) |
| #19 AC4 Unknown question refused, nothing reaches Claude | `api_e::test_create_unknown_question_is_400`, `api_e::test_update_changed_question_is_400`, `api_e::test_suggest_unknown_question_sends_nothing` |
| #19 AC5 No journal text in errors or logs | `api_e::test_create_does_not_log_answer_text`, `api_e::test_database_error_is_503_without_details`, `api_e::test_create_bad_date_is_422_without_answer_text` |
| #20 AC1 Password sign-in | `SignIn › password › signs in with the email and password and never sends a link`, `App › a password sign-in for my account shows the Tonight header` |
| #20 AC2 Wrong password | `SignIn › password › shows the generic message on error, without Supabase text, and clears the password` |
| #20 AC5 No password or email logged | `SignIn › password › never logs the email or password`, `api.test › never logs the token` |

### #21 Tonight screen (new UI)
| AC | Test(s) |
|---|---|
| AC1 Rings, HRV, and the Oura or sample label | `Tonight › scores` (3 tests) |
| AC2 "No data", never 0 | `Tonight › shows last night's rings and HRV, with No data for a missing value` |
| AC3 One question at a time, skip, Back | `Tonight › questions` (4 tests) |
| AC4 Tag pills, Suggest, add and remove | `Tonight › tags` (4 tests) |
| AC5 Save matches Streamlit's messages | `Tonight › save` (4 tests) |
| AC7 Claude gets no scores, nothing is logged | `Tonight › Suggest tags sends only the pairs...`, `Tonight › never logs answers, tags, or scores` |

### #22 Score-aware questions
| AC | Test(s) |
|---|---|
| AC1 Under 70 adds a question with a plain lead-in | `test_bands_and_boundaries`, `test_low_night_adds_score_question`, `Tonight › shows the lead-in above the score question...` |
| AC2 85+ (nothing under 70) says which score was high | `test_bands_and_boundaries`, `test_high_night_adds_score_question` |
| AC3 70 to 84, sample, no ring data, or not connected: only the usual 3 | `test_bands_and_boundaries`, `test_missing_scores`, `test_not_connected_is_base_three`, `test_sample_data_never_triggers`, `test_no_ring_data_is_base_three`, `test_uses_the_night_dated_the_same_as_the_entry`, `Tonight › shows no lead-in on an ordinary night` |
| AC4 Changing the date matches that day and keeps the usual answers | `Tonight › changing the date reloads the questions...`, `Tonight › drops the score answer when the score question changes...` |
| AC5 Suggest never sends the score answer or lead-in; privacy line says so | `test_suggest_with_a_score_pair_is_400_and_claude_is_never_called` (4 cases), `Tonight › Suggest tags sends only the 3 usual pairs...`, `test_edit_suggest_sends_only_base_pairs` |
| AC6 Save stores the extra question and lead-in, and it opens and edits in Past entries | `test_save_and_read_back_a_score_pair`, `test_edit_keeps_kind_and_lead_in`, `test_old_entries_read_as_base`, `Tonight › Save sends every pair with its kind and lead-in`, `test_entry_with_score_pair_opens_edits_and_saves` |
| AC7 Neutral wording, never a cause | `test_wording_is_neutral`, plus Ava's wording approval |
| AC8 Both suites pass with nothing real | `pytest` 273 passed, `npm test` 49 passed |

Negative cases for #22: a wrong lead-in, a missing lead-in, kinds swapped, an invented question, two score questions, a repeated question (`test_save_refuses_*`), a bad date (`test_bad_date_is_422`), a database error (`test_database_error_is_503_and_logs_no_scores`, `Tonight › a questions error falls back...`).

### #24 Past entries screen (new UI)
| AC | Test(s) |
|---|---|
| AC1 List newest first with dates, tags, count, or the empty state | `Past entries › list` (4 tests), `Past entries › tab bar` (3 tests) |
| AC2 Answers, "No answer", "(suggested)", and a sleep card with the night before and that night, or why scores are missing | `Past entries › one entry` (5 tests), `entries helpers › says why a night has no scores...`, `test_next_night_in_every_state`, `test_night_before_is_dated_the_same_as_the_entry`, `test_night_before_not_connected`, `test_next_night_not_connected_never_uses_sample_nights` |
| AC3 Missing score reads "No data", never 0 | `Past entries › a sleep card at the top shows the night before and that night...` |
| AC4 Edit saves new answers and tags, the date doesn't change, Cancel changes nothing | `Past entries › edit` (Save changes, Cancel, all blank, date as text) |
| AC5 Delete asks first, then removes it with a message | `Past entries › delete` (3 tests) |
| AC6 Suggest while editing sends only the 3 nightly answers | `Past entries › Suggest tags sends only the 3 base pairs...`, `entries helpers › only base pairs go to Suggest` |
| AC7 Fits a phone-sized window | Ava's check (not automated) |
| AC8 Both suites pass with nothing real | `pytest` 227 passed, `npm test` 67 passed; `test_nights_load_once_for_the_whole_list`, `test_next_night_values_are_never_logged`, `Past entries › never logs answers, tags, or scores` |

### #25 Oura settings
| AC | Test(s) |
|---|---|
| AC1 Last updated and Refresh on Tonight; scores update in place | `Oura settings › on Tonight › connected...`, `› Refresh updates the nights...`, `test_status_connected_with_last_updated`, `test_refresh_returns_count_and_last_updated` |
| AC2 A failed refresh shows a plain message and loses nothing | `Oura settings › a refresh error shows the plain message and keeps the check-in`, `test_refresh_errors_are_plain_messages` (5 cases), `test_refresh_database_error_is_503` |
| AC3 Not connected: the Connect prompt, never sample data, check-in still works | `Oura settings › not connected...`, `› not configured...`, `› connected with nothing stored yet...`, `test_no_nights_when_not_connected_never_sample`, `test_connected_with_no_nights_is_none` |
| AC4 Connect, sign in, back to "Connected to Oura." with a clean address bar | `Oura settings › Connect Oura sends the browser...`, `› back from Oura › posts the code and state...` (strict mode), `test_connect_uses_the_web_redirect_uri`, `test_callback_saves_the_connection`, `test_callback_round_trip_with_real_state` |
| AC5 Cancel at Oura: says so, nothing changes | `Oura settings › cancelled at Oura...`, `test_callback_bad_state_is_400_and_saves_nothing` |
| AC6 Menu from either tab: refresh, connect or disconnect with confirm, sign out | `Oura settings › menu` (5 tests), `test_disconnect_removes_the_connection_and_keeps_nights` |
| AC7 No token, code, or score in logs | `Oura settings › never logs the sign-in code, tokens, or scores`, `test_callback_never_logs_or_returns_the_code_or_tokens`, `test_every_route_needs_sign_in` |
| AC8 Both suites pass with nothing real | `pytest` 307 passed, `npm test` 91 passed |

### #23 Claude follow-up
| AC | Test(s) |
|---|---|
| AC1 One short follow-up about what I wrote, answer or skip | `Claude follow-up › appears after the usual questions...`, `› shows "One more question…"...`, `test_returns_the_question`, `test_output_checks` |
| AC2 Claude off, slow, or failing goes to tags; Save works | `Claude follow-up › no follow-up goes straight to tags`, `› a timeout goes to tags...`, `› an error goes to tags...`, `› is not asked for when Claude is off`, `test_no_key_is_null`, `test_claude_error_is_null_and_logs_only_the_type` (3 cases) |
| AC3 Neutral, never causal, never about screens | `test_prompt_rules`, `test_output_checks` (screen, causal, medical cases), plus the real-Claude check (AC6) |
| AC4 Claude gets only the 3 usual questions and answers | `Claude follow-up › sends only the 3 usual pairs...`, `test_prompt_holds_only_the_base_pairs`, `test_score_text_is_refused_before_claude`, `test_anything_but_base_pairs_is_400_before_claude` (5 cases) |
| AC5 Saved with the entry, opens in Past entries, Suggest can use it | `Claude follow-up › Save stores the follow-up...`, `Past entries › Suggest tags includes a saved follow-up...`, `test_save_and_edit_a_follow_up_pair`, `test_save_refuses_a_bad_follow_up` (5), `test_suggest_accepts_one_follow_up`, `test_suggest_refuses_before_claude` (4), `test_suggest_real_tagger_includes_the_follow_up` |
| AC6 5 synthetic nights against real Claude: sensible, under a cent a night | `scripts/check_follow_up.py` (run by hand; results in `docs/features/tags.md`) |
| AC7 Both suites pass with nothing real | `pytest` 361 passed, `npm test` 102 passed |

### #26 Suggest tags respects tags already added
| AC | Test(s) |
|---|---|
| AC1 "less caffeine" added, so "caffeine" isn't | `Tonight › #26: a suggestion that overlaps a tag I added is not added`, `test_suggestions_overlapping_added_tags_are_dropped`, `test_route_returns_the_filtered_list_end_to_end` |
| AC2 Claude is told the added tags and not to repeat them | `test_prompt_lists_added_tags_and_the_rule`, `test_route_cleans_and_passes_added_tags`, `Past entries › #26: Suggest sends the entry's tags...`, `test_streamlit_passes_the_typed_tags` |
| AC3 Suggestions that don't overlap are still added | `test_overlaps` (7 cases), `overlaps (#26)` (7 cases), `test_no_added_tags_works_as_before`, `test_route_without_tags_still_works` |
| AC4 Claude gets only answers, questions, known tags, added tags | `test_prompt_lists_added_tags_and_the_rule` (added tags in the user message as data), plus the existing #22 and #23 Suggest guards |
| AC5 Both suites pass with nothing real | `pytest` 375 passed, `npm test` 112 passed |

### #27 New nightly questions, no alcohol
| AC | Test(s) |
|---|---|
| AC1 Tonight shows the three new questions | `test_new_wording`, `test_tonight_asks_only_the_new_wording`, `test_streamlit_old_entry_opens_edits_and_suggests` (Tonight labels), `test_web_fallback_matches_base_questions`, all `Tonight` Vitest tests with the new wording |
| AC2 Old entries open, edit, save, and get tag suggestions | `test_old_entry_opens_edits_and_saves`, `test_old_entry_gets_tag_suggestions`, `test_streamlit_old_entry_opens_edits_and_suggests` |
| AC3 Nothing mentions alcohol | `test_no_alcohol_in_seed_tags_or_prompt`, `test_no_alcohol_anywhere_in_code_tests_or_fixtures` |
| AC4 Score question and follow-up still behave | `test_old_wording_cannot_pose_as_a_follow_up`, `test_score_question_still_refused_with_old_wording`, plus all #22 and #23 tests |
| AC5 Real-Claude tag check still matches | `scripts/check_tags.py`, run 2026-12-03 with Ava's OK: 12 of 12, $0.0036 a night |
| AC6 Both suites pass with nothing real | `pytest` 384 passed, `npm test` 112 passed |

### #28 Demo data
| AC | Test(s) |
|---|---|
| AC1 About 3 weeks of made-up entries and nights ending today, new questions | `test_three_weeks_ending_today_with_one_gap`, `test_dates_follow_the_day_it_runs`, `test_every_entry_passes_the_apps_own_save_checks`, `test_seed_clears_then_writes_and_can_run_again`, plus the real seed run's counts |
| AC2 Nothing real, nothing about the excluded topic | `test_same_output_for_the_same_date` (built from code, not copied), `test_nothing_mentions_the_excluded_topic`, `test_no_alcohol_anywhere_in_code_tests_or_fixtures` |
| AC3 Labeled demo data; Oura connect and refresh off | `test_demo_nights_are_labeled_demo`, `test_demo_oura_status_and_actions_are_off`, `Oura settings › demo copy (#28)...` |
| AC4 Pointed at Ava's project by mistake: refuses, changes nothing | `test_refuses_avas_own_project`, `test_refuses_a_project_with_a_real_oura_connection_and_changes_nothing`, `test_refuses_without_env_demo`, `test_refuses_placeholders`, `test_refuses_when_tables_are_missing` |
| AC5 Both suites pass with nothing real | `pytest` 407 passed, `npm test` 113 passed |

### #29 Patterns dashboard
| AC | Test(s) |
|---|---|
| AC1 Saving opens Patterns | `Patterns › saving on Tonight opens Patterns...` |
| AC2 14 nights of sleep and readiness on a chart, HRV on its own, gaps for no ring data | `Patterns › charts sleep and readiness...` (gap paths), `› charts HRV on its own...`, `test_window_is_14_nights_ending_today_oldest_first`, `test_missing_nights_and_values_are_gaps_never_zero` |
| AC3 Hover or tap a night: date, scores, tags from the evening before | `Patterns › charts sleep and readiness...` (keyboard readout), `test_tags_come_from_the_evening_before` |
| AC4 Tag cards with counts on every number | `Patterns › words tag cards from the template...`, `test_tag_card_compares_with_and_without_with_counts`, `test_three_and_three_rule_and_sorting`, `test_other_nights_need_an_entry_the_evening_before`, `test_no_ring_nights_are_left_out_of_every_count`, `test_a_missing_value_only_drops_out_of_its_own_average` |
| AC5 Never a cause; the not-medical-advice note | `Patterns › never says a habit causes a score...`, `test_module_never_talks_about_causes_or_calls_claude` |
| AC6 Not connected: Connect, no sample; demo labeled | `Patterns › not connected...`, `› labels demo data...`, `test_not_connected_is_none_and_never_sample`, `test_demo_source` |
| AC7 Both suites pass with nothing real | `pytest` 423 passed, `npm test` 126 passed |

### #30 Deploy
| AC | Test(s) |
|---|---|
| AC1 The live journal app works on a phone | Ava's check on https://patterns-journal.onrender.com; locally `test_app_paths_get_index_html`, `test_real_files_are_served`, `test_api_is_never_shadowed`, the local image check in `docs/deploy.md` |
| AC2 Connect Oura comes back to the live app | `test_app_paths_get_index_html` (`/oura/callback/` loads the app), `render.yaml`'s live return address (`test_render_yaml_lists_every_variable_and_no_secret_values`), plus Ava's live check |
| AC3 Graders see only made-up data, labeled | #28's demo tests, `PATTERNS_DEMO` in `render.yaml`, plus Ava's live check |
| AC4 No secret key in the page or /env.js | `test_env_js_gives_only_the_url_and_publishable_key`, `test_a_secret_key_in_the_publishable_slot_is_never_sent` (2), `test_files_outside_dist_are_never_served`, `test_dockerfile_and_dockerignore`, `supabase settings (#30)` (3 Vitest), the local image check |
| AC5 Logs hold errors only | `test_dockerfile_and_dockerignore` (`--no-access-log`), the local image check (no request lines) |
| AC6 Suites pass and the image builds and answers | `pytest` 441 passed, `npm test` 129 passed, `docker build` and the local run in `docs/deploy.md`; `test_requirements_are_pinned`, `test_window_ends_on_the_browsers_date`, `test_a_date_far_ahead_is_refused` |

### #31 README "How to run it"
| AC | Test(s) |
|---|---|
| AC1 A fresh clone runs from the README alone and signs in with the demo login | Claude's fresh clone in a new folder on 2026-12-10 (install, `npm run build`, `.env` from `.env.example`, `uvicorn` alone): health ok, page 200, `/api/me` 401, `/env.js` with no secret, clean log. Sign-in: Ava created a grader login in the patterns-demo project and signed in with it on 2026-12-10 after setting its user ID as `ALLOWED_USER_ID` (on Render, and in the clone's `.env`). |
| AC2 The seed command gives 14 demo nights ending today | `test_seeds_from_a_demo_env_without_env_demo`, `test_env_demo_still_wins_over_a_demo_env`, plus the fresh-clone run: "20 entries and 21 nights, 2026-11-19 to 2026-12-10" |
| AC3 `.env.example` lists every setting, no values | `test_env_example_lists_every_setting_with_no_values` (fails if a name the code reads is missing, or a value is filled in) |
| AC4 Ava's own `.env` is never seeded | `test_refuses_avas_env_without_patterns_demo`, plus the existing `test_refuses_avas_own_project` and the real-Oura-connection refusal |
| AC5 README has the seven parts and the Try it line | Read against the guidelines' template |
| AC6 Suites pass | `pytest` 445 passed (4 new), `npm test` 129 passed |

### #32 Tags after the answers change
| AC | Test(s) |
|---|---|
| AC1 A changed answer shows "Your answers changed. Check your tags." | Tonight `Back and a changed answer show the line...`; Past entries `shows the line, then Suggest replaces...`, `an entry from before tag sources...` (line without the hint) |
| AC2 Suggest then replaces Claude's earlier tags, keeps typed ones | the same two tests (pills, and Claude is sent only the typed tags); `replaceSuggested (#32)` (3 unit tests) |
| AC3 Unchanged answers: Suggest removes nothing | Tonight `Suggest again with the same answers...`; Past entries `unchanged answers: no line...` |
| AC4 Past entries saves the new tags with the right marks | Past entries `shows the line, then Suggest replaces...` (`suggested_tags: ['tea']`), `Save changes sends ... the Claude tags still there` |
| AC5 Suites pass | `npm test` 137 passed, `pytest` 445 passed |

### #33 Tag statistics
| AC | Test(s) |
|---|---|
| AC1 A result line per score with p and both counts | `test_tag_tests_result_counts_and_holm`, `test_close_scores_read_could_be_chance`, `test_welch_matches_scipy` (6); Vitest `#33 › adds a result line per score...` |
| AC2 Fewer than 5 a side: too few, no p | `test_five_and_five_rule`, `test_tag_tests_result_counts_and_holm` (HRV missing on every tagged night), `test_welch_needs_two_values_a_side_and_some_spread`; Vitest `... and too few with no p` |
| AC3 Holm-adjusted across tags | `test_holm_worked_example`, `test_two_testable_tags_are_holm_adjusted_together` |
| AC4 Every stored night, with the count and span | `test_tag_tests_use_every_stored_night_and_report_the_span`, `test_no_entry_and_no_ring_nights_are_left_out_and_future_nights_too`, the route test; Vitest `says what the tests ran on` |
| AC5 Never significant, proves, or causes; note stays | `test_module_never_talks_about_causes_or_calls_claude`; Vitest `never says significant, proves, or causes` |
| AC6 Suites pass | `pytest` 460 passed, `npm test` 141 passed |

### #34 Tag results in pictures and plain words
| AC | Test(s) |
|---|---|
| AC1 Clear finding: sentence, dot chart of every night, "1 time in N" | Vitest `#34 › puts each clear finding first...`; pytest `test_tag_tests_result_counts_and_holm` (`values`) |
| AC2 Nothing stands out | Vitest `says when nothing stands out` |
| AC3 One chart per score, counts, clear ones stand out | Vitest `shows every tested tag in one chart...` (rows, `data-clear`, score switch) |
| AC4 Unclear and untested only in the short lines | Vitest `puts untested tags in one short line...`, `says when nothing stands out` (no-clear line) |
| AC5 Method in a closed section, never causes | Vitest `explains the method in a closed section`, `never says a habit causes a score...` |
| AC6 Suites pass | `npm test` 142 passed, `pytest` 460 passed |

## Negative and edge cases

The negative tests below fall into five groups:

- **Empty data:**
  - `app::test_past_entries_empty_state`
  - `api_e::test_list_empty`
  - `nights::test_connected_without_rows_gives_sample`
  - `api_n::test_connected_with_no_nights_falls_back_to_sample`
  - `app::test_deleting_last_entry_shows_empty_state`
- **Invalid input:**
  - blank entries: `api_e::test_create_blank_is_400`
  - bad dates: `api_e::test_create_bad_date_is_422_without_answer_text`
  - unknown questions: `api_e::test_create_unknown_question_is_400`
  - messy tags: `entries::test_parse_tags`, `tagger::test_normalize`
  - malformed sample data: `test_sample_data::test_missing_field_raises`
- **Logged-out or wrong account:**
  - `api::test_me_without_bearer_token_is_401`
  - `api_e::test_every_route_needs_sign_in`
  - `api::test_other_account_is_403`
  - `App › shows SignIn when signed out and does not call the API`
- **Outside service fails:**
  - Supabase down: `api::test_supabase_unreachable_is_503`, `api_e::test_database_error_is_503_without_details`
  - Oura refuses: `oura::test_fetch_error_status_maps_to_message`
  - Claude fails: `tagger::test_api_errors_raise_plain_message_without_answers`
  - the API is unreachable from the browser: `api.test › uses a plain message when the API is unreachable`
- **Date edges:** `links::test_next_night_date` covers month end, year end, and leap day.

## The flow I'd be most embarrassed to ship broken

**Saving tonight's entry and keeping it private.**
- A lost or overwritten entry would break trust in the log. That's covered by the #3 tests above.
- Journal text in the logs, or Oura data sent to Claude, would break the privacy rules and Oura's agreement. Covered by:
  - `tagger::test_request_has_no_oura_data`
  - `api_n::test_nights_never_logs_values_or_calls_claude`
  - `api_e::test_create_does_not_log_answer_text`
  - `api_e::test_suggest_does_not_log_answer_text`
  - `Tonight › never logs answers, tags, or scores`

## Proof the suite works

On 2026-11-28 I broke three covered paths on purpose, one at a time. I ran the suite after each break, then reverted with `git checkout`.

| Break | Change | Result |
|---|---|---|
| 1. Entries link to the same night | `links.py`: `timedelta(days=1)` changed to `days=0` | **14 failed**: 5 cases of `test_next_night_date`, plus `test_statuses_and_order`, `test_partial_night_still_linked`, `test_linked_count_skips_empty_nights`, `test_load_linked_when_connected`, `test_link_one_uses_full_stored_range`, and 4 Streamlit "Next night" tests |
| 2. Any signed-in account is let through | `api/auth.py`: allowed-user check changed to `if False:` | **2 failed**: `test_other_account_is_403`, `test_blank_allowed_user_is_403` |
| 3. Suggest tags replaces typed tags instead of merging | `Tonight.tsx`: `setTags((prev) => mergeTags(prev, found))` changed to `setTags(found)` | **2 failed** (Vitest): "Suggest tags sends only the pairs, merges after typed tags..." and "sends all answers, tags, and suggested tags..." |

After reverting, `pytest` gave 220 passed and `npm test` gave 41 passed.

## Not covered, and why

| Gap | Why | How it was checked instead |
|---|---|---|
| Real Claude choices (#11 AC2 reuse, AC5 "not mentioned") | Model output isn't a fixed result, and tests must not call Claude. | `scripts/check_tags.py` ran 12 synthetic nights against real Claude in #13: 12 of 12 matched, at about $0.004 a night. The script's scoring is tested with a mocked Claude (`tagger::test_check_tags_script_scores_cases`). |
| Real Oura round trip (consent page, live fetch) | Tests must not call Oura, and the real API needs Ava's account and membership. | A manual check in #10 on 2026-11-12: connect, fetch, average HRV with `daily`, renewal, and disconnect. |
| Magic-link email end to end | It needs a real inbox, and Outlook was down. | The send call is unit tested (`SignIn › sends the OTP without creating a user...`). The end-to-end retest is on the backlog. |
| Layout at 360px, colours, fonts (#18 AC5, #21 AC6) | Visual. jsdom doesn't lay out pages. | Manual checks at 360px on 2026-11-12, and Ava's phone-sized check-in for #21 on 2026-11-23 (`docs/features/frontend.md`). |
| Streamlit sign-in | Streamlit has no sign-in. It runs on localhost only, by design. | On the backlog ("Streamlit has no sign-in"). The new UI is the signed-in path. |
| Real Supabase (row-level security, migrations) | Tests use `FakeClient`. | Migrations were run on the real project, and real check-ins were done in #3 to #6 and #21. RLS has no policies, so the publishable key can't read tables. |

Coverage bar from Lab 7: _to fill in_. A line-coverage number hasn't been measured yet. The traceability above is the bar used so far.
