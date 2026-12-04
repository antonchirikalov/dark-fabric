---
name: factory-implement
description: How the dark fabric implements one task brief — TDD red→green against the brief's acceptance spec, gates, push. Use when dispatched as factory-implement.
---
# Implement one task

**REQUIRED:** superpowers:test-driven-development, superpowers:verification-before-completion. On any failing gate use superpowers:systematic-debugging before changing code.

## Inputs
The dispatch names the task id, the brief path, the branch, the attempt number and, on rework, the exact findings to fix. If the dispatch says the brief was refreshed on the task branch, read the brief from the branch (`git show origin/<branch>:<path>`); otherwise read it from `origin/main`.

## Steps
1. `git fetch origin --prune`. If `origin/<branch>` exists, check it out; otherwise `git switch -c <branch> origin/main`.
2. Read, in order: the brief (from the branch if the dispatch says it was refreshed there, otherwise `git show origin/main:<path>`), every ADR in its `decisions:`, `docs/ARCHITECTURE.md`, `docs/contracts/openapi.yaml`, `docs/design-tokens.json`, and `acceptance/<id>.spec.ts`. Do not read other tasks' code unless the brief's Blast radius names it.
3. **Stop early** (return `outcome: stopped`, commit nothing) when:
   - A — the acceptance spec cannot pass for any correct implementation (wrong selector, wrong instrument);
   - B — the brief's premise is false on current main (file/endpoint it relies on is not there);
   - C — the brief needs changes outside its `files:` globs or is clearly more than one reviewable change;
   - E — the brief requires a decision no ADR records.
   When stopping, return `{outcome: "stopped", stop_cause: "<A|B|C|E>", note: "<one line of evidence>"}` using the letters above (A instrument wrong, B false premise, C too big, E needs a decision). Never omit `stop_cause`: a missing one is routed as B.
4. **RED:** run the acceptance spec via the e2e gate in `factory/gates.yaml` (`{spec}` = `acceptance/<id>.spec.ts`) and confirm it fails for the expected reason. Record the failure line.
5. For each numbered step in the brief: write the failing unit test, run it (RED), write the minimal code, run it (GREEN). Commit each step: `<id>: <what changed>`.
6. On rework, fix **exactly** the listed findings. A finding with `Unverified premise:` — verify it first; if it is false, say so in the commit message and leave the code.
7. Run every gate in `factory/gates.yaml` locally — under your own compose project (`export COMPOSE_PROJECT_NAME=$(basename "$PWD")`), on the default ports, never a `FACTORY_*` block set for the scorer — then preview the score: `node factory/bin/factory.mjs score run <id> --sha $(git rev-parse HEAD)` (no `--write-ref`; CI writes the real one). Fix until it passes.
8. Update the brief's `## Updates — Implement` only if you refreshed nothing else; never touch other briefs.
9. `git push -u origin <branch>`.
10. Run the `down` gate (same `COMPOSE_PROJECT_NAME`) before you return, whether you pushed or stopped: a stack you leave up holds ports other lanes and the scorer need. Return `{outcome: "pushed", sha: <HEAD>}`.

## Never
- Edit `acceptance/**`, `oracle/**`, `factory/**`, `docs/adr/**`, `.claude/**` — the scorer fails you at L0 and the hook blocks you.
- Weaken, skip or delete a test to get green. Disable a lint rule. Add `--no-verify`.
- Introduce a colour, font size or spacing not in `docs/design-tokens.json`.
- Add a dependency not named in the brief or an ADR.
- Return with a docker compose stack of yours still running.
