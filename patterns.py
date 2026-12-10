"""The Patterns dashboard numbers (issue #29, PRD FR-6 and FR-7). Pure app code.

Every number is computed here, never by Claude, and nothing here is ever sent to Claude
or any AI model (Oura API agreement Sec. 4(d)). Every average carries how many nights it
is based on. Each night is paired with the entry from the evening before it (links.py:
the entry dated D goes with the night dated D + 1). Missing values are skipped, never 0.
These are possible patterns in one person's own nights, never causes.
"""

import datetime
import math
from collections import Counter

from nights import VALUE_FIELDS

DAYS = 14
MIN_NIGHTS = 3  # a tag card needs this many nights with the tag, and this many without
TEST_MIN_NIGHTS = 5  # the t-test (#33) needs this many nights with the tag, and this many without, per score
CUTOFF = 0.05  # a Holm-adjusted p under this reads "Unlikely to be chance alone"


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


# --- Tag statistics (issue #33): Welch's t-test, Holm-adjusted. Pure Python, no SciPy. ---


def _betacf(a, b, x):
    """Continued fraction for the incomplete beta function (modified Lentz)."""
    tiny, eps = 1e-300, 3e-14
    qab, qap, qam = a + b, a + 1.0, a - 1.0
    c, d = 1.0, 1.0 - qab * x / qap
    d = 1.0 / (d if abs(d) > tiny else tiny)
    h = d
    for m in range(1, 300):
        m2 = 2 * m
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1.0 + aa * d
        d = 1.0 / (d if abs(d) > tiny else tiny)
        c = 1.0 + aa / c
        c = c if abs(c) > tiny else tiny
        h *= d * c
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1.0 + aa * d
        d = 1.0 / (d if abs(d) > tiny else tiny)
        c = 1.0 + aa / c
        c = c if abs(c) > tiny else tiny
        delta = d * c
        h *= delta
        if abs(delta - 1.0) < eps:
            break
    return h


def _betainc(a, b, x):
    """Regularized incomplete beta I_x(a, b)."""
    if x <= 0.0:
        return 0.0
    if x >= 1.0:
        return 1.0
    front = math.exp(math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b) + a * math.log(x) + b * math.log(1.0 - x))
    if x < (a + 1.0) / (a + b + 2.0):
        return front * _betacf(a, b, x) / a
    return 1.0 - front * _betacf(b, a, 1.0 - x) / b


def welch(a, b):
    """Welch's t-test: (t, df, two-sided p), or None with fewer than 2 values a side or no spread at all."""
    if len(a) < 2 or len(b) < 2:
        return None
    ma, mb = sum(a) / len(a), sum(b) / len(b)
    va = sum((x - ma) ** 2 for x in a) / (len(a) - 1)
    vb = sum((x - mb) ** 2 for x in b) / (len(b) - 1)
    sa, sb = va / len(a), vb / len(b)
    if sa + sb == 0:
        return None
    t = (ma - mb) / math.sqrt(sa + sb)
    df = (sa + sb) ** 2 / ((sa**2 / (len(a) - 1) if sa else 0.0) + (sb**2 / (len(b) - 1) if sb else 0.0))
    p = _betainc(df / 2.0, 0.5, df / (df + t * t))
    return t, df, min(1.0, max(0.0, p))


def holm(ps):
    """Holm's step-down adjustment for testing several tags at once. Same order in, same order out."""
    order = sorted(range(len(ps)), key=lambda i: ps[i])
    adjusted, running = [0.0] * len(ps), 0.0
    for rank, i in enumerate(order):
        running = max(running, min(1.0, (len(ps) - rank) * ps[i]))
        adjusted[i] = running
    return adjusted


def tag_tests(entries, stored_nights, to):
    """For each tag, each score: nights after the tag vs other nights, over ALL stored nights up to `to`.

    "Other nights" follow an evening with an entry but without the tag, as on the tag cards.
    Nights with no entry the evening before, or no ring data, are left out. A score is tested only
    with TEST_MIN_NIGHTS values on each side; p is Holm-adjusted across the tags tested for that score.
    """
    tags_before = {(_date(e["entry_date"]) + datetime.timedelta(days=1)).isoformat(): set(e.get("tags") or []) for e in entries}
    nights = sorted(
        (n for n in stored_nights if str(n["night_date"]) <= to.isoformat() and str(n["night_date"]) in tags_before),
        key=lambda n: str(n["night_date"]),
    )
    nights = [n for n in nights if any(n.get(f) is not None for f in VALUE_FIELDS)]
    counts = Counter(t for n in nights for t in tags_before[str(n["night_date"])])
    tags = sorted(counts, key=lambda t: (-counts[t], t))

    rows = []
    for tag in tags:
        tests = {}
        for f in VALUE_FIELDS:
            with_tag = [n[f] for n in nights if tag in tags_before[str(n["night_date"])] and n.get(f) is not None]
            others = [n[f] for n in nights if tag not in tags_before[str(n["night_date"])] and n.get(f) is not None]
            enough = len(with_tag) >= TEST_MIN_NIGHTS and len(others) >= TEST_MIN_NIGHTS
            result = welch(with_tag, others) if enough else None
            tests[f] = {
                "with": {**_avg(with_tag), "values": with_tag},  # #34: every night, for the dot strips (browser only)
                "without": {**_avg(others), "values": others},
                "raw_p": result[2] if result else (1.0 if enough else None),  # no spread at all: no difference
            }
        rows.append({"tag": tag, "tests": tests})

    for f in VALUE_FIELDS:
        tested = [r["tests"][f] for r in rows if r["tests"][f]["raw_p"] is not None]
        for t, adj in zip(tested, holm([t["raw_p"] for t in tested])):
            t["p"] = round(adj, 4)
            t["result"] = "unlikely_chance" if adj < CUTOFF else "could_be_chance"
        for r in rows:
            t = r["tests"][f]
            if t.pop("raw_p") is None:
                t["p"], t["result"] = None, "too_few"

    return {
        "from": str(nights[0]["night_date"]) if nights else None,
        "to": to.isoformat(),
        "nights": len(nights),
        "tags": rows,
    }

