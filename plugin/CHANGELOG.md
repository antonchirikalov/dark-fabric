# Changelog

## 0.3.0

- **Pipeline board**: `/factory-board` (`factory board`) shows every task in one of 8 columns in pipeline order (Queue, Prep, Dev, Review, In main, On stand, Accepted, Deferred), each tagged with its factory stage. `--watch` re-renders on an interval, `--json` and `--ndjson` export the board model for other views. Read-only: columns are derived from git refs with the same trust rules as Land, and a test proves the board never disagrees with the coarse task state. The Accepted column stays empty: this version records no client approvals. Ported from the board work by Alex Ramasheuski, adapted to this version.

## 0.2.2

- **Stage skills no longer collide with commands**: the intake, architect and land stage skills were named like the `/factory-intake`, `/factory-architect` and `/factory-land` commands. Claude Code resolves `dark-fabric:<name>` to the command, so those three agents loaded the launcher text instead of their stage guide: intake returned `unchanged` without reading Confluence, and the architect and land agents were exposed to the same failure. The skills are now `factory-intake-stage`, `factory-architect-stage` and `factory-land-stage`; the commands keep their names. A structure test now fails when any skill shares its name with a command.

Upgrading a factory repo: re-run `/factory-init` and commit the updated `.claude/workflows/` (operator-signed paths). The workflows map the old skill names, so a `bands.yaml` you already filled keeps working unchanged; new installs get the new names.

## 0.2.1

- **Packaging**: the plugin's CLI moved from `bin/` to `cli/` because hosted (claude.ai) plugin review rejects a top-level `bin/` directory. `factory init` still installs it as `factory/bin/factory.mjs` in your repo, so workflows, CI and protected paths are unchanged. The unused `bin` field is gone from `package.json`.

## 0.2.0

Fixes from the first full factory run (a 33-task web app, built in about 38 hours). Each one removed a stall or a manual step the operator had to take.

- **Scoring**: code scores take a host-wide lock, so score previews and real scores no longer collide on gate ports (`FACTORY_SCORE_LOCK` overrides the path). Visual similarity is measured at the best offset within `landmark_px`, and a mockup annotation may set its own `ssim_min`.
- **Templates**: `pixel_ssim_min` defaults to 0.80 as a sanity floor; landmarks, tokens and end-to-end tests remain the strict checks. `gates.yaml` documents the `FACTORY_*` port convention so a scorer can use its own port block.
- **Skills**: implementers and acceptance authors run gates under their own compose project and always tear their stack down; the architect writes ADR-001's gates with overridable ports; Land rebases without running gates.
- **Workflows**: Ship keeps the implementer's and diagnostician's notes on the outcome record (`factory close --note`); Land's rebase prompt no longer runs the unit gate; every stage prompt names the namespaced `dark-fabric:` skill.

Upgrading a factory repo: the template changes apply to new `factory init` runs. An existing repo gets them only after you re-run `/factory-init`, review the changes under `factory/` and `.claude/workflows/`, and commit them signed (both are operator-signed paths). `bands.yaml` and `gates.yaml` you have already filled are not overwritten; apply the SSIM floor and port convention there by hand if you want them.
