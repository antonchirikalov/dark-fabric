---
name: factory-land-stage
description: How the dark fabric rebases a graded task branch onto main and resolves conflicts. Use when dispatched as factory-land.
---
# Rebase for land

**REQUIRED:** superpowers:receiving-code-review — treat the other side of a conflict as reviewed, merged intent you must preserve.

1. `git fetch origin --prune`; check out the task branch; `git rebase origin/main`.
2. On conflict: keep both intents. If keeping both is impossible without a design choice, `git rebase --abort` and return `conflict-unresolved` — the architect will refresh the brief.
3. Never edit `acceptance/**`, `oracle/**`, `factory/**`, `docs/adr/**` while resolving.
4. Do not run gates or start containers: the scorer re-scores the pushed tip, and a tip that fails goes back to Ship for rework. `conflict-unresolved` means a merge conflict you could not resolve, nothing else.
5. `git push --force-with-lease origin <branch>`; return `{result: "pushed", sha}`. The scorer re-scores; a conflict-free rebase keeps its grade (same patch id), a changed patch is re-graded by Ship.
