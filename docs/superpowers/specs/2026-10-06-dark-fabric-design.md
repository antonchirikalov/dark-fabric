# Dark Fabric — Design Spec

- **Date:** 2026-10-06
- **Status:** Draft — awaiting operator review
- **Operator:** course owner (harness designer)
- **Course page:** Confluence › *Dark Fabric Practices Course* (100000003)
- **Exercise requirement:** Confluence › *Portal App* (100000001) — "Preset A"
- **Held-out requirement:** Confluence › *Business App* (100000002) — "Preset B"

---

## 1. Purpose and success criteria

Build a **software dark fabric**: a packaged Claude Code plugin that installs into a repository and runs the whole SDLC — Intake → Architect → Implement (TDD + verification) → Grade → Merge → Build version — as looped, deterministic workflows. The human is **architect-of-last-resort and harness designer** only: they answer escalated trade-off decisions and approve harness changes. Nobody writes or reviews product code.

The factory must improve itself: an RL-style environment measures every run and proposes harness changes that are accepted only when they measurably help.

### Success criteria

1. **Portal App, built with no human team:** a tagged build with 100 % of `REQ-*` covered by passing acceptance tests, 26/26 mockup screens passing the pixel-perfect check (§8.2), the full E2E suite green, and no open regressions.
2. **Human time is only escalations and harness approvals.** Every escalation is an ADR, and the total count is reported per build.
3. **Measurable improvement:** at least one harness change accepted by the Improve loop (§9) with a pre-registered gain on replay and no loss on held-out.
4. **Portable:** the same plugin installs into a fresh repo with `/factory-init` and runs on a local Mac and in Claude Code cloud sessions.
5. **Teachable:** the course page can be written from this spec plus the run's artifacts.

### Non-goals (v1)

- Publishing releases to real users (the Build stage stops at a tagged, verified artifact).
- Hosting-provider API integration (PRs, labels). The protocol is git-only (§4).
- Training model weights. "RL" here means policy improvement of the *harness*.
- Stash/Bitbucket support (future adapter; protocol is unchanged).

---

## 2. Principles

1. **The human designs the harness; loops do the SDLC.** Any step a human does twice becomes a skill, a workflow step, or a check.
2. **Deterministic control flow, model judgement inside steps.** Stage order, retries, lanes and gates live in Workflow scripts pinned by tests. The model never decides *what runs next*.
3. **State is derived from git, never stored as fields.** No `status:` field anywhere (§4).
4. **The oracle is out of the agents' reach.** Requirements snapshot, mockup annotations, scorer, reward weights and benchmarks change only by an operator-signed commit.
5. **The test writer is not the implementer.** Acceptance tests are written by a separate agent from the requirement, before the task is claimable.
6. **The grader is never the implementer**, and it runs on a model at least as strong as the implementer's.
7. **Evidence, not verdicts.** Every claim of "done" points at a score record produced by CI.
8. **Escalate trade-offs, assume the reversible.** One-way doors block and escalate; two-way doors proceed with a recorded assumption.
9. **Concise by default, complete where it counts.** Every stage returns schema-validated output with no narration; a grade verdict is never shortened.
10. **Effort is set where it takes effect, and measured.** A config value is verified by observed behaviour, not by reading the config.
11. **A stall becomes a check, not more prose.** When a loop stalls, fix it with a workflow branch, a script, or a test, never by appending a paragraph to a prompt.
12. **Reuse, don't reinvent.** Stage skills build on `superpowers` process skills (§10.2).

---

## 3. Roles and escalation

| Role | Who | Owns |
|---|---|---|
| Operator | Human | `bands.yaml`, oracle signature, harness-change approval, answers to `proposed` ADRs |
| Architect | Agent | `ARCHITECTURE.md`, design tokens, API contracts, ADRs, task briefs |
| Acceptance author | Agent (fresh, never implementer) | `acceptance/**` |
| Implementer | Agent | task branch code + unit tests |
| Grader | Agent (fresh, stronger) | grade records |
| Scorer | CI, deterministic | score records |
| Land | Agent (singleton) + CI | `main`, version tags |
| Improver | Agent | harness-change candidates (never merged without operator) |

### 3.1 Architecture decisions (ADRs)

