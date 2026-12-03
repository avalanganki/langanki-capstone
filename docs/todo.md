# Todo

Items moved from `docs/backlog.md` that we are working on now.

## Order (Ava, 2026-12-03, after checking #23)

Each item gets its GitHub issue when it starts.

- [ ] #26 Suggest tags respects tags already added (v0.4.0, US04, bug), branch `dev/26-suggest-respects-tags`: send the tags already on the entry, tell Claude not to suggest one that means the same, and drop near-duplicates in code. Found by Ava: she typed "less caffeine" and Claude suggested "caffeine".
- [ ] Refresh the nightly questions for demo users (v0.7.0, US07). Ava chose "same topics, broader":
  1. How was your energy today?
  2. Did you have caffeine today? When?
  3. What did you do in the last hour before bed?

  **No alcohol anywhere in the project (Ava, 2026-12-03):** not in the questions, the seed tags, or synthetic data. Old entries keep their saved wording, and still open, edit, and get tag suggestions.
- [ ] Demo data (v0.6.0, US06): synthetic entries and nights seeded into the separate `patterns-demo` Supabase project. Ava's own project is left alone (Ava, 2026-12-03). After the question refresh, so the demo uses the new questions. No alcohol.
- [ ] US08 Patterns dashboard tab (v0.8.0): trend metrics over the last 14 days, including tags, every number with its night count. **After saving on Tonight, the app goes to the dashboard (Ava, 2026-12-03).** Past entries stays as it is.
- [ ] Deploy: `patterns-journal` (Ava's real app) and `patterns-demo` on Render.
- [ ] Retire Streamlit.
