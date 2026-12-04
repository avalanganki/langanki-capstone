"""Made-up entries and Oura nights for the patterns-demo project (issue #28).

Everything here is synthetic: no real journal text and no real Oura data (CLAUDE.md).
Only the habits the app tracks: caffeine, workouts, stress, naps, and the last hour before
bed (Ava's topic rule, 2026-12-03). Pure: builds rows, never reads or writes a database.

The habits are drawn at random, then the next night's scores are nudged by them, so the
Patterns dashboard has something to show. That is a property of this made-up data only,
never a claim about what causes sleep changes.
"""

import datetime
import random

import questions
from entries import QUESTIONS

SEED = 27
DAYS = 21  # nights dated today-20 .. today; entries for the evenings before them
NO_RING_DAYS_AGO = 9  # one night with no ring data
SKIPPED_DAYS_AGO = 4  # one evening with no entry

DEMO_TOKEN = "demo-not-a-real-token"  # the placeholder Oura connection, so the app shows the nights

Q_ENERGY, Q_CAFFEINE, Q_EVENING = QUESTIONS

ENERGY = {
    "low": ["Pretty tired most of the day", "Low energy after lunch", "Dragged through the afternoon"],
    "mid": ["Fine, pretty normal", "Steady most of the day", "Okay, a small dip around 3"],
    "high": ["Lots of energy all day", "Felt sharp and awake", "Really good, got a lot done"],
}
CAFFEINE = {
    "morning": ["One coffee at 8am", "Coffee around 9", "A latte at 7:30"],
    "late": ["Coffee at 8am and another at 3pm", "Iced coffee around 4pm", "Black tea at 3"],
    "none": ["No caffeine today", "None today"],
}
EVENING = {
    "reading": ["Read a book in bed", "Read for half an hour"],
    "meditation": ["Ten minutes of meditation", "Some breathing exercises"],
    "late screens": ["Watched TV until I fell asleep", "Scrolled my phone in bed"],
    "late meal": ["Ate a late dinner right before bed", "Had a big snack right before bed"],
}
SCORE_ANSWERS = {
    "low": ["Stiff and a bit slow", "Heavy legs most of the morning"],
    "high": ["Felt light and focused", "Easy morning, good mood"],
}

# How the next night moves after each habit in this made-up data: (sleep, readiness, hrv).
NUDGES = {
    "late caffeine": (-9, -3, -4.0),
    "late workout": (-4, -6, -3.0),
    "late screens": (-4, -1, -1.0),
    "late meal": (-5, -2, -2.0),
    "stress": (-3, -4, -5.0),
    "reading": (3, 1, 1.0),
    "meditation": (4, 2, 3.0),
}


def _day(today, days_ago):
    return today - datetime.timedelta(days=days_ago)


def _habits(rng):
    caffeine = rng.choices(["morning", "late", "none"], weights=[6, 3, 1])[0]
    workout = rng.choices(["none", "day", "late"], weights=[5, 3, 2])[0]
    evening = rng.choices(list(EVENING), weights=[35, 25, 25, 15])[0]
    return {
        "caffeine": caffeine,
        "workout": workout,
        "evening": evening,
        "stress": rng.random() < 0.3,
        "nap": rng.random() < 0.15,
    }


def _tags(h, energy):
    tags = []
    if energy != "mid":
        tags.append(f"{energy} energy")
    tags.append({"morning": "caffeine", "late": "late caffeine", "none": "no caffeine"}[h["caffeine"]])
    if h["caffeine"] == "late":
        tags.insert(len(tags) - 1, "caffeine")
    if h["workout"] != "none":
        tags.append("workout")
    if h["workout"] == "late":
        tags.append("late workout")
    if h["stress"]:
        tags.append("stress")
    if h["nap"]:
        tags.append("nap")
    tags.append(h["evening"])
    return tags