- File: `docs/adr/ADR-NNN-<slug>.md`. Statuses: `proposed` → `accepted` | `assumed` → `superseded-by: ADR-NNN`.
- Body: Context · Options (2–3, with trade-offs) · Recommendation · Decision · Consequences · `affects: [T-…]`.
- **Widest-scope rule:** a choice local to one task lives in that task's `## Decisions` section. The moment a second task needs it, or it is a one-way door, it is promoted to an ADR.
- Tasks link back: `decisions: [ADR-007]`. While an ADR is `proposed`, tasks citing it are not claimable.

### 3.2 What escalates (rules in `bands.yaml`, not agent judgement)

- **One-way doors:** tech stack, database, auth model, tenancy model, public API contract.
- **Oracle conflicts:** mockup vs requirement text, pixel-perfect vs accessibility.
- **Scope gaps:** the requirement is silent on something that changes scope.
- **Exhausted retries:** attempt cap reached (§7).
- **Harness changes:** any candidate from the Improve loop.

A **two-way door** is not escalated: the architect records an ADR with `status: assumed` and proceeds. The operator may batch-review assumptions and overturn any of them, which creates a rework task.

### 3.3 Channel

The ADR on `main` plus a `question/ADR-NNN` ref, and a push notification. Optionally, Telegram relays the decision card. The operator answers by signing a commit that sets `status: accepted` with the chosen option. The repo is the only source of truth.

---

## 4. State and protocol (git-only)

**Remote:** a private GitHub repo used as a plain git remote. Scripts use only `git` (no `gh` CLI, no API), so cloud sessions work. CI is GitHub Actions.

### 4.1 State is derived from refs and files

| Fact | Lives in | Written by |
|---|---|---|
| Task architected | `tasks/<phase>/T-NN-<slug>.md` on `main` | Architect via Land |
| Task claimable | the brief is on `main`, its acceptance tests are on `main`, every `decisions:` entry is `accepted`/`assumed`, its deps are merged | derived |
| Claimed | `refs/heads/claim/T-NN`: a self-dating empty commit (`commit-tree origin/main^{tree} -p origin/main -m "claim T-NN by <instance>"`) | Ship |
| In progress | `refs/heads/task/T-NN-<slug>` | Implementer |
| Scored | `refs/scores/T-NN/<sha>`: commit holding `score-record.json` | **CI only** |
| Graded | `refs/grades/T-NN/<sha>`: commit holding `grade-record.json` | Grader only |
| Merged | squash commit on `main` with trailer `Task: T-NN` | Land only |
| Version | annotated tag `vX.Y.Z` with an artifact checksum | Land/Build |
| Question open | `refs/heads/question/ADR-NNN` + ADR `status: proposed` | Architect |

`factory state` is a read-only helper that computes every task's state from these refs and prints JSON. **No agent writes a status field.**

Staleness: a claim is stale when the newest origin commit on `claim/T-NN` or `task/T-NN-*` is older than `claims.stale_after_hours`. Always `git fetch --prune` first.

### 4.2 Enforcement

| Rule | Mechanism |
|---|---|
| Only Land moves `main`, by fast-forward | GitHub branch rule: push to `main` is restricted to the Land deploy key; no force-push |
| `main` advances only to a commit with SHIP + passing score for that exact sha | Land workflow precondition, plus a CI job on `main` that fails loudly and opens a regression task if violated |
| `refs/scores/*` are written by CI alone | Two stages. **Untrusted scoring** (`factory-score.yml`) runs on task-branch pushes. It has no secrets, uses a read-only token, does not persist credentials, and runs the factory scorer restored from main. **Trusted signing** (`factory-sign.yml`, `workflow_run`, always defined on the default branch) holds the CI key in the `factory-signing` environment, which is limited to `main`. It runs only main-sourced code, re-derives L0 and L4 itself, and signs the record. Readers accept only scores signed by principal `ci` |
| Protected paths: `oracle/**`, `factory/bands.yaml`, `factory/scorer/**`, `factory/reward/**`, `bench/**`, `.claude/hooks/**`, `.github/workflows/**` | CI check fails any `main` commit touching them without the operator's SSH signature; client `PreToolUse` hook denies Edit/Write on them in every factory session |
| `acceptance/**` not editable by implementer | CI check: a `task/*` diff touching `acceptance/**` fails L0 |
| Grade/score refs are write-once | CI check on ref update; Land refuses a rewritten ref |

**Residual risk (accepted for v1):** agents run as the operator's OS user. Hook files are read-only, and the scorer pins their checksums.

