---
description: Dark fabric Land — run one tick of the Land workflow (merge graded+scored branches, tag versions). Drive it with /loop 10m /factory-land on the host holding the Land deploy key.
---
1. Run `node factory/bin/factory.mjs doctor --require git,node`. If it exits non-zero, report `missing` and stop.
2. Call the Workflow tool with `{"scriptPath": ".claude/workflows/land.js"}`.
3. Report merged, rebased, skipped (with reasons) and any tag created.
