---
name: factory-acceptance
description: How the dark fabric writes an acceptance spec for a brief before implementation — Playwright E2E plus visual capture, RED on main. Use when dispatched as factory-acceptance.
---
# Write the acceptance spec

**REQUIRED:** superpowers:test-driven-development — you write the RED test; someone else makes it GREEN.

0. The workflow pre-creates your work branch at origin/main: check out the existing branch `task/<A-id>-…` (pre-created at origin/main); do not create it.
1. Read the brief, its REQs in `oracle/requirements/`, its screens' `oracle/mockups/<screen>.json`, `docs/contracts/openapi.yaml`, and `acceptance/support/` if present.
2. Write `acceptance/<task>.spec.ts`:
   - one `test()` per `## Acceptance` row, named with the REQ id;
   - drive the real UI against the docker-compose stack with seed data (`acceptance/support/seed.*`); read emails from Mailpit's HTTP API — never mock the backend;
   - for each `screens:` entry, bring the page to the mockup state (same viewport, same seed data) and call
     `await captureScreen(page, '<screen>', { <landmark>: '<selector from the mockup json>' })`
     imported from `../factory/lib/visual-capture.mjs`;
   - use `data-testid` selectors from the brief; never CSS-class selectors.
3. Shared helpers go in `acceptance/support/`; nothing outside `acceptance/**` (L0 enforces it).
4. Prove RED: run the e2e gate on your branch (main's code + your spec), under your own compose project (`export COMPOSE_PROJECT_NAME=$(basename "$PWD")`) on the default ports, then run the `down` gate — never leave the stack up. It must fail because the feature is missing — not because of a syntax error. Note the failing line in the commit message.
5. Commit `<A-id>: acceptance for <task>`, push, return the schema.
