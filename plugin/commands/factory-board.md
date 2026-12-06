---
description: Dark fabric board — glanceable columnar view of the pipeline (TUI or JSON/NDJSON export).
---
Run `node factory/bin/factory.mjs board`. It renders the same ref-derived task states `/factory-status` reads as 8 columns in pipeline order — `Queue → Prep → Dev → Review → In main → On stand → Accepted → Deferred` — each tagged with the factory stage it belongs to: `backlog` (Queue), `SHIP` (Prep=claim, Dev=implement, Review=score+grade), `LAND` (In main=merge), `BUILD` (On stand=version tag), `ACCEPT` (Accepted=sign-off), `parked` (Deferred). Read-only: it never claims, writes, or mutates refs.

Flags: `--watch` (re-render on an interval, default 3s, `--interval N` to change it; `q` or Ctrl-C exits) · `--json` (the full board model) · `--ndjson` (header line + one card per line, for streaming) · `--no-fetch` (skip the git fetch, use local refs as-is) · `--color` / `--no-color` (force or suppress ANSI).

The JSON/NDJSON export is a neutral model other tools (a web Kanban, Obsidian, anything) can build their own view on.

**Gap — Accepted:** this version records no client approvals, so the Accepted column stays empty; landed work sits in "In main" or "On stand".

Prefer this for a glanceable look at where every task sits; prefer `/factory-status` for the reward report and escalation list.
