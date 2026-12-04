# SDD ledger — plan: docs/superpowers/plans/2026-10-06-dark-fabric-tracer-bullet.md

Spec: docs/superpowers/specs/2026-10-06-dark-fabric-design.md (reachable)
Branch: feat/dark-fabric-tracer (from main 9f47248). Node v24.13.0, git 2.54.0.

## Pre-flight scan

| Pair / task | Produces → consumes | Finding |
|---|---|---|
| T1 ↔ T4 | cli test 3 runs `state` | before T4 module missing → still exit 1 + "factory state:" prefix; after T4 git fails on bad cwd → exit 1. OK |
| T2 ↔ T4,T7,T8 | git/tryGit/fetchAll | fetchAll includes tags refspec (needed by T7 buildDue). OK |
| T2 ↔ T13,T10 | isProtected | same PROTECTED list as Global Constraints. OK |
| T3 ↔ T4,T7,T8,T10,T11,T12 | BRIEF fixture exported from brief.test.mjs | importing a test file re-registers its tests in every importer → duplicate runs/noise. RULING R1 |
| T4 ↔ T7 | deriveState, mergedIds | mergedIds exported in T4. OK |
| T4 ↔ T8 | outcome blocker string 'outcome <x> awaiting architect' | T8 test asserts same string. OK |
| T5 ↔ T7,T8,T12 | takeClaim/takeoverClaim/releaseClaim | signatures match. OK |
| T6 ↔ T7 | buildProfile | OK |
| T8 ↔ T12 | patchId, grade patch_id | T12 compares rec.patch_id. OK |
| T9 ↔ T10 | compareScreen | signature matches. OK |
| T10 ↔ T14 | `score status` JSON {found,pass,summary} | matches SCORE schema. OK |
| T7 ↔ T14/T15 | ship-plan / land-plan / architect-plan JSON | matches PLAN schemas. OK |
| T2 ↔ T14–T16 | bands template stages/agents/skills | structure test reads same template. OK |
| T13 ↔ T17 | hooks/guard.mjs copied to factory/hooks; import ../lib | resolves to factory/lib. OK |
| T17 ↔ T18 | init + smoke | smoke runs npm install (network). RULING R2 |
| T19 | operational, needs operator: GitHub repo, keys, secrets | outward side effects. RULING R3 |
| each task self-consistency | tests vs code checked T1–T18 | T9 ssim exact-1 equality holds (identical float paths); inverted-stripe ssim ≈0.49 < 0.5 (tight but deterministic). OK |

Ruling R1: BRIEF fixture lives in `plugin/test/helpers/fixtures.mjs` (export BRIEF); T3's brief.test.mjs and all later tests import it from there instead of from brief.test.mjs — avoids re-running brief tests inside other files — cost if wrong: none (test-only).
Ruling R2: T18 smoke test keeps the real `npm install` (needs network); if offline the implementer reports it rather than mocking — cost if wrong: one flaky test offline.
Ruling R3: execute Tasks 1–18 + final review autonomously; Task 19 (tracer run) needs operator actions with external side effects (GitHub repo, keys, secrets) → hand to user after finishing — cost if wrong: tracer run starts later.

Models: implementers sonnet; task reviewers sonnet; final review opus.