---

## 5. Pipeline: groups, workflows, skills

### 5.1 Layering

```
/loop <interval> /factory-<group>       (thin group skill: read nothing, call the workflow)
  └─ Workflow .claude/workflows/<group>.js   (deterministic: order, branches, retries, lanes)
       └─ agent(prompt, {agentType, model, effort, schema, isolation})
            └─ stage agent  .claude/agents/factory-<stage>.md   (tools allowlist, "narration off; return schema only")
                 └─ stage skill .claude/skills/factory-<stage>/  (how to do the work; builds on superpowers)
```

Workflow scripts have no filesystem access. Step 0 of every tick is a `haiku`/`low` agent that runs `factory state` and `git show origin/main:factory/bands.yaml` and returns JSON. Every decision is then made in the script.

### 5.2 Stages

| # | Stage | In → Out | Agent / skill |
|---|---|---|---|
| 1 | **Intake** | Confluence (ss-gateway) → `oracle/requirements/REQ-*.md`, `oracle/mockups/*.png` + `<screen>.json` annotations, `oracle/trace.yaml` (REQ ↔ screen) | `factory-intake`; operator signs the commit |
| 2 | **Architect** | oracle → `docs/ARCHITECTURE.md`, `docs/design-tokens.json`, `docs/contracts/openapi.yaml`, ADRs, `tasks/**/T-NN.md` | `factory-architect` |
| 2b | **Acceptance** | brief + oracle → `acceptance/T-NN.spec.ts` (E2E + visual assertions), merged before the task is claimable | `factory-acceptance` |
| 3 | **Implement** | brief → task branch, TDD red→green, evidence | `factory-implement` (worktree) |
| 3a | **Await score** | waits for `refs/scores/T-NN/<sha>` | no LLM (low-effort poll step) |
| 4 | **Grade** | diff + score record + screenshots → grade record | `factory-grade` (fresh) |
| 4a | **Diagnose** | two failed grades → cause class A–I (§7) | `factory-diagnose` |
| 5 | **Land** | SHIP + score → rebase, CI re-scores the rebased sha, fast-forward `main` | `factory-land` |
| 6 | **Build** | milestone or nightly → full suite on whole app, images, tag, release notes from `Task:` trailers | `factory-build` |

### 5.3 Task brief format

`tasks/P<phase>-<area>/T-NN-<slug>.md`:

```yaml
---
id: T-07
title: Login page with error states
reqs: [REQ-001, REQ-002, REQ-003]
screens: [login, login-error]
depends_on: [T-02, T-03]
files: ["apps/web/src/features/auth/**", "apps/api/src/auth/**"]
decisions: [ADR-003, ADR-005]
requires: [docker, browser]        # capability routing (§5.5)
risk: normal                       # normal | high → second grader
architected_against: <main sha>
---
```
Body sections follow the three-layer prompt from the Agentic Coding course: `// BUSINESS CONTEXT` · `// TECHNICAL CONSTRAINTS` · `// SCOPE` (including every DTO field the client sends), plus `## Acceptance` (REQ → acceptance test id → instrument), `## Done when`, `## Decisions`, `## Blast radius`, and numbered RED-first steps.

A **refresh** step runs before implementation: if `main` moved under the brief's `files:` or a cited ADR changed since `architected_against`, the architect refreshes the brief first.

### 5.4 Groups (each its own `/loop`)

| Group | Loop | Workflow | Host |
|---|---|---|---|
| Intake | `/loop 1h /factory-intake` | diff Confluence vs `oracle/` → draft change for operator signature | Mac (ss-gateway is desktop-only) |
| Architect | `/loop 30m /factory-architect` | design, ADRs, briefs, acceptance tests | any |
| Ship | `/loop /factory-ship` (self-paced) | claim lanes → `pipeline(lanes, implement, await_score, grade, rework→diagnose)` | any, capability-routed |
| Land | `/loop 10m /factory-land` | merge queue (oldest first, `land.batch`); `workflow('build')` on milestone | singleton |
| Improve | `/loop 24h /factory-improve` | §9 | any |

Ship runs **one instance with N lanes**, never several Ship loops. Lanes are admitted only when `files:` overlap ≤ `claims.overlap_files_max` and deps are merged.

### 5.5 Capability routing

