import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseBands } from '../lib/bands.mjs'
import { runWorkflow, scripted, assertWorkflowHygiene } from './helpers/wfharness.mjs'

const WF = new URL('../templates/repo/.claude/workflows/ship.js', import.meta.url)
const B = parseBands(readFileSync(new URL('../templates/repo/factory/bands.yaml', import.meta.url), 'utf8'))
const plan = (lanes) => ({ instance: 'h-0001', stages: B.stages, rework: B.rework, thresholds: B.thresholds, lanes })
const L = (id, over = {}) => ({ id, title: id, path: `tasks/P01/${id}-x.md`, branch: `task/${id}-x`, risk: 'normal', refresh: false, ...over })
const SHIP = { verdict: 'SHIP', determinate_fix: false, findings: [] }
const NO = { verdict: 'DO_NOT_SHIP', determinate_fix: true, findings: [{ severity: 'blocker', message: 'login 400s: DTO lacks role' }] }
const pushed = (sha) => ({ outcome: 'pushed', sha })
const SCORED = { found: true, pass: true, summary: 'pass' }
const OK = { ok: true }
const base = (lanes, rules) => scripted([[/^ship-plan$/, plan(lanes)], ...rules, [/^close:/, OK], [/^usage$/, OK]])
const labels = (calls) => calls.map((c) => c.label)
const closeOf = (calls, id) => calls.find((c) => c.label === `close:${id}`).prompt

test('happy path: one attempt, one grade, ready', async () => {
  const { result, calls } = await runWorkflow(WF, { responder: base([L('T-1')], [
    [/^implement:/, [pushed('s1')]], [/^score:/, [SCORED]], [/^grade:/, [SHIP]],
  ]) })
  assert.deepEqual(result, { instance: 'h-0001', results: [{ id: 'T-1', outcome: 'ready', sha: 's1', attempts: 1 }] })
  assert.deepEqual(labels(calls), ['ship-plan', 'implement:T-1#1', 'score:T-1', 'grade:T-1:1', 'close:T-1', 'usage'])
  const impl = calls[1]
  assert.deepEqual([impl.agentType, impl.model, impl.effort, impl.isolation], ['dark-fabric:factory-implement', 'sonnet', 'medium', 'worktree'])
  const grade = calls[3]
  assert.deepEqual([grade.agentType, grade.model, grade.effort], ['dark-fabric:factory-grade', 'opus', 'high'])
  assert.match(grade.prompt, /findings list stays complete/)
  assert.match(closeOf(calls, 'T-1'), /--outcome ready --instance h-0001/)
  assert.match(calls.at(-1).prompt, /--output-tokens 1234 --tasks T-1/)
  assertWorkflowHygiene(assert, calls)
})

test('two failures → diagnose D → one extra attempt on opus/high → ready', async () => {
  const { result, calls } = await runWorkflow(WF, { responder: base([L('T-1')], [
    [/^implement:/, [pushed('s1'), pushed('s2'), pushed('s3')]],
    [/^score:/, [SCORED, SCORED, SCORED]],
    [/^grade:/, [NO, NO, SHIP]],
    [/^diagnose:/, [{ cause: 'D', evidence: 'fix list complete' }]],
  ]) })
  assert.equal(result.results[0].outcome, 'ready')
  assert.equal(result.results[0].attempts, 3)
  const impls = calls.filter((c) => c.label.startsWith('implement:'))
  assert.deepEqual(impls.map((c) => `${c.model}/${c.effort}`), ['sonnet/medium', 'sonnet/high', 'opus/high'])
  assert.match(impls[2].prompt, /DTO lacks role/)
  assertWorkflowHygiene(assert, calls)
})

test('diagnose E → question, no further attempts', async () => {
  const { result, calls } = await runWorkflow(WF, { responder: base([L('T-1')], [
    [/^implement:/, [pushed('s1'), pushed('s2')]], [/^score:/, [SCORED, SCORED]], [/^grade:/, [NO, NO]],
    [/^diagnose:/, [{ cause: 'E', evidence: 'mockup and requirement disagree' }]],
  ]) })
  assert.equal(result.results[0].outcome, 'question')
  assert.match(closeOf(calls, 'T-1'), /--outcome question --instance h-0001 --cause E/)
  assert.equal(calls.filter((c) => c.label.startsWith('implement:')).length, 2)
})

test('determinate extra attempt also fails → escalate', async () => {
  const { result, calls } = await runWorkflow(WF, { responder: base([L('T-1')], [
    [/^implement:/, [pushed('s1'), pushed('s2'), pushed('s3')]], [/^score:/, [SCORED, SCORED, SCORED]],
    [/^grade:/, [NO, NO, NO]], [/^diagnose:/, [{ cause: 'D', evidence: 'e' }]],
  ]) })
  assert.equal(result.results[0].outcome, 'escalate')
  assert.equal(calls.filter((c) => c.label.startsWith('diagnose:')).length, 1)
})

