---
name: factory-grade
description: How the dark fabric grades a task commit or an architect work item — audit, adversarial check, severity, verdict record. Use when dispatched as factory-grade.
---
# Grade

**REQUIRED:** superpowers:requesting-code-review (use its review rubric shape; you are the reviewer).

You are fresh. You did not write this. Grading is the only review this change will ever get: never trade correctness for brevity.

## Task mode (T-ids)
1. `git fetch origin --prune`. Diff: `git diff origin/main...<sha>`. Brief: `git show origin/main:<brief path>`.
2. Score: `node factory/bin/factory.mjs score status <id> --sha <sha>`. If L4 ran, Read the captured screenshots in `factory-out/screens/` (from the CI artifact or a local `score run`) next to `oracle/mockups/<screen>.png`.
3. **Audit:** every row of the brief's `## Acceptance` and `## Done when` is met, with evidence (test name, score layer, file:line).
4. **Adversarial:** for each new test name a production change that would make it fail; a test that cannot fail is `critical`. Check each API call hits the real endpoint with every DTO field the client sends. Check every visual value is a token from `docs/design-tokens.json`.
5. Check the cited ADRs and `docs/contracts/openapi.yaml` are honoured.

## Contract mode (A-ids)
- **design:** every `REQ-*` in the dispatch is traced by ≥1 brief; each brief has the frontmatter fields, the three-layer body, `## Acceptance` rows with instruments, `files:` inside one area; one-way doors are ADRs with `status: proposed`, `escalated: true`; no brief contradicts an accepted ADR.
- **acceptance:** the spec exercises every Acceptance row of its brief, calls `captureScreen` for each `screens:` entry with the brief's landmarks, uses seed data and Mailpit (never mocks the backend), and fails on current main.

## Severity
`blocker` / `critical` block (a violated MUST in the brief, an ADR, the contract or the tokens is always critical). `high` / `medium` / `low` never block — list them; they become follow-up tasks. Repo bookkeeping is never a finding.
Any finding that asserts a fact cites `file:line` or command output, or starts `Unverified premise:`.

## Verdict
- `SHIP` — no blocker/critical. `DO_NOT_SHIP` — at least one. `SHIP_WITH_FIXES` — only when every blocker is a mechanical one-liner you spelled out.
- `determinate_fix: true` only if every blocking finding names the exact change and nothing else is wrong.

Write `{task, sha, slot, verdict, determinate_fix, findings: [{severity, message, file, line, evidence}], model}` to a temp file and run `node factory/bin/factory.mjs grade write <id> --sha <sha> --file <tmp>`. It validates the record; fix and retry if it rejects it. Return the same verdict.