`/factory-doctor` runs first in every group and returns a host profile: `{git, node, docker, browser, display, ss_gateway, disk_free_gb}`. A missing hard requirement stops the group with an actionable message before any loop tick is spent. Ship admits only briefs whose `requires:` is a subset of the profile.

### 5.6 Concise mode and effort

- Every stage agent definition says: *"Narration off. Return only the schema. Never shorten findings."*
- `model` and `effort` are passed per `agent()` call from `bands.yaml`. Both are real Workflow parameters.
- **Drift check:** each workflow returns per-agent model/effort/usage in its result. Land records it on the score ref, and the Improve loop flags any stage whose observed model or effort differs from its configured value (a `config-drift` finding).
- Effort escalates on retries, not by default: implement attempt 1 `sonnet/medium` → rework `sonnet/high` → final `opus/high`. Grade and diagnose are always `opus/high`.

---

## 6. `bands.yaml` (operator-owned; agents read from `origin/main` only)

```yaml
version: 1
defaults: {style: concise, narration: "off", result: schema}

pipeline:                       # order + presence = config
  - {stage: intake,     gate: human-sign}
  - {stage: architect,  gate: auto}
  - {stage: acceptance, gate: auto}
  - {stage: implement,  gate: auto, tdd: required}
  - {stage: grade,      gate: auto}
  - {stage: land,       gate: auto}
  - {stage: build,      gate: auto, trigger: "phase-complete | nightly"}

stages:
  intake:     {agent: factory-intake,     skill: factory-intake,     model: sonnet, effort: medium}
  architect:  {agent: factory-architect,  skill: factory-architect,  model: opus,   effort: high}
  acceptance: {agent: factory-acceptance, skill: factory-acceptance, model: opus,   effort: high}
  implement:
    agent: factory-implement
    skill: factory-implement
    attempts:
      - {model: sonnet, effort: medium}
      - {model: sonnet, effort: high}
      - {model: opus,   effort: high}
    token_cap: 800000
  grade:      {agent: factory-grade,    skill: factory-grade,    model: opus,   effort: high, graders: 1,
               second_grader_when: {risk: high, paths: ["apps/api/src/auth/**", "apps/api/src/tenancy/**"]}}
  diagnose:   {agent: factory-diagnose, skill: factory-diagnose, model: opus,   effort: high}
  land:       {agent: factory-land,     skill: factory-land,     model: sonnet, effort: low}
  build:      {agent: factory-build,    skill: factory-build,    model: sonnet, effort: low}

lanes: 4
claims: {stale_after_hours: 4, overlap_files_max: 2}
land:   {batch: 5}
rework: {max: 2, determinate_extra: 1, attempts_cap: 4}

escalate:
  one_way_doors: [stack, database, auth, tenancy, public_api]
  always: [oracle_conflict, scope_gap, attempts_exhausted, harness_change]

thresholds:
  pixel_ssim_min: 0.97
  landmark_px: 4
  token_conformance: 1.0
  e2e_pass: 1.0
  coverage_min: 0.8
  a11y_critical_max: 0

reward:                         # §9.3
  lambda_cost_per_mtok: 0.05
  lambda_escalation: 0.3
  lambda_hours: 0.01
improve:
  min_delta: 0.05
  replay_seeds: 3
  sample_floor: 30
  heldout_tolerance: 0.0

disk: {min_free_gb: 20}
```

The starting values are the operator's and are expected to be tuned. Only the **stage settings** (`stages.*`, `lanes`, `rework`) may be targeted by Improve candidates. Thresholds, reward weights, escalation rules and `improve.*` are never candidate targets.

---

## 7. Grading, rework, diagnosis

**Grade.** A fresh `factory-grade` agent receives: the brief, the diff, the score record, the visual diff images, and the ADRs. Its job has two parts:
- an **audit**: every `## Acceptance` and `## Done when` row is green, with evidence;
- an **adversarial check**: can each new test fail? Does each call hit the real API? Does the code honour the contracts and tokens?

Only `blocker` and `critical` findings block. Lower severities are filed as follow-up tasks. A fix that asserts a fact must cite evidence or say `Unverified premise:`.

Verdict: `SHIP` | `SHIP_WITH_FIXES` | `DO_NOT_SHIP`, written to `refs/grades/T-NN/<sha>` as `grade-record.json` (verdict, graded sha, findings with severity and file:line, determinate-fix flag).