def _night(rng, after):
    """A night's scores, nudged by the habits of the evening before it (or none)."""
    sleep, ready, hrv = 79.0, 77.0, 48.0
    for tag in after:
        ds, dr, dh = NUDGES.get(tag, (0, 0, 0.0))
        sleep, ready, hrv = sleep + ds, ready + dr, hrv + dh
    clamp = lambda v: int(max(50, min(97, round(v))))  # noqa: E731
    return (
        clamp(sleep + rng.gauss(0, 4)),
        clamp(ready + rng.gauss(0, 4)),
        round(max(20.0, hrv + rng.gauss(0, 4)), 1),
    )


def _energy_for(night):
    if not night or night["sleep_score"] is None:
        return "mid"
    if night["sleep_score"] < 70:
        return "low"
    if night["sleep_score"] >= 85:
        return "high"
    return "mid"


def build(today):
    """Return (entries, nights) as database rows, for the 3 weeks ending `today`. Same output for the same date."""
    rng = random.Random(SEED)
    nights_by_date = {}
    entries = []
    follow_ups = [
        ("late workout", "How long was the gym session?", "About an hour"),
        ("reading", "What were you reading?", "A mystery novel"),
        ("late caffeine", "What was the afternoon coffee for?", "Getting through a long meeting"),
    ]

    # Oldest first: the night before the first evening, then evening -> next night, and so on.
    first_night = _day(today, DAYS)
    s, r, h = _night(rng, [])
    nights_by_date[first_night.isoformat()] = {"night_date": first_night.isoformat(), "sleep_score": s, "readiness": r, "avg_hrv": h}

    for days_ago in range(DAYS, 0, -1):
        evening = _day(today, days_ago)
        night_before = nights_by_date.get(evening.isoformat())
        h = _habits(rng)
        energy = _energy_for(night_before)
        tags = _tags(h, energy)

        if days_ago != SKIPPED_DAYS_AGO:
            q1 = rng.choice(ENERGY[energy])
            if h["workout"] == "day":
                q1 += ". Went for a run in the morning"
            if h["stress"]:
                q1 += ". Stressed about a deadline"
            if h["nap"]:
                q1 += ". Took a short nap after lunch"
            q3 = rng.choice(EVENING[h["evening"]])
            if h["workout"] == "late":
                q3 = "Got back from the gym around 9, then " + q3[0].lower() + q3[1:]
            answers = [
                {"question": Q_ENERGY, "answer": q1, "kind": "base", "lead_in": None},
                {"question": Q_CAFFEINE, "answer": rng.choice(CAFFEINE[h["caffeine"]]), "kind": "base", "lead_in": None},
                {"question": Q_EVENING, "answer": q3, "kind": "base", "lead_in": None},
            ]
            score = questions.pick_score_question(night_before)
            if score:
                band = "low" if "low" in score["lead_in"] else "high"
                answers.append({**score, "answer": rng.choice(SCORE_ANSWERS[band])})
            for i, (tag, question, answer) in enumerate(follow_ups):
                if tag in tags:
                    answers.append({"question": question, "answer": answer, "kind": "follow_up", "lead_in": None})
                    follow_ups.pop(i)
                    break
            # Most tags came from Suggest tags; now and then one was typed.
            typed = rng.choice(tags) if rng.random() < 0.4 else None
            entries.append(
                {
                    "entry_date": evening.isoformat(),
                    "answers": answers,
                    "tags": tags,
                    "suggested_tags": [t for t in tags if t != typed],
                }
            )

        night_date = _day(today, days_ago - 1)
        if days_ago - 1 == NO_RING_DAYS_AGO:
            continue  # the ring wasn't worn: no row, so the app shows "No ring data"
        s, r, hv = _night(rng, tags)
        nights_by_date[night_date.isoformat()] = {"night_date": night_date.isoformat(), "sleep_score": s, "readiness": r, "avg_hrv": hv}

    nights = sorted(nights_by_date.values(), key=lambda n: n["night_date"])
    return entries, nights


def placeholder_connection(now):
    """The demo's stand-in Oura connection: lets the app show the seeded nights. Not a real token."""
    return {
        "id": 1,
        "access_token": DEMO_TOKEN,
        "refresh_token": DEMO_TOKEN,
        "expires_at": (now + datetime.timedelta(days=3650)).isoformat(),
        "scope": "daily",
    }
