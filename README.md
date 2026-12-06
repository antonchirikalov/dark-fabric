# dark-fabric

A Claude Code plugin that installs a **software dark fabric** into a product repository: requirements go in, and a tagged, verified build comes out. The SDLC runs as looped, deterministic workflows. Humans answer escalated decisions (ADRs), sign the oracle (requirements and mockup annotations), and design the harness.

## Pipeline

```
Intake → Architect → Acceptance author → Ship (implement, score, grade, rework) → Land → tag
```

- State is derived from git (claims, branches, score refs, `Task:` trailers), never stored.
- Control flow lives in Workflow scripts; the model only makes judgements inside a step.
- "Done" is a score record from the deterministic scorer (`factory score`), not an agent's verdict.
- Models, effort, lanes and thresholds are set in `factory/bands.yaml` in the product repo, and agents read it only.

## Repository layout

| Path | Contents |
|---|---|
| `.claude-plugin/marketplace.json` | Plugin marketplace definition (`dark-fabric`) |
| `plugin/` | The `dark-fabric` plugin: agents, commands, skills, hooks, `factory` CLI, repo templates, tests |
| `docs/superpowers/specs/` | Design spec |
| `docs/superpowers/plans/` | Implementation plan for the tracer bullet |
| `docs/course/` | Dark Fabric Practices Course (draft) |

## Requirements

- Claude Code with the `superpowers` plugin (required; `/factory-doctor` checks it)
- Node 22 or later, git, Docker
- ss-gateway MCP connected in the Claude desktop app (Intake reads Confluence through it)

## Install

1. In Claude Code, add this repository as a marketplace and install the plugin:
   ```
   /plugin marketplace add https://github.com/antonchirikalov/dark-fabric.git
   /plugin install dark-fabric@dark-fabric
   ```
2. In the product repository, run `/factory-init` and follow the printed checklist.
3. Protect `main` in the product repository so only you can push to it.

## Run

| Command | Purpose |
|---|---|
| `/factory-intake <page>` | Turn a requirements page into the oracle (by hand, desktop app) |
| `/loop 30m /factory-architect` | Architecture, task briefs, ADR escalations |
| `/loop /factory-ship` | Implement, score and grade tasks in lanes |
| `/loop 10m /factory-land` | Re-check and squash-merge to `main`; tag when a phase completes |
| `/factory-status` | Current state of the factory |
| `/factory-board` | Pipeline board: tasks by column, `--watch` to follow, `--json` to export |
| `/factory-doctor` | Check prerequisites |

CI is two-stage: an untrusted `factory-score` job runs the scoring, and a trusted `factory-sign` job signs the result via the `factory-signing` environment.

## Develop

```bash
cd plugin
npm install
npm test
```

Workflows live in `plugin/templates/repo/.claude/workflows/` and are tested with `plugin/test/helpers/wfharness.mjs`.

## Status

Tracer bullet (v0.1.0). Local mode (local or Stash remote, local scoring, no CI) and the L2, L5 and L6 scorer layers are planned. Stash/Bitbucket support is a future adapter; the protocol is unchanged.

## Maintainers

Anton Chirikalov.