## Progress
Task 1: minor (deferred): cli.mjs COMMANDS plain-object lookup → `factory constructor` exits 1 not 64 (use Object.hasOwn)
Task 1: minor (deferred): non-Error throws print `undefined`; strict parseArgs errors exit 1 not 64 (usage)
Task 1: minor (deferred): `node --test` also counts test/helpers/*.mjs as test files (noise)
Task 1: complete (commits 9f47248..7a2602d, review clean)
Task 2: ⚠️ yaml declared in plugin/package.json — verified by controller
Task 2: minor (deferred): glob `a/**/b.ts` also matches `a/xb.ts` (emit (?:.*/)? for **/)
Task 2: minor (deferred): bands attempts: [] / non-array passes validation then stageAttempt crashes; negative n unclamped
Task 2: minor (deferred): fetchAll tags refspec + --prune deletes local-only tags; gitfixture leaks tmp dirs
Task 2: complete (commits 7a2602d..b96f8ea, review clean)
Task 3: minor (deferred): readAdrs throws on one malformed ADR (no per-file error collection) — affects state/architect callers
Task 3: minor (deferred): parseBrief non-object frontmatter raw TypeError; list field types unvalidated; CRLF frontmatter unsupported
Task 3: complete (commits b96f8ea..46c8b00, review clean)
Task 4: ⚠️ cmd/state loadBands throws if factory/bands.yaml absent on origin/main — controller: acceptable (init installs bands; error is explicit)
Task 4: ⚠️ findScore/signerOf/signersFileFromMain untested here — covered by Tasks 10 and 12
Task 4: minor (deferred): pendingOutcome takes last by committerdate; ties + refname sort misorder n≥10 (pick max numeric n)
Task 4: minor (deferred): corrupt outcome.json JSON.parse takes down whole state; signersFileFromMain leaks tmp dirs
Task 4: fix round 1 dispatched (Important: missing Review-Focus-3 malformed brief test in state.test.mjs)
Task 4: fix round 1/5 (1 addressed, 0 open; commits 85d22a9..22f3f9d)
Task 4: complete (commits 46c8b00..22f3f9d, review clean)
Task 5: Ruling: takeoverClaim deviates from plan (plan used `+` refspec which voids --force-with-lease on git 2.54 → stale takeover overwrote live claim); accept implementer fix: verify claim==staleSha, commit with staleSha as 2nd parent, plain ff push with lease — spec §4.1 requires atomic exclusive claims — cost if wrong: takeover could still race (reviewer to check)
Task 5: ⚠️ confirmed gap → fix round 1: takeover commit subject `(takeover of …)` breaks state owner regex / by (\S+)$/
Task 5: minor (deferred): no test of push-time takeover guards (two concurrent takeovers of same stale sha)
Task 5: minor (deferred): releaseClaim treats any ls-remote failure as absent; push network errors reported as lost; missing origin/main crashes claim; `takeover` without --stale-sha → exit 1 not 64
Task 5: fix round 1/5 (1 addressed, 0 open; commits 46de19f..454ca0c)
Task 5: complete (commits 22f3f9d..454ca0c, review clean)
Task 6: ⚠️ cli dispatch of doctor — verified (cli.mjs COMMANDS has doctor since Task 1)
Task 6: minor (deferred): findSuperpowers SKILL.md-missing branch untested (fixture name rejected by regex first); non-numeric --min-disk passes silently
Task 6: complete (commits 454ca0c..1e23469, review clean)
Task 7: Ruling: finding "landPlan accepts SHIP for any sha" — code stands: landPlan is only a pre-filter; Task 12 landMerge refuses unless a SHIP grade's patch_id equals the tip's patch and a trusted score exists for the exact tip — cost if wrong: wasted merge attempts (not-ready), never ungraded merges
Task 7: Ruling: finding "architectPlan duplicates work across concurrent architects" is real (plan defect, test enshrines it) — fix: at claim time push a placeholder branch at origin/main (`task/A-n-design` / `task/A-n-acc-T-m`) so the existing open-branch checks see it; an A branch counts as open only while its claim/A-n ref exists (released/closed work does not block); test asserts second instance gets design null and no acceptance — cost if wrong: placeholder branches clutter remote until land/close
Task 7: minor (deferred): in-flight counts other instances' claims; lost claims not backfilled; overlap counted per busy task; buildDue compares counts not versions; unguarded readRecord in landPlan; /A-(\d+)/ unanchored; test gaps (takeover/caps/refresh/batch/order/CLI)
Task 7: fix round 1 dispatched (architectPlan duplicate work)
Task 7: fix round 1/5 (1 addressed, 0 open; commits b5dbe8c..24f5627)
Task 7: minor (deferred): failed placeholder push swallowed by tryGit; placeholder branches linger after release (clutter); placeholder push triggers a no-op CI score
Task 7: complete (commits 1e23469..24f5627, review clean)
Task 8: Ruling R4: plan's for-each-ref prefix `refs/remotes/origin/task/${id}-` matches nothing (component matching) — use `…/task/${id}-*` everywhere (close, scoreTask, landMerge); added to global-constraints — cost if wrong: none (verified by Task 8 RED)
Task 8: minor (deferred): null findings entry → TypeError; grade write doesn't fetch/verify sha; usage --output-tokens unvalidated (NaN); thin tests (patch_id stability, close w/o branch, bad --outcome)
Task 8: complete (commits 24f5627..3e46aa4, review clean)
Task 9: ⚠️ cli mockup routing — verified (COMMANDS has mockup since Task 1)
Task 9: minor (deferred): corrupt PNG/JSON throws in compareScreen/mockup check; ssim ignores partial edge windows, <8px images pass; non-integer masks no-op; mockup sample out-of-range throws; mockup check lacks box/viewport/token-prop validation; captureScreen throws on missing landmark and ignores DPR; /color/ regex over-matches
Task 9: fix round 1 dispatched (alpha dropped in normalizeColor; masks + ssim<min untested)
Task 9: fix round 1/5 (2 addressed, 0 open; commits 407907d..985d01a)
Task 9: complete (commits 3e46aa4..985d01a, review clean)
Task 10: Ruling: finding #1 (main full suite passes with no e2e gate) is real — fix: missing e2e gate fails L3 for main too — spec §8.1/"no code ships untested" — cost if wrong: main stays red until stack ADR signs gates.yaml (expected in tracer)
Task 10: Ruling: finding #2 — Review Focus #4 is owned by Task 9 (visual.test covers missing/size); still require one scoreTask integration test (screen listed, screenshot missing → L4 fails with 'missing' reason, no throw) and one main-suite-without-e2e test — cost if wrong: two extra tests
Task 10: parked — finding #3 L1 unit gate has no zero-test guard — Ruling: L1 is exit-code based by design (unit runner is product-specific); zero-test protection is enforced at L3 acceptance; revisit when gates.yaml format can declare a count parser — cost if wrong: an empty unit suite passes L1
Task 10: minor (deferred): stale factory-out/screens can satisfy L4 locally (CI checkouts are fresh); --wait NaN loops forever; id unvalidated → shell injection via {spec}; l0 diff without -z, check-ignore 128 swallowed, no fetch before merge-base; short --sha; invalid gates.yaml throws; ci-mode signing untested here
Task 10: fix round 1 dispatched (#1 main L3, #2 integration tests)
Task 10: fix round 1/5 (2 addressed, 0 open; commits 41704da..f42fa95)
Task 10: complete (commits 985d01a..f42fa95, 1 parked)
Task 11: ⚠️ listRecords sorts by committerdate (verified Task 4); fetchAll includes usage/scores (verified Task 2); readRecord throws on malformed (already deferred minor)
Task 11: minor (deferred): reward cmd fetches before validating action; mean_r unrounded; duplicate trailer parser vs mergedIds; unmerged task can score positive in `episode`; bounces/regressions/hours/CLI untested
Task 11: complete (commits f42fa95..c0ecb02, review clean)
Task 12: Ruling: C1 (land merges protected-path patches) accepted as defense in depth even though L0 already fails such scores — landMerge refuses when main..tip touches isProtected — cost if wrong: none
Task 12: Ruling: C2, I1, I3, I4, I5 accepted (merge commits diffed vs first parent; protect signers default from base; missing brief fails closed; tag needs suite==='full'; strict pass===true)
Task 12: parked — I2 grades are unsigned records (any pusher can forge SHIP; high-risk slots not proven independent) — Ruling: deferred to a later sub-project (needs per-role signing keys for graders); a forged SHIP still needs a CI-signed passing score for the exact tip, and a CI L0 run, so the blast radius is limited for the tracer — cost if wrong: a rogue agent could self-approve a change that passes all deterministic gates
Task 12: ⚠️ landed squash sha ≠ scored tip sha — Ruling: intended; spec §4.2 is satisfied by score-on-tip + tree equality (main is ancestor of tip, squash tree == tip tree); factory-main CI re-scores main anyway — cost if wrong: none
Task 12: minor (deferred): changed-patch half of rebase test missing; missing tests (high-risk 2 slots, failing score, non-SHIP, ci signatures, non-operator principal, merge commit); malformed grade record crashes land; multiple task branches → first taken; mkdtemp leaks; branch delete/claim release failures silent; protect missing signers throws; no RED evidence
Task 12: fix round 1 dispatched (C1, C2, I1, I3, I4, I5)
Task 12: fix round 1/5 (6 addressed, 1 open — new: rename bypass via git diff rename detection in land/protect; commits f41c6ed..07fba99). Ruling: also apply --no-renames to Task 10 l0.mjs (same hole) — cost if wrong: none
Task 12: fix round 2/5 (1 addressed, 0 open; commits 07fba99..f795334)
Task 12: minor (deferred): protect root-commit diff-tree lacks explicit --no-renames (default has no rename detection)
Task 12: complete (commits c0ecb02..f795334, 1 parked)
Task 13: ⚠️ init copy layout — Task 17 copies hooks/guard.mjs → factory/hooks and lib → factory/lib (check in T17 review)
Task 13: minor (deferred): relative `factory/../factory/bands.yaml` bypasses guard (normalize via resolve); malformed stdin fails open; notebook/traversal untested
Task 13: complete (commits f795334..22e2ca4, review clean)
Task 14: Ruling: Minor #3 (implement reads stale brief from origin/main after refresh) is load-bearing — fixed in round 1 — cost if wrong: none
Task 14: Ruling: Minor #1 (thrown agent error leaves lane unclosed) promoted — runLane try/catch → infra close — cost if wrong: none
Task 14: minor (deferred): grader count hard-coded (ignores stages.grade.graders); header wording; FORBIDDEN doesn't detect fs use; thin cause coverage (I/A/B/G, refresh stopped, null diagnose)
Task 14: fix round 1 dispatched (F tiebreak, D w/o extra, close result, refreshed brief location, try/catch)
Task 14: fix round 1/5 (5 addressed, 0 open; commits bdecf2e..a64da47)
Task 14: minor (deferred): runLane catch may re-run finish if close throws (double close); unused `graders` field in attempt result
Task 14: complete (commits 22e2ca4..a64da47, review clean)
Task 15: minor (deferred): architect catch drops error text; try also wraps escalate-close (possible double close); ADRs from non-ready items not surfaced (they never reach main anyway); land loop not per-item guarded; intake cfg.intake unchecked; test gaps; no RED evidence
Task 15: complete (commits a64da47..10ee94d, review clean)
Task 16: Ruling: quote factory-intake command description (unquoted "Usage: …" is invalid YAML) — cost if wrong: none
Task 16: ⚠️ cmd/init.mjs absent — delivered by Task 17 (expected)
Task 16: minor (deferred): ship wakeup values hard-coded; intake agent unrestricted tools (needed for MCP); group commands don't pre-check factory/bin exists
Task 16: fix round 1 dispatched (stop_cause missing in implement/refresh skills)
Task 16: fix round 1/5 (1 addressed, 0 open; commits ea6a039..d8e40fb)
Task 16: complete (commits 10ee94d..d8e40fb, review clean)
Task 17: Ruling (plan defect, security): CI split into untrusted scoring and trusted signing — (1) factory-score.yml: push task/**, permissions contents:read, persist-credentials:false, NO secrets; restores whole factory/ from origin/main, `npm ci --ignore-scripts` from main's lockfile, runs gates, writes unsigned record via new `score run --out <file>`, uploads artifact score-<sha>; (2) new factory-sign.yml: workflow_run (definition always from default branch), environment factory-signing (key lives only there, deployment branch main), checks out main, downloads artifact, runs new `factory score sign` which re-derives L0 itself with main's code against the commit and re-runs L4 from uploaded screenshots vs main's oracle, keeps L1/L3 from the sandbox marked trust:"sandbox", then signs the ref; (3) factory-main.yml: protect job runs the checker code from BEFORE (bootstrap falls back to HEAD only when BEFORE lacks factory/bin), full-suite job has no key and hands its record to a sign job in the same workflow; (4) init copies factory/package-lock.json; PROTECTED becomes `factory/**` (whole dir) — spec §4.2/§10.3 — cost if wrong: more CI plumbing; residual risk documented: L1/L3 outcomes come from a sandbox running branch code
Task 17: minor (deferred): branch→TASK sed passthrough unvalidated (fold into fix: validate & exit 64); Windows path separators; no --force / CLI init tests
Task 17: fix round 1 dispatched (C1, C2, I3)
Task 17: fix round 1/5 (3 addressed, 1 open — new: credential-less `git fetch origin main` in factory-score.yml breaks private repos; commits 3ed8dc4..71d7cbf)
Task 17: Ruling: L4 also tagged trust:"sandbox" (screenshots produced in sandbox); CHECKLIST adds read-only default workflow permissions — cost if wrong: none
Task 17: parked — out-of-scope Important: a main pusher (operator/Land key) can edit factory-main.yml itself, bypassing protect — Ruling: Land refuses protected paths (L0 + landMerge), operator is trusted; harden later with a required status check/ruleset or workflow_run signer for main — cost if wrong: compromised Land key could alter main CI
Task 17: minor (deferred): regression detection can't see refs/scores/main in CI (checkout doesn't fetch them, no creds); sign takes first task/<ID>-* ref instead of head_branch; main regressions copied untagged; workflow YAML untested; no RED evidence
Task 17: fix round 2/5 (2 addressed, 0 open; commits 71d7cbf..7104ac7)
Task 17: complete (commits d8e40fb..7104ac7, 1 parked)
Task 18: minor (deferred): smoke test leaks tmp dir, no timeout on networked npm ci, name says "git repo" but no git init, unguarded entry lookup
Task 18: complete (commits 7104ac7..2d80a30, review clean)
Task 19: not executed — Ruling R3 (operator actions with external side effects); handed to user
Final review: With fixes — C1 non-ASCII bypass of protected checks (key theft path), C2 score wait > Bash timeout, C3 plugin agentType namespacing, I1 guard in worktrees, I2 main full suite covers unmerged specs + version numbering, I3 missing main detective control, I4 parser robustness, I5 requires vocabulary, I6 grade-forgery ruling wording
Ruling: C3 — plugin agents register as `dark-fabric:<agent>` (registry evidence: namespaced plugin agents in this session); bands agent values get the prefix — cost if wrong: one-line revert in bands.yaml
Ruling: I6 — corrected reasoning for parked T12-I2: deterministic gates do NOT bound grade forgery (only L0 is trusted under R5); acceptable for a single-operator tracer only; signed grades are a prerequisite for any non-tracer use — cost if wrong: a non-adversarial assumption failing during the tracer
Ruling: I3 implemented now as `factory protect landed` in factory-main (spec §4.2 detective control) — cost if wrong: extra CI step
Final fix wave dispatched (final-fix.md)
Final fix wave: done (commits 2d80a30..94b33f5, suite 154/154). Ruling: accept score records carrying signer-recomputed `tree` (needed by protect landed after branch deletion) — cost if wrong: pre-change records unverifiable after branch delete (none exist yet)
Final fix re-review: all findings addressed, no new Critical/Important
parked — `protect landed` partly satisfiable with unsigned grades + `Task: main`/unchecked rec.task/ref-name sha fallback — Ruling: harden in next sub-project together with signed grades (id regex, rec.task===id, rec.sha); main pushers are the operator and the Land key only — cost if wrong: a compromised Land key could revert non-protected work undetected
parked — guard does not realpath a symlinked final component — Ruling: only creatable via Bash, which the hook never guarded; L0/protect remain the controls — cost if wrong: earlier feedback lost, not a breach
