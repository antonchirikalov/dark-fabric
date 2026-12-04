---
description: Dark fabric doctor — show this host's capability profile and what the factory needs.
---
Run `node factory/bin/factory.mjs doctor --require git,node,superpowers` (or, outside an initialised repo, `node "${CLAUDE_PLUGIN_ROOT}/cli/factory.mjs" doctor --require git,node,superpowers`) and show `caps`, `disk_free_gb` and `missing`. For each missing capability, give the one-line fix (install Docker, `npx playwright install chromium`, install the superpowers plugin, connect the Claude desktop app for ss-gateway).
