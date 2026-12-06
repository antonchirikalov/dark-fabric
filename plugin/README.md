# dark-fabric

Installs a self-improving software dark fabric into a repository. Design: `docs/superpowers/specs/2026-10-06-dark-fabric-design.md`.

## Install
1. `/plugin marketplace add <this repository>` then `/plugin install dark-fabric@dark-fabric`.
2. Install `superpowers` (required; `/factory-doctor` checks it).
3. In the product repository: `/factory-init`, then follow the printed checklist.

CI is two-stage: an untrusted `factory-score` job runs the scoring, and a trusted `factory-sign` job signs the result via the `factory-signing` environment.

## Run
`/factory-intake <page>` (desktop) · `/loop 30m /factory-architect` · `/loop /factory-ship` · `/loop 10m /factory-land` · `/factory-status` · `/factory-board`.

## Develop
`cd plugin && npm install && npm test`. Workflows live in `templates/repo/.claude/workflows/` and are tested with `test/helpers/wfharness.mjs`.
