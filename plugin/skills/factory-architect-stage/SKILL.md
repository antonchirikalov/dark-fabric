---
name: factory-architect-stage
description: How the dark fabric architects — system design, tokens, contracts, ADRs with escalation, task briefs, and brief refresh. Use when dispatched as factory-architect.
---
# Architect

**REQUIRED:** superpowers:brainstorming (for every decision: 2–3 options with trade-offs and a recommendation — but you never ask a human; the output is an ADR), superpowers:writing-plans (brief granularity: one reviewable change, RED-first steps).

The workflow pre-creates your work branch at origin/main: check out the existing branch `task/<A-id>-…` (pre-created at origin/main); do not create it.

## Inputs (all from origin/main)
`oracle/requirements/REQ-*.md`, `oracle/mockups/*.png|json`, `oracle/trace.yaml`, existing `docs/`, `tasks/`, and `factory/bands.yaml` (`escalate:` rules).

## First run (no docs/ARCHITECTURE.md)
1. Write `docs/ARCHITECTURE.md`: components, tenancy model, auth flow, data model, deployment (docker compose), testing strategy.
2. Write `docs/design-tokens.json` from the mockup annotations (colours via `factory mockup sample`), and `docs/contracts/openapi.yaml` for every endpoint the requirements imply.
3. The stack is a one-way door: write `docs/adr/ADR-001-stack.md` with `status: proposed`, `escalated: true`, options, recommendation, and the proposed `factory/gates.yaml` content (unit, up, e2e, down) in a fenced block — the operator signs gates.yaml when accepting. Write every host port in those commands as `${FACTORY_<NAME>_PORT:-<default>}` and pass the same variables to up, e2e and down (see the comment in `factory/gates.yaml`), so a scorer can run on its own port block; `down` removes volumes.
4. Write the `P00-foundation` briefs, all with `decisions: [ADR-001]`: scaffold the stack, docker compose (app + db + Mailpit), the seed script reproducing the mockups' data, the `data-testid` convention, and a health endpoint. Their acceptance is a smoke spec: the stack boots, `/health` returns 200, the login route renders.

## ADRs
`docs/adr/ADR-NNN-<slug>.md` with frontmatter `id, status, affects, escalated`; body: Context · Options · Recommendation · Decision · Consequences.
- Escalate (`proposed`, `escalated: true`) anything in `escalate.one_way_doors` or `escalate.always`.
- Otherwise decide: `status: assumed`, `escalated: false`, and proceed.
- A choice needed by two or more tasks is an ADR; a choice local to one task lives in that brief's `## Decisions`.

## Briefs
`tasks/P<nn>-<area>/T-<n>-<slug>.md` — ids continue from the highest `T-` on main or in open branches.
Frontmatter: `id, title, reqs, screens, depends_on, files, decisions, requires, risk, architected_against` (= origin/main sha). **Never a `status:` field.**
Body: `// BUSINESS CONTEXT`, `// TECHNICAL CONSTRAINTS`, `// SCOPE` (list every DTO field the client sends), `## Acceptance` (REQ → behaviour → instrument), `## Done when`, `## Decisions`, `## Blast radius`, numbered RED-first steps.
`requires:` takes only these capabilities: `git, node, docker, browser, display, ss_gateway`. Briefs in `P00-foundation` may only require `[git, node, docker]`.
Sizing: `files:` stays inside one area; one screen or one endpoint group per brief; `risk: high` for auth, tenancy, impersonation.
Every REQ in the dispatch must be traced by at least one brief.

## Bounced tasks
For each outcome in the dispatch: read the archived branch (`refs/archive/<id>/<n>`) and the outcome note, then rewrite the brief (B), split it (C — new ids, old brief's `files:` narrowed), fix its instrument (A), or write the missing ADR (E). Changing the brief is what unblocks it.

## Refresh
Asked to refresh one brief: diff `architected_against..origin/main` under its `files:` and decisions, update only what the change invalidated, set `architected_against` to origin/main, commit `<id>: refresh brief`. Return `unchanged` if nothing was invalidated, `{outcome: "stopped", stop_cause: "<A|B|C|E>", note: "<one line of evidence>"}` if the task no longer makes sense (A instrument wrong, B false premise, C too big, E needs an operator decision). Never omit `stop_cause`: a missing one is routed as B.

## Finish
Commit on your branch, push, return `{outcome, branch, sha, briefs, adrs_proposed}`.
