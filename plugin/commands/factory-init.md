---
description: Install the dark fabric into the current repository (idempotent; re-run to upgrade).
---
1. Run `node "${CLAUDE_PLUGIN_ROOT}/cli/factory.mjs" init .` and show the created/updated/skipped lists.
2. Run `npm --prefix factory install --omit=dev --no-audit --no-fund`.
3. Print the operator checklist from the command output verbatim and stop. Do not commit: the init commit touches protected paths and must be signed by the operator.
