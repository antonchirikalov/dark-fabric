---
description: "Dark fabric Intake — snapshot a Confluence requirement page into oracle/ for operator signature. Usage: /factory-intake <pageId> [screen,screen]"
argument-hint: <confluence page id> [comma-separated screens]
---
1. Use ToolSearch to load `mcp__ss-gateway__list_servers`. If ss-gateway is not available, say so once and stop.
2. Run `FACTORY_SS_GATEWAY=1 node factory/bin/factory.mjs doctor --require git,node,ss_gateway`. If it exits non-zero, report `missing` and stop.
3. Call the Workflow tool with `{"scriptPath": ".claude/workflows/intake.js", "args": {"page": "<first argument>", "screens": [<second argument split on commas, omitted if absent>]}}`.
4. Show the returned `branch`, `reqs`, `screens` and the `next` instruction for the operator.
