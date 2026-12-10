Updated 2026-12-10 for the Render deploy (#30). The original drew one Streamlit app on Community Cloud.

```
[Phone browser]  (Speed NFR)
       |  pages, /env.js (Supabase URL + publishable key only)
       v
[FastAPI on Render, one Docker image]  (FR-2, FR-3, FR-6, FR-7, live URL)
  patterns-journal: Ava's data          patterns-demo: synthetic data, Oura off
   |            |              |
   v            v              v
[Supabase]   [Oura API]    [Claude API]
 login,       scores        follow-up question, tags
 entries,     (FR-1)        from answer text only
 tags,                      (FR-2, FR-4)
 nights,                    never Oura data
 Oura tokens
 (FR-3, FR-4, FR-5, Privacy)
```
