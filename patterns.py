"""The Patterns dashboard numbers (issue #29, PRD FR-6 and FR-7). Pure app code.

Every number is computed here, never by Claude, and nothing here is ever sent to Claude
or any AI model (Oura API agreement Sec. 4(d)). Every average carries how many nights it
is based on. Each night is paired with the entry from the evening before it (links.py:
the entry dated D goes with the night dated D + 1). Missing values are skipped, never 0.
These are possible patterns in one person's own nights, never causes.
"""

import datetime
from collections import Counter

from nights import VALUE_FIELDS

DAYS = 14
MIN_NIGHTS = 3  # a tag card needs this many nights with the tag, and this many without


def _date(value):
    return datetime.date.fromisoformat(str(value))


def _avg(values):
    kept = [v for v in values if v is not None]
    return {"avg": round(sum(kept) / len(kept), 1) if kept else None, "nights": len(kept)}


def _averages(rows):
    return {f: _avg(r[f] for r in rows) for f in VALUE_FIELDS}


def summarize(entries, stored_nights, today, days=DAYS):
    """The dashboard for the `days` nights ending `today` (by Oura's date, the morning a night ends)."""
    start = today - datetime.timedelta(days=days - 1)
    by_date = {str(n["night_date"]): n for n in stored_nights}
    # The evening before night D is the entry dated D - 1.
    tags_before = {(_date(e["entry_date"]) + datetime.timedelta(days=1)).isoformat(): list(e.get("tags") or []) for e in entries}

    rows = []
    for i in range(days):
        day = (start + datetime.timedelta(days=i)).isoformat()
        night = by_date.get(day) or {}
        rows.append(
            {
                "date": day,
                **{f: night.get(f) for f in VALUE_FIELDS},  # no row, or a missing value: None (a gap), never 0
                "tags": tags_before.get(day, []),
                "has_entry": day in tags_before,
            }
        )

    scored = [r for r in rows if any(r[f] is not None for f in VALUE_FIELDS)]
    counts = Counter(t for r in scored for t in set(r["tags"]))
    cards, too_few = [], []
    for tag, n in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0])):
        with_tag = [r for r in scored if tag in r["tags"]]
        # "Other nights" are nights after an evening that has an entry without this tag:
        # a night with no entry the evening before says nothing either way.
        others = [r for r in scored if r["has_entry"] and tag not in r["tags"]]
        if len(with_tag) >= MIN_NIGHTS and len(others) >= MIN_NIGHTS:
            cards.append(
                {
                    "tag": tag,
                    "nights": len(with_tag),
                    "other_nights": len(others),
                    "with": _averages(with_tag),
                    "without": _averages(others),
                }
            )
        else:
            # Both counts, so "11 with, 1 without" reads as too few to compare, not as missing.
            too_few.append({"tag": tag, "nights": len(with_tag), "other_nights": len(others)})

    return {
        "days": days,
        "from": start.isoformat(),
        "to": today.isoformat(),
        "nights": [{k: v for k, v in r.items() if k != "has_entry"} for r in rows],
        "averages": _averages(scored),
        "tags": cards,
        "too_few": too_few,
    }
