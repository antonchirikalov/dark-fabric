---
description: Dark fabric Architect — run one tick of the Architect workflow (design, ADRs, briefs, acceptance specs). Drive it with /loop 30m /factory-architect.
---
1. Run `node factory/bin/factory.mjs doctor --require git,node,superpowers`. If it exits non-zero, report `missing` and stop.
2. Call the Workflow tool with `{"scriptPath": ".claude/workflows/architect.js"}`.
3. If `escalations` is non-empty, send a push notification: "Decision needed: <ADR ids>" — these block work until the operator signs them.
4. Report one line per work item: `<id> (<kind>) → <outcome>`.