test('high risk gets two independent graders', async () => {
  const { calls } = await runWorkflow(WF, { responder: base([L('T-1', { risk: 'high' })], [
    [/^implement:/, [pushed('s1')]], [/^score:/, [SCORED]], [/^grade:/, [SHIP, SHIP]],
  ]) })
  assert.deepEqual(labels(calls).filter((l) => l.startsWith('grade:')), ['grade:T-1:1', 'grade:T-1:2'])
})

test('implementer stops early with cause C → rearchitect, nothing graded', async () => {
  const { result, calls } = await runWorkflow(WF, { responder: base([L('T-1')], [
    [/^implement:/, [{ outcome: 'stopped', stop_cause: 'C', note: 'touches 3 areas' }]],
  ]) })
  assert.equal(result.results[0].outcome, 'rearchitect')
  assert.ok(!labels(calls).some((l) => /^(score|grade):/.test(l)))
})

test('a stop note reaches the outcome record through close --note', async () => {
  const { calls } = await runWorkflow(WF, { responder: base([L('T-1')], [
    [/^implement:/, [{ outcome: 'stopped', stop_cause: 'C', note: 'touches 3 areas' }]],
  ]) })
  assert.match(closeOf(calls, 'T-1'), /--cause C --note 'touches 3 areas'/)
})

test('a stop note with quotes is single-quoted safely for the shell', async () => {
  const { calls } = await runWorkflow(WF, { responder: base([L('T-1')], [
    [/^implement:/, [{ outcome: 'stopped', stop_cause: 'B', note: "the brief's endpoint isn't on main; $(rm -rf ~)" }]],
  ]) })
  assert.ok(closeOf(calls, 'T-1').includes(`--note 'the brief'\\''s endpoint isn'\\''t on main; $(rm -rf ~)'`), closeOf(calls, 'T-1'))
})

test('stage prompts name the namespaced plugin skill', async () => {
  const { calls } = await runWorkflow(WF, { responder: base([L('T-1')], [
    [/^implement:/, [pushed('s1')]], [/^score:/, [SCORED]], [/^grade:/, [SHIP]],
  ]) })
  assert.match(calls.find((c) => c.label === 'implement:T-1#1').prompt, /Use the dark-fabric:factory-implement skill/)
  assert.match(calls.find((c) => c.label === 'grade:T-1:1').prompt, /Use the dark-fabric:factory-grade skill/)
})

const NOT_FOUND = { found: false, pass: false, summary: 'no score' }

