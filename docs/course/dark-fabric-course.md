# Dark Fabric Practices Course

This course trains engineers to run a **software dark fabric**: a set of Claude Code loops that carry a product from requirements to a tagged, verified build with no human team writing or reviewing code. You will install the factory, design its harness, answer its escalations, measure it, and improve it with a reinforcement-learning mindset. At the end you will scale it to a team.

**You are the harness designer, not the implementer and not the reviewer.** In the Agentic Coding Practices Course you designed, specified and validated while the AI coded. Here you step back once more:

- The factory architects, writes acceptance tests, implements, grades, merges and builds by itself.
- Your work happens only at three touchpoints:
  1. **Decisions:** you answer escalated trade-offs (ADRs).
  2. **The oracle:** you sign the requirements and mockup annotations, the source of truth.
  3. **The harness:** you change skills, workflows and `bands.yaml`, and you measure whether each change helped.

The two failure modes are fixing product code by hand, and changing the harness by feel instead of by measurement. Both feel productive. Neither scales.

*"Train the tools and AI to have an acceptable and repeatable result, not by doing it yourself, so that you will benefit from automation and scale."*

> **Status of this draft.** Values that depend on a real run (durations, token costs, pass rates) are exercises: you record your own. Steps marked **(1b)** depend on the factory's "local mode" release (local or Stash remote, local scoring, no CI). Steps marked **(planned)** describe parts that are not built yet.

---

## Principles

1. **The human designs the harness and answers escalations; loops do the SDLC.** Anything a human does twice becomes a skill, a workflow step, or a check.
2. **Deterministic control flow, model judgement inside steps.** Stage order, retries and lanes live in Workflow scripts. The model never decides what runs next.
3. **State is derived from git, never stored.** Claims, branches, score refs, grade refs and `Task:` trailers are the state. A task brief never carries a `status:` field.
4. **The oracle is out of the agents' reach.** Requirements, mockup annotations, the scorer and `bands.yaml` change only through commits you sign.
5. **The test writer is never the implementer, and the grader is never the implementer.**
6. **Evidence, not verdicts.** "Done" is a score record from the deterministic scorer, not an agent saying "done".
7. **Escalate the irreversible; assume the reversible.** One-way doors (stack, database, auth, tenancy, public API) become ADRs that wait for you. Everything else is decided, recorded as `assumed`, and stays open for you to overturn.
8. **Concise by default, complete where it counts.** Stages run with narration off and return structured results. A grade is never shortened.
9. **Effort is set per stage, and verified.** A setting that is not observed in behaviour does not count.
10. **A stall becomes a check, not more prose.** When a loop gets stuck, the fix is a workflow branch, a script or a test, never another paragraph in a prompt.
11. **Reuse, don't reinvent.** Stage skills build on `superpowers` (TDD, debugging, review, plans).

---

## Precondition

- [ ] Access to corporate Claude Code (ticket in ICT Jira).
- [ ] The **Agentic Coding Practices Course** completed, or at least its **Step 1.5** (your manual estimate of the Portal App). This is your baseline, and you will compare the factory against it.
- [ ] Plugins installed in Claude Code:
  - [ ] `superpowers` (required; the factory checks for it).
  - [ ] `dark-fabric`: run `/plugin marketplace add <dark-fabric repository>`, then `/plugin install dark-fabric@dark-fabric`.
- [ ] The ss-gateway MCP is connected in the Claude desktop app (Intake reads Confluence through it).
- [ ] Docker, Node 22 or later, and git are installed.
- [ ] Requirement presets:
  - **Preset A, the build target:** Portal App (your own requirements page).
  - **Preset B, the held-out set:** Business App (your own requirements page). Do not build it during the course. It exists to check that your harness improvements generalise.
- [ ] Clone this page and move the copy under your results root page, as in the Agentic Coding course.