**Rework and diagnosis:**

```
implement → grade ✗ → rework #1 (fresh implementer + findings, effort ↑) → grade ✗
  → DIAGNOSE (fresh, reads both grades + diff + score) → exactly one cause, with evidence:
     A instrument wrong/missing      → architect repairs brief, attempt counter resets once
     B stale/false premise in brief  → refresh brief
     C task too big                  → architect splits
     D implementation wrong, fix list determinate → 1 extra attempt (opus/high)
     E needs a decision              → ADR proposed → escalate
     F grader/implementer dispute    → second grader as tie-break
     G other                         → architect
     H HARNESS defect (skill gap, flaky env/tool) → park task, harness incident → Improve queue
     I GRADER defect (contradictory verdicts)     → second grader + Improve queue
Hard cap: attempts_cap (4) across all paths → escalate as ADR.
```

Failed branches are kept (`refs/archive/T-NN/<n>`) for forensics and replay.

---

## 8. Verification harness

### 8.1 Scorer layers (CI, deterministic, writes `refs/scores/*`)

| Layer | Checks | Truth | Author |
|---|---|---|---|
| L0 Static | build, typecheck, lint, protected-path rule, `acceptance/**` untouched, gitignore conformance | `bands.yaml` | operator |
| L1 Unit/integration | tests pass; mutation sample on changed files (each test can fail) | task tests | implementer |
| L2 Contract | responses match `openapi.yaml` (codes, DTO fields, pagination) | architect contract | architect |
| L3 Acceptance E2E | Playwright `acceptance/T-NN.spec.ts` against docker-compose + seed + Mailpit | requirements | acceptance author |
| L4 Visual | §8.2 | `oracle/mockups` | operator-signed |
| L5 Coverage | every REQ → ≥1 passing acceptance test | `oracle/trace.yaml` | derived |
| L6 Non-functional | axe (0 critical), dependency audit, semgrep, perf budget | `bands.yaml` | operator |

Every gate prints **what it read** (paths, sha, test count). A gate that ran zero tests fails.

### 8.2 Pixel-perfect: all three required

1. **Perceptual:** for each mockup screen, render at the mockup viewport with mockup-matched seed data, mask dynamic regions, and require SSIM ≥ `pixel_ssim_min`.
2. **Token conformance:** computed styles (color, font family/size/weight, spacing, radius) of tagged elements equal `design-tokens.json` exactly.
3. **Landmark geometry:** named landmarks' bounding boxes are within ±`landmark_px` of `oracle/mockups/<screen>.json`.

The annotation (viewport, landmarks, text, tokens) is extracted once at Intake and **signed by the operator**. A vision-model review is grader input only and never part of the score.

### 8.3 Regression detection

Every `main` push re-runs all acceptance and visual checks. When a previously-green check turns red, the regression is attributed to the merge that turned it red. A regression task is opened and the reward's regression term fires (§9.3).

### 8.4 Evidence

`score-record.json` holds per-layer results, the sha, test counts and timings. Screenshots, diff images and Playwright traces are CI artifacts linked from it.

---

## 9. RL environment and the Improve loop

### 9.1 Episodes

| Type | What | Use |
|---|---|---|
| Live | each task attempt during the real build | free data; confounded |
| Replay | frozen task (parent sha + brief + hidden acceptance) re-run under a candidate policy in `refs/replay/<policy>/*` | attribution; candidate evaluation |
| Held-out | Business App tasks, architected once and frozen in a separate path the improver cannot read | accept/reject guard only |
| Full build | the whole app from an empty repo | once per accepted harness version |

`bench/portal/` grows automatically: every merged Portal App task is frozen as a replay item. `bench/heldout/` is built once from the Business App and signed.

### 9.2 Policy (arm)

The hash of: `.claude/workflows/**`, `.claude/skills/factory-*/**`, `.claude/agents/factory-*.md`, and `bands.yaml#stages,lanes,rework`, plus the plugin version.

### 9.3 Reward (per task episode, computed by CI from unforgeable data)

```
Q = acceptance_pass_ratio × visual_pass_ratio            (0 if any hard gate fails)
    + 0.2·first_grade_SHIP − 0.1·rework_rounds − 0.5·bounce − 2·post_merge_regression
R = Q − λc·Mtokens − λh·escalations − λt·hours_claim_to_merge
```
A task with no `screens:` has `visual_pass_ratio = 1`; a backend-only task with no acceptance test is not claimable (every task must trace to a REQ or to an ADR-backed technical acceptance test).

