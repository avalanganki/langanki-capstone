# Patterns

A nightly reflection app that uses Claude to ask contextual questions about your day, so you can build a meaningful log and track trends in what affects your sleep, HRV, heart rate, and other Oura ring metrics.

## Why

Oura shows *what* your sleep and readiness scores are, but not *why*. The app's built-in tagging feature is hard to find and easy to forget, so most days go unlogged. Patterns replaces tagging with a short, journal-style check-in at bedtime:

1. You wind down for bed and open Patterns.
2. Claude asks a few questions shaped by your day and your recent scores.
3. Your answers become a log you can compare against your Oura data over time.

The goal is to spot correlations between lifestyle factors and how you feel the next day.

## Who it's for

Biohackers who check their Oura stats every day and want to learn which habits help and which hurt. The first user is the author.

## Open questions

- How much data needs to be filtered in to make the questions useful.
- Whether Claude's suggested questions actually help surface correlations.

## Project docs

| Doc | Description |
| --- | --- |
| [Concept brief](01-concept-brief.md) | Pitch, target user, the job the app does, and the biggest unknown |
| [PRD](02-prd.md) | Product requirements |
| [Architecture](03-architecture.md) | Stack, deploy, and the request trace |
| [Frontend decision](decisions/frontend_decision.md) | Why React + FastAPI replaced Streamlit, and how it turned out |
| [Deploy](deploy.md) | The two Render services and how to check them |
| [Feature evidence](features/) | Checks and tests per issue (for example `frontend.md`, `backend.md`) |

## Status

Live on Render since Dec 4, 2026: https://patterns-journal.onrender.com (Ava's app) and https://patterns-demo.onrender.com (made-up data). Setup and run instructions are in the root `README.md`. Work in progress is in `todo.md`.