Additional training:
1. [The AI-Native SDLC playbook](https://claude.com/blog/the-ai-native-sdlc-playbook) and the [Anthropic Academy course](https://academy.claude.com/courses/ai-native-sdlc-playbook).
2. [Introduction to agent skills](https://anthropic.skilljar.com/introduction-to-agent-skills).
3. [Claude Code in Action](https://anthropic.skilljar.com/claude-code-in-action).

---

## How the factory works (read once)

```
Confluence ──Intake──▶ oracle/ (you sign)
                         │
                    Architect loop ──▶ ARCHITECTURE.md, tokens, contracts, ADRs ──▶ escalations to you
                         │              task briefs  tasks/P<nn>-<area>/T-<n>-<slug>.md
                         ▼
                 Acceptance author ──▶ acceptance/T-<n>.spec.ts  (written before anyone implements)
                         │
                     Ship loop (N lanes) ──▶ implement (TDD) ──▶ score (deterministic) ──▶ grade (fresh, stronger model)
                         │                       ▲                                              │
                         │                       └──── rework (effort ↑) ◀── diagnose A–I ◀─────┘
                         ▼
                     Land loop ──▶ re-check, squash-merge to main ──▶ version tag when a phase completes
```

- **Groups and loops.** Each group is a `/loop` running a deterministic Workflow:
  - `/factory-intake` (by hand)
  - `/loop 30m /factory-architect`
  - `/loop /factory-ship`
  - `/loop 10m /factory-land`
- **Stage work.** Each workflow step dispatches a stage agent (`dark-fabric:factory-<stage>`) that loads its stage skill.
- **Where configuration lives.** `factory/bands.yaml` holds models, effort, lanes, rework limits, thresholds and reward weights. It belongs to you and the agents only read it.
- **The scorer** (`factory score`) is deterministic and has these layers:

  | Layer | Checks |
  |---|---|
  | L0 | Static rules: protected paths, who may touch what |
  | L1 | Unit tests |
  | L3 | Acceptance E2E |
  | L4 | Pixel-perfect: perceptual match, exact design tokens, landmark geometry |
  | L2, L5, L6 | Contract, requirement coverage, non-functional **(planned)** |

- **Failure handling.** After two failed grades, a fresh diagnostician picks exactly one cause:

  | Cause | Meaning | Routed to |
  |---|---|---|
  | A | instrument wrong | architect |
  | B | stale premise | architect refresh |
  | C | task too big | architect split |
  | D | determinate fix | one more attempt on a stronger model |
  | E | needs a decision | you |
  | F | dispute | tie-break grader |
  | G | other | architect |
  | H | harness defect | Improve queue |
  | I | grader defect | Improve queue |

---

## Model and effort strategy

The factory reads these from `factory/bands.yaml`. Change them only in a signed commit, and only with a measurement (Step 6).

| Stage | Model | Effort | Why |
|---|---|---|---|
| Intake | Sonnet | medium | Structured extraction |
| Architect | Opus | high | Cross-cutting decisions, contradictions across documents |
| Acceptance author | Opus | high | The test is the contract, so a weak test ships a defect |
| Implement, attempt 1 | Sonnet | medium | Brief plus spec make most tasks transcription and TDD |
| Implement, rework | Sonnet | high | More effort only after cheaper effort failed |
| Implement, final attempt | Opus | high | A fix list the diagnosis judged determinate |
| Grade and diagnose | Opus | high | The only review the code gets, so never economised |
| Land | Sonnet | low | Rebases and conflict resolution with strict rules |

The orchestration itself costs no model reasoning: workflows are code. Token management still matters. Every stage is concise, and you track **cost per merged task**.

---

## Exercise: Dark Fabric

### Step 0. Kickoff Session with Mentor <span>OPTIONAL</span>
- [ ] Walk through the "How the factory works" diagram with your mentor.
- [ ] Agree on your baseline: your Step 1.5 estimate in hours, and the Portal App feature list.

### Step 1. Install the Factory into a Product Repository <span>SETUP</span>
- [ ] **(1b)** Create an empty product repository `portal-app` with a remote, either:
  - a local bare repo: `git init --bare ~/factory-remotes/portal-app.git`, or
  - a repository on a Git server (for example, Bitbucket/Stash).

  Clone it.
- [ ] In a Claude Code session inside the clone, run `/factory-init`. Read the created / updated / skipped lists, then run `npm --prefix factory ci --omit=dev --ignore-scripts`.
- [ ] Follow the printed **operator checklist**:
  - [ ] Generate your SSH signing key and put its public key in `factory/allowed_signers` with the principal `operator`.
  - [ ] Configure git: `git config gpg.format ssh`, `git config user.signingkey <key>`.
  - [ ] Protect `main` on Stash so only you can push; skip this for a local bare repo.
- [ ] Read `factory/bands.yaml` end to end. For each block, write one line in your results page saying what it controls and what would break if it were wrong:
  - `pipeline`
  - `stages`
  - `lanes`
  - `claims`
  - `rework`
  - `escalate`
  - `thresholds`
  - `reward`
- [ ] Run `/factory-doctor` and fix every missing capability.
- [ ] Commit the installation as a signed commit and push it: `git commit -S -m "factory: init"`. The hook blocks protected edits made through Claude Code. To edit protected files yourself through Claude, launch Claude Code with `FACTORY_OPERATOR=1`.

> **Why this order?** The installation touches protected paths (`factory/**`, `.claude/workflows/**`). Only your signature makes them trusted. From now on, any change to them is a harness change, and harness changes are always yours.

### Step 2. Build and Sign the Oracle <span>ORACLE</span>
- [ ] Run `/factory-intake 100000001 login,login-error` (the tracer slice: Login and Login Error only).
- [ ] Review the `intake/100000001` branch:
  - [ ] `oracle/requirements/REQ-*.md`: one file per requirement row, with the row text verbatim.
  - [ ] `oracle/mockups/<screen>.png` and `<screen>.json`: viewport, landmarks with selectors, boxes, tokens and masks. Run `factory mockup check <screen>`, then **(1b)** `factory mockup preview <screen>` and inspect the overlay.
  - [ ] `oracle/trace.yaml`: requirement → screens.
- [ ] Correct wrong boxes, tokens or masks yourself. This is one of the few places you edit directly, because the oracle is yours.
- [ ] Sign and merge: `git checkout main && git merge --squash intake/100000001 && git commit -S -m "oracle: intake 100000001" && git push`.

> **Why is the oracle protected?** Every score is measured against it. If the implementer could edit the mockup annotations or the acceptance tests, the factory would learn to pass by moving the target. Record one example of how the factory could "cheat" if the oracle were writable.

### Step 3. Let the Factory Architect <span>DESIGN</span>
- [ ] Start `/loop 30m /factory-architect` and `/loop 10m /factory-land` in two sessions.
- [ ] When the first escalation arrives (a notification saying `Decision needed: ADR-001`), open `docs/adr/ADR-001-stack.md`:
  - [ ] Read the options and the recommendation.
  - [ ] Decide: set `status: accepted` and write `## Decision`.
  - [ ] Copy the proposed gates into `factory/gates.yaml` (unit, up, e2e, down).
  - [ ] Commit it signed and push.
- [ ] Watch the next ticks:
  - Briefs land under `tasks/P00-foundation/` and `tasks/P01-auth/`.
  - Then one acceptance spec per brief lands under `acceptance/`.
- [ ] Read three briefs and one acceptance spec. **Do not edit them.** If a brief is wrong, decide which layer is at fault and fix that layer, then record the fix:
  - a requirement or mockup → the oracle
  - a missing decision → an ADR
  - a recurring mistake → the architect skill
- [ ] Check every requirement in the slice is traced by at least one brief (`factory state`).

> **Escalation discipline.** Answer ADRs with a decision, not a conversation. If you keep receiving decisions you consider reversible, change `escalate:` in `bands.yaml` (signed) rather than answering them one by one. That is a harness improvement too.

### Step 4. Run the Factory <span>BUILD</span>
- [ ] Start `/loop /factory-ship` (self-paced; it claims up to `lanes` tasks).
- [ ] Every hour or two, run `/factory-status`. For each lane outcome that is not `ready`, record:

  | Task | Outcome | Cause (A–I) | Layer at fault | Your action |
  |---|---|---|---|---|

- [ ] Let it run until all P00 and P01 tasks are `merged` and a version tag `v0.1.0` exists.
- [ ] **Stop rule:** if the same failure mode repeats three times, pause the loops. It is a harness defect, so go to Step 6. Do not patch product code.
- [ ] Record:
  - wall-clock from intake to tag: ____ h
  - your operator minutes: ____ min
  - number of escalations: ____

### Step 5. Verify Without Reviewing Code <span>VERIFY</span>
- [ ] For one merged task, read its evidence chain:
  1. `factory score status <id> --sha <tip>`: which layers ran and what each checked.
  2. The grade record in `refs/grades/<id>/…`: the verdict, the findings, and whether a test could fail.
  3. The `Task:` trailer on `main`.
- [ ] Open the captured screenshots next to the mockups for `login` and `login-error`. If you see a difference the pixel-perfect checks missed, the threshold or the annotation is wrong. Fix the oracle or `thresholds`, and record it.
- [ ] Run the app (`docker compose up`) and try the failure paths by hand. **Every deviation you find is a harness defect.** Log it as a *human-caught correction*, kept separate from failures the factory caught itself.
- [ ] Run `factory reward report`. Record `n` and `mean_r`.

### Step 6. Improve the Harness (Manual RL) <span>IMPROVE</span>
The factory is a policy, and you are improving it. Treat every change as an experiment.

- [ ] Group the failures from Steps 4 and 5 by cause A–I. Pick the **largest group**.
- [ ] Write the experiment **before** changing anything:
  - the change (one skill line, one `bands.yaml` value, or one workflow branch);
  - the metric you expect to move, and by how much;
  - the guardrails that must not get worse: regressions, escalations, cost per merged task.
- [ ] Make the single change in a signed commit.
- [ ] Re-run the affected slice. On a fresh product repo or branch is fine.
- [ ] Compare the reward and the guardrails. If the change missed its prediction, revert it. Never move the threshold to make it pass.
- [ ] Record each experiment in your results page:

  | # | Change | Predicted | Measured | Kept / reverted |
  |---|---|---|---|---|

Typical first improvements:

| Symptom | Likely layer | Example fix |
|---|---|---|
| Wrong colours or spacing | oracle / tokens | correct `docs/design-tokens.json` via an ADR, tighten the annotation |
| 400 from validation | brief / contract | architect skill: list every DTO field the client sends |
| Implementer stops with C | architect skill | smaller briefs: one screen or one endpoint group |
| Same rework twice | grade skill | block only on blocker/critical; demand `file:line` evidence |
| Lanes idle with work available | `bands.yaml` / requires | check `unmet` in ship output; fix `requires:` vocabulary |

### Step 7. Scale <span>SCALE</span>
- [ ] Run a full intake: `/factory-intake 100000001` (all requirements and mockups). Let the architect plan Super Admin, roles, contacts and impersonation.
- [ ] Raise `lanes` stepwise (2, then 4, then 8, signed). Record cost per merged task and grade throughput at each step. Find where grading, not compute, becomes the bottleneck.
- [ ] **Team mode:**
  - Two operators share one product repo. Agree who answers which escalations: the ADR `affects:` field points to the area owner.
  - Run Ship on two machines. Instance ids keep their claims apart.
- [ ] **(planned)** Intake from Jira tickets through ss-gateway as well as Confluence.

### Step 8. Automated Improvement Loop <span>ADVANCED · planned</span>
- [ ] Freeze merged tasks into `bench/portal/` as replay items.
- [ ] Architect the Business App once and freeze it as the held-out set (never shown to the improver).
- [ ] Run `/loop 24h /factory-improve`:
  1. It proposes harness changes for the top failure group.
  2. It replays them against the incumbent harness.
  3. It escalates a winner to you only if reward improves, the held-out set does not regress, and guardrails hold.
- [ ] Review one proposed change: read its replay table, then accept or reject it with a signed commit.

### Step 9. CI Hardening <span>RECOMMENDED</span>
Local mode trusts your machine. Agents run as your OS user, and the Land step re-runs the scorer itself before merging. For team or client use, move the trust boundary into CI:
- [ ] Host the product repo on a forge with CI (the factory ships GitHub Actions templates: `factory init --with-ci` **(1b)**).
- [ ] **Two-stage scoring:**
  - The untrusted `factory-score` job runs the product's tests with no secrets.
  - The trusted `factory-sign` job holds the signing key in an environment limited to `main`. It re-derives the static and visual layers itself, then signs.
- [ ] `factory-main` checks that protected-path commits are signed by you, and that every landed commit has a CI-signed score and a SHIP grade.
- [ ] Explain in your results page what local mode cannot detect and why CI closes it.

### Step 10. Demo and Lessons Learned <span>DEMO</span>
- [ ] Demo the running app: login, registration, roles, contacts, impersonation.
- [ ] Show one requirement's full chain: the oracle row, the brief, the acceptance spec, the score record, the grade record, the merge trailer and the tag.
- [ ] Present the metrics table (below) against your baseline from Step 1.5.
- [ ] Present your three most effective harness changes and the measurement that proved each.
- [ ] Present one failure the factory diagnosed correctly and one it did not.

---

## Metrics

Record per build and per harness version:

| Metric | How to get it | Your value |
|---|---|---|
| Requirements covered by passing acceptance tests | `factory state` and the scores | ____ / ____ |
| Mockup screens passing pixel-perfect | main full-suite score, L4 | ____ / ____ |
| Escalations (ADRs asked of you) | `docs/adr/` with `escalated: true` | ____ |
| Operator minutes | your log | ____ |
| First-grade SHIP rate | `factory reward report` | ____ % |
| Rework rounds per task | `factory reward report` | ____ |
| Cost per merged task (Mtok) | `factory reward report` | ____ |
| Mean reward | `factory reward report` | ____ |
| Human-caught corrections | Step 5 log | ____ |
| Wall-clock, intake to tag | timestamps | ____ h |
| vs baseline estimate | Step 1.5 | ____ h estimated |

---

## Anti-patterns

| Anti-pattern | Why it hurts | Do instead |
|---|---|---|
| Fixing product code by hand | The factory learns nothing, and the next run repeats the bug | Find the layer at fault (oracle, brief, skill, settings) and fix that |
| Editing a brief or acceptance spec directly | Breaks the separation between test writer and implementer | Escalate or re-architect; change the skill if it recurs |
| Adding a paragraph to a prompt after every stall | Prompts grow, cost rises, rules contradict | Turn the stall into a workflow branch or a check |
| Changing several harness settings at once | You can't attribute the result | One change per experiment, prediction first |
| Trusting a config value | Configured ≠ observed | Measure behaviour (transcripts, scores) |
| Answering escalations conversationally | Decisions don't persist and agents can't cite them | Answer in the ADR, signed |
| Moving a threshold to pass | Hides regressions | Revert the change instead |

---

## Appendix A: Operator Commands

| Command | Purpose |
|---|---|
| `/factory-init` | Install or upgrade the factory in the current repo |
| `/factory-doctor` | Host capability check |
| `/factory-intake <page> [screens]` | Snapshot requirements and mockups for signing |
| `/loop 30m /factory-architect` | Design, ADRs, briefs, acceptance specs |
| `/loop /factory-ship` | Implement, score, grade, rework |
| `/loop 10m /factory-land` | Merge and version tags |
| `/factory-status` | Task states, open escalations, reward |
| `node factory/bin/factory.mjs state` | Raw derived state (JSON) |
| `node factory/bin/factory.mjs reward report` | Reward per merged task |
| `node factory/bin/factory.mjs mockup check <screen>` | Validate a mockup annotation |

## Appendix B: Where Things Live

| Path / ref | Content | Who writes it |
|---|---|---|
| `oracle/` | Requirements, mockups, trace | Intake drafts, you sign |
| `factory/bands.yaml`, `factory/gates.yaml` | Control bands, gate commands | You (signed) |
| `docs/ARCHITECTURE.md`, `docs/adr/`, `tasks/` | Design, decisions, briefs | Architect |
| `acceptance/` | Acceptance specs | Acceptance author |
| `refs/heads/claim/*`, `task/*` | Claims and work branches | Ship |
| `refs/scores/*`, `refs/grades/*`, `refs/outcomes/*` | Evidence records (write-once) | Scorer, graders, Ship |
| `main` + `Task:` trailers + `v*` tags | What shipped | Land |

## Appendix C: Troubleshooting

*To be completed from the tracer run.* Known areas to document:
- Permission prompts that stop an unattended `/loop` (the allowlist written by `factory init`).
- Docker port clashes when lanes score in parallel (the scorer lock).
- Stuck claims: when to wait (claims go stale after `stale_after_hours`) and when to release (`factory claim release <id>`).
- An escalation that blocks many tasks: answering one ADR unblocks every task that cites it.
