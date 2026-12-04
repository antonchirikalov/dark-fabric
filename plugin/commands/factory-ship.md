---
description: Dark fabric Ship — run one tick of the Ship workflow (claim lanes, implement, score, grade). Drive it with /loop /factory-ship.
---
1. Run `node factory/bin/factory.mjs doctor --require git,node,superpowers --min-disk 20`. If it exits non-zero, report the `missing` list and stop (do not schedule another tick).
2. Call the Workflow tool with `{"scriptPath": ".claude/workflows/ship.js"}`.
3. Report one line per lane: `<id> → <outcome>`. If any outcome is `question` or `escalate`, send a push notification naming the task ids.
   If the result has `unmet`, also report one line per entry: `<id> skipped: this host lacks <missing>` (another host with those capabilities can claim it).
4. Under `/loop` with no interval, schedule the next wakeup in 1200 seconds when lanes ran, 1800 when nothing was claimable.