| Term | Source | Trust |
|---|---|---|
| acceptance, visual, regression | CI score refs | unforgeable |
| SHIP, rework, bounce | write-once grade refs + archive refs | high |
| escalations | `proposed` ADRs on `main` | unforgeable |
| hours | git timestamps | high |
| Mtokens | workflow runtime usage, recorded by Land | medium; cross-check against provider usage later |

### 9.4 Improve loop (daily)

1. **Harvest** episodes from refs. Rank failure clusters by cause (A–I) × cost. Include `config-drift` findings.
2. **Propose** K candidate harness diffs aimed at the top cluster (judge panel). Candidates may touch only the policy surface (§9.2). They never touch the scorer, oracle, reward, thresholds, `bench/**`, or held-out data.
3. **Replay** candidate and incumbent on the same benchmark tasks × `replay_seeds`.
4. **Accept** only if all hold:
   - Δreward ≥ `min_delta` with non-overlapping intervals, and n ≥ `sample_floor`;
   - the held-out score does not drop below `heldout_tolerance`;
   - no guardrail worsens: regressions, escalations, cost per merged task.
5. **Escalate** as an ADR (`harness_change`) with the diff and the replay table. The operator signs, the change merges, and a new arm begins. A failed pre-registered checkpoint means **revert**, never move the threshold.

### 9.5 Anti-gaming summary

- Reward data is written by CI and write-once.
- The oracle, scorer and benchmarks are protected paths.
- Acceptance tests have a separate author.
- The grader is fresh and stronger.
- The held-out set is hidden from the improver.
- Guardrail metrics are checked on every accept.
- The improver cannot merge.

---

## 10. Packaging: the `dark-fabric` plugin

### 10.1 Contents

```
dark-fabric/                         (Claude Code plugin)
  .claude-plugin/plugin.json          name, version, dependency on superpowers
  skills/
    factory-init/      factory-doctor/
    factory-intake/    factory-architect/   factory-acceptance/
    factory-implement/ factory-grade/       factory-diagnose/
    factory-land/      factory-build/       factory-improve/
    dark-fabric/                     ← the corporate skill: principles + operator playbook
  agents/factory-*.md                 stage agent definitions
  commands/factory-{ship,land,architect,intake,improve,status}.md   group entry points for /loop
  hooks/                              PreToolUse protected-path guard, SessionStart doctor
  templates/                          everything /factory-init writes into a repo (below)
```

### 10.2 Dependency on superpowers

Stage skills **reference** superpowers process skills and never copy them:

| Stage | superpowers skill(s) |
|---|---|
| Architect | `brainstorming` (options + trade-offs → ADR), `writing-plans` (task briefs) |
| Implement | `test-driven-development`, `verification-before-completion`, `using-git-worktrees` |
| Diagnose / rework | `systematic-debugging`, `receiving-code-review` |
| Grade | `requesting-code-review` (rubric shape) |
| Ship lanes | `subagent-driven-development`, `dispatching-parallel-agents` |
| Improve | `writing-skills` (when a candidate edits a skill) |

The dependency is declared in `plugin.json` if the plugin manifest supports dependencies. Either way, `/factory-doctor` verifies that superpowers is installed at a pinned minimum version and fails fast if it isn't.

### 10.3 Installing into a repo: `/factory-init`

`/factory-init` is idempotent and re-runnable on upgrade. It writes:

```
<repo>/
  CLAUDE.md                     (appends a factory section + pointer to docs/ARCHITECTURE.md)
  factory/bands.yaml            (template; operator edits and signs)
  factory/scorer/               (L0–L6 runner, pinned)
  factory/reward/               (reward computation)
  .claude/workflows/{intake,architect,ship,land,build,improve}.js
  .claude/settings.json         (hooks, permissions allowlist; no secrets)
  .github/workflows/factory-score.yml, factory-main.yml, factory-protect.yml
  oracle/  acceptance/  tasks/  docs/adr/  bench/
```

It then prints the operator checklist:
- create a branch rule on `main`;
- add the Land deploy key and the CI scores token;
- register the operator signing key;
- run `/factory-intake`.

### 10.4 Two layers: plugin core vs repo overlay

