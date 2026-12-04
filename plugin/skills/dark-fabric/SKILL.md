---
name: dark-fabric
description: Software dark fabric — principles and operator playbook. Use when setting up, running, supervising or explaining a repo where the SDLC (intake → architect → implement → grade → land → build) runs as Claude Code loops and the human is architect-of-last-resort and harness designer.
---
# Dark Fabric

## Principles
1. The human designs the harness and answers escalations; loops do the SDLC.
2. Deterministic control flow (Workflow scripts) — model judgement only inside steps.
3. State is derived from git refs; nobody stores a status field.
4. The oracle (requirements, mockups, scorer, bands.yaml) is protected: operator-signed only.
5. The test writer is never the implementer; the grader is never the implementer.
6. Evidence, not verdicts: "done" is a CI-signed score record.
7. Escalate one-way doors as ADRs; assume the reversible and record it.
8. Concise by default (narration off, schema results); a grade is never shortened.
9. Effort is set per stage in bands.yaml and verified from transcripts.
10. A stall becomes a check or a workflow branch — never more prose.
11. Stage skills build on superpowers (TDD, debugging, review, plans) instead of reinventing them.

## Operator playbook
1. **Install:** `/plugin marketplace add <repo-with-this-plugin>`, `/plugin install dark-fabric`, also install `superpowers`. In the product repo: `/factory-init`, then follow its checklist (GitHub private repo, branch rule on main, Land deploy key, CI signing key secret, `factory/allowed_signers` with principals `operator` and `ci`).
2. **Configure:** edit `factory/bands.yaml` (models, effort, lanes, thresholds, reward weights). Commit it signed: `FACTORY_OPERATOR=1` in your shell lets the guard hook allow your edits; `git commit -S`.
3. **Intake:** `/factory-intake 100000001` (desktop, ss-gateway connected). Review the `intake/<page>` branch, fix annotations if needed, then `git checkout main && git merge --squash intake/<page> && git commit -S -m "oracle: intake <page>" && git push`.
4. **Start loops** (each in its own session; cloud or desktop): `/loop 30m /factory-architect`, `/loop /factory-ship`, `/loop 10m /factory-land`.
5. **Answer escalations:** a push notification names `ADR-NNN`. Edit its `status:` to `accepted` (and `## Decision`), plus `factory/gates.yaml` for the stack ADR, commit signed, push. Blocked tasks become claimable automatically.
6. **Watch:** `/factory-status` (state + reward report). Never fix product code by hand — if output is wrong, fix the spec, the oracle, a skill, or bands.yaml.

## Where things live
`tasks/` briefs · `docs/adr/` decisions · `acceptance/` specs · `oracle/` truth · `factory/` CLI + bands.yaml + gates.yaml · refs: `claim/*`, `task/*`, `refs/scores|grades|outcomes|archive|usage/*`.