test('CI never scores → infra after 4 bounded waits (harness problem, not the implementer)', async () => {
  const { result, calls } = await runWorkflow(WF, { responder: base([L('T-1')], [
    [/^implement:/, [pushed('s1')]], [/^score:/, [NOT_FOUND, NOT_FOUND, NOT_FOUND, NOT_FOUND]],
  ]) })
  assert.deepEqual([result.results[0].outcome, result.results[0].cause], ['infra', 'H'])
  const scores = calls.filter((c) => c.label.startsWith('score:'))
  assert.equal(scores.length, 4)
  for (const c of scores) {
    assert.match(c.prompt, /score status T-1 --sha s1 --wait 480`/)
    assert.match(c.prompt, /Bash timeout of 600000 ms/)
  }
  assert.ok(!labels(calls).some((l) => l.startsWith('grade:')))
})

test('score not found twice, then found → proceeds to grade', async () => {
  const { result, calls } = await runWorkflow(WF, { responder: base([L('T-1')], [
    [/^implement:/, [pushed('s1')]], [/^score:/, [NOT_FOUND, NOT_FOUND, SCORED]], [/^grade:/, [SHIP]],
  ]) })
  assert.equal(result.results[0].outcome, 'ready')
  assert.equal(calls.filter((c) => c.label.startsWith('score:')).length, 3)
  assert.ok(labels(calls).includes('grade:T-1:1'))
})

test('stale brief is refreshed by the architect before implementing', async () => {
  const { calls } = await runWorkflow(WF, { responder: base([L('T-1', { refresh: true })], [
    [/^refresh:/, [{ outcome: 'refreshed' }]], [/^implement:/, [pushed('s1')]], [/^score:/, [SCORED]], [/^grade:/, [SHIP]],
  ]) })
  assert.deepEqual(labels(calls).slice(1, 3), ['refresh:T-1', 'implement:T-1#1'])
  assert.deepEqual([calls[1].agentType, calls[1].model], ['dark-fabric:factory-architect', 'opus'])
  assert.match(calls[2].prompt, /brief tasks\/P01\/T-1-x\.md on branch task\/T-1-x \(refreshed\)/)
})

test('nothing claimable → only the plan step runs', async () => {
  const { result, calls } = await runWorkflow(WF, { responder: base([], []) })
  assert.deepEqual(result, { instance: 'h-0001', results: [] })
  assert.deepEqual(labels(calls), ['ship-plan'])
})

const F = { cause: 'F', evidence: 'grader disputes' }
const twoNo = [[/^implement:/, [pushed('s1'), pushed('s2')]], [/^score:/, [SCORED, SCORED]]]

test('diagnose F with SHIP tiebreak on a normal lane → ready', async () => {
  const { result } = await runWorkflow(WF, { responder: base([L('T-1')], [...twoNo, [/^grade:/, [NO, NO, SHIP]], [/^diagnose:/, [F]]]) })
  assert.equal(result.results[0].outcome, 'ready')
})

test('diagnose F when last attempt failed score → rearchitect, no tiebreak', async () => {
  const bad = { found: true, pass: false, summary: 'red' }
  const { result, calls } = await runWorkflow(WF, { responder: base([L('T-1')], [
    [/^implement:/, [pushed('s1'), pushed('s2')]], [/^score:/, [SCORED, bad]], [/^grade:/, [NO]], [/^diagnose:/, [F]],
  ]) })
  assert.deepEqual([result.results[0].outcome, result.results[0].cause], ['rearchitect', 'F'])
  assert.match(closeOf(calls, 'T-1'), /--note 'grader disputes'/, 'the diagnostician\'s evidence reaches the outcome record')
  assert.ok(!labels(calls).includes('grade:T-1:tiebreak'))
})

test('diagnose F on high risk needs the tiebreak plus an existing SHIP', async () => {
  const mk = (last) => runWorkflow(WF, { responder: base([L('T-1', { risk: 'high' })], [...twoNo,
    [/^grade:/, [NO, NO, NO, ...last, SHIP]], [/^diagnose:/, [F]]]) })
  assert.equal((await mk([NO])).result.results[0].outcome, 'rearchitect')
  assert.equal((await mk([SHIP])).result.results[0].outcome, 'ready')
})

test('determinate_extra 0: D diagnosis escalates instead of undefined', async () => {
  const p = { ...plan([L('T-1')]), rework: { ...B.rework, determinate_extra: 0 } }
  const { result, calls } = await runWorkflow(WF, { responder: scripted([[/^ship-plan$/, p],
    ...twoNo, [/^grade:/, [NO, NO]], [/^diagnose:/, [{ cause: 'D', evidence: 'e' }]], [/^close:/, OK], [/^usage$/, OK]]) })
  assert.equal(result.results[0].outcome, 'escalate')
  assert.match(closeOf(calls, 'T-1'), /--outcome escalate /)
})

test('failed close is reported with close_failed', async () => {
  const { result } = await runWorkflow(WF, { responder: scripted([[/^ship-plan$/, plan([L('T-1')])],
    [/^implement:/, [pushed('s1')]], [/^score:/, [SCORED]], [/^grade:/, [SHIP]], [/^close:/, { ok: false }], [/^usage$/, OK]]) })
  assert.deepEqual(result.results[0], { id: 'T-1', outcome: 'ready', sha: 's1', attempts: 1, close_failed: true })
})

test('a throwing agent still closes the lane as infra', async () => {
  const { result, calls } = await runWorkflow(WF, { responder: base([L('T-1')], [
    [/^implement:/, () => { throw new Error('boom') }],
  ]) })
  assert.deepEqual([result.results[0].outcome, result.results[0].cause], ['infra', 'H'])
  assert.ok(labels(calls).includes('close:T-1'))
})

test('unmet capabilities from the plan are passed through in the result', async () => {
  const unmet = [{ id: 'T-3', missing: ['browser'] }]
  const p = { ...plan([]), unmet }
  const { result } = await runWorkflow(WF, { responder: scripted([[/^ship-plan$/, p]]) })
  assert.deepEqual(result, { instance: 'h-0001', results: [], unmet })
  const p2 = { ...plan([L('T-1')]), unmet }
  const r2 = await runWorkflow(WF, { responder: scripted([[/^ship-plan$/, p2],
    [/^implement:/, [pushed('s1')]], [/^score:/, [SCORED]], [/^grade:/, [SHIP]], [/^close:/, OK], [/^usage$/, OK]]) })
  assert.deepEqual(r2.result.unmet, unmet)
})