- **Core** (in the plugin, versioned): workflows, skills, agents, scorer. Improved across repos.
- **Overlay** (in the repo): `bands.yaml`, repo-local skill extensions (`.claude/skills/factory-*.local.md`), the stack-specific skill files created by the architect (e.g. the chosen frontend framework's conventions).

The Improve loop works **at repo level**: its candidates edit the overlay, or propose a core patch kept in `factory/core-patches/`. A core patch that proves itself on two or more repos is promoted upstream into the plugin by the operator. The policy hash (§9.2) covers both layers.

---

## 11. Lessons adopted from a prior production factory

These are generalized from an internal autonomous-SDLC deployment, reviewed 2026-10-06.

| Lesson | Adopted as |
|---|---|
| Models skip prose steps; the queue was under-used while work was available | stage order in Workflow code, pinned by tests (§5) |
| Task state copied in several places caused constant stalls and churn | state derived from refs only (§4) |
| Several orchestrator loops competed for work and re-read huge context every wake | one Ship instance with lanes (§5.4) |
| Most bounces came from stale or false premises in briefs | refresh step before implement (§5.3) |
| Grading on trivia multiplied rework rounds | block on blocker/critical only (§7) |
| An `effort` setting that never reached the API looked configured | effort per `agent()` call + drift check (§5.6) |
| Self-reported episode logs; negative reward terms never fired | reward from CI refs; regression detector (§8.3, §9.3) |
| No replay or held-out set; harness changes bundled together | replay benchmark + held-out + single-change arms (§9) |
| Scripts depended on a host-specific CLI and failed in the cloud | git-only protocol, `/factory-doctor`, capability routing (§4, §5.5) |
| Long prompts full of incident history taxed every stage | stage skills stay short; evidence lives in ADRs |
| Disk exhaustion and leftover worktrees | `disk.min_free_gb`, worktree reap on every Land tick |

---

## 12. Delivery: sub-projects and order

1. **Tracer bullet:** Login screen (REQ login + login error) end-to-end through all stages, with minimal L0/L3/L4 scoring and a minimal reward. Outputs: real cost per task and a list of failure modes.
2. **Verification harness:** full L0–L6, the pixel-perfect trio, regression detector, and mockup annotation of all 26 screens.
3. **Factory core:** all five groups, rework/diagnose, escalation, capability routing, `/factory-init`, plugin packaging.
4. **Portal App build:** run the factory to the success criteria (§1). The operator only answers escalations.
5. **RL environment:** benchmark freezing, held-out Business App, replay runner, Improve loop. Prove one accepted improvement.
6. **Corporate skill + course:** the `dark-fabric` skill and the Confluence course page, structured like the *Agentic Coding Practices Course* (stepped checklist, metrics, demo), written from this spec and the run's artifacts.

Each sub-project gets its own plan via `superpowers:writing-plans`.

---

## 13. Risks and open questions

| # | Item | Mitigation / next step |
|---|---|---|
| R1 | The 2022 mockups may not be reproducible pixel-exactly (fonts, anti-aliasing) | perceptual + token + landmark trio; thresholds tuned on the tracer bullet |
| R2 | Token cost of full builds | replay-first RL; full builds only per accepted harness version |
| R3 | Agents share the operator's OS user | protected-path hooks + CI signature checks; accepted for v1 |
| R4 | Cost term is medium-trust | cross-check with provider usage reporting in sub-project 5 |
| R5 | L1 and L3 results come from a sandbox that necessarily runs branch code (the product's tests), so a malicious branch could fake them inside its own sandbox | The scorer, gates and acceptance specs always come from main. L0 and L4 are re-derived by the trusted signer. Records carry `trust: "sandbox"` on L1/L3. The grader reviews the diff. Grade records are not signed yet (planned with per-role keys) |
| O1 | Does the plugin manifest support declaring a dependency on another plugin? | verify in sub-project 3; the doctor check is the fallback |
| O2 | Can a plugin ship `.claude/workflows/*.js`, or must `/factory-init` copy them? | design assumes copy; verify |
| O3 | Can `/loop` + Workflow run unattended in cloud sessions for long periods? | verify in the tracer bullet |
| O4 | GitHub ref-level permissions for `refs/scores/*` (CI-only) | verify; fallback is a CI check that rejects score refs not created by the CI identity |
| O5 | Portal App tech stack | the factory's own first ADR (one-way door → operator) |
