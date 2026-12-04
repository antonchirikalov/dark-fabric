import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseBands } from '../lib/bands.mjs'
import { runWorkflow, scripted, assertWorkflowHygiene } from './helpers/wfharness.mjs'

const WF = new URL('../templates/repo/.claude/workflows/architect.js', import.meta.url)
const B = parseBands(readFileSync(new URL('../templates/repo/factory/bands.yaml', import.meta.url), 'utf8'))
const plan = (design, acceptance) => ({ instance: 'h-0001', stages: B.stages, rework: B.rework, thresholds: B.thresholds, design, acceptance })
const SHIP = { verdict: 'SHIP', determinate_fix: false, findings: [] }
const NO = { verdict: 'DO_NOT_SHIP', determinate_fix: false, findings: [{ severity: 'blocker', message: 'REQ-002 untraced' }] }
const OK = { ok: true }

test('design and acceptance each get produced and contract-graded', async () => {
  const { result, calls } = await runWorkflow(WF, { responder: scripted([
    [/^architect-plan$/, plan({ id: 'A-1', uncovered: ['REQ-001'], outcomes: [] }, [{ id: 'A-2', task: 'T-1', path: 'tasks/P01/T-1-x.md' }])],
    [/^design:/, [{ outcome: 'pushed', branch: 'task/A-1-design', sha: 'd1', briefs: ['T-2'], adrs_proposed: ['ADR-001'] }]],
    [/^acceptance:/, [{ outcome: 'pushed', branch: 'task/A-2-acc-T-1', sha: 'c1', briefs: [], adrs_proposed: [] }]],
    [/^grade:/, [SHIP, SHIP]],
  ]) })
  assert.deepEqual(result.results.map((r) => [r.id, r.kind, r.outcome]), [['A-1', 'design', 'ready'], ['A-2', 'acceptance', 'ready']])
  assert.deepEqual(result.escalations, ['ADR-001'])
  const d = calls.find((c) => c.label === 'design:A-1')
  assert.deepEqual([d.agentType, d.model, d.effort, d.isolation], ['dark-fabric:factory-architect', 'opus', 'high', 'worktree'])
  const acc = calls.find((c) => c.label === 'acceptance:A-2')
  assert.equal(acc.agentType, 'dark-fabric:factory-acceptance')
  assert.match(acc.prompt, /task\/A-2-acc-T-1/)
  assert.ok(calls.filter((c) => c.label.startsWith('grade:')).every((c) => /contract/i.test(c.prompt)))
  assertWorkflowHygiene(assert, calls)
})

test('a failed contract grade is reworked once with findings, then escalates', async () => {
  const { result, calls } = await runWorkflow(WF, { responder: scripted([
    [/^architect-plan$/, plan({ id: 'A-1', uncovered: ['REQ-002'], outcomes: [] }, [])],
    [/^design:/, [{ outcome: 'pushed', branch: 'task/A-1-design', sha: 'd1' }, { outcome: 'pushed', branch: 'task/A-1-design', sha: 'd2' }]],
    [/^grade:/, [NO, NO]],
    [/^close:/, OK],
  ]) })
  assert.equal(result.results[0].outcome, 'escalate')
  assert.match(calls.filter((c) => c.label === 'design:A-1')[1].prompt, /REQ-002 untraced/)
})

test('nothing to do releases the claimed id', async () => {
  const { result, calls } = await runWorkflow(WF, { responder: scripted([
    [/^architect-plan$/, plan({ id: 'A-1', uncovered: [], outcomes: [] }, [])],
    [/^design:/, [{ outcome: 'nothing-to-do', branch: '', sha: '' }]],
    [/^release:/, OK],
  ]) })
  assert.equal(result.results[0].outcome, 'nothing-to-do')
  assert.match(calls.find((c) => c.label === 'release:A-1').prompt, /claim release A-1/)
})

test('no work → only the plan step', async () => {
  const { calls } = await runWorkflow(WF, { responder: scripted([[/^architect-plan$/, plan(null, [])]]) })
  assert.equal(calls.length, 1)
})

test('a throwing agent closes the item as infra (H) instead of leaving the claim held', async () => {
  const { result, calls } = await runWorkflow(WF, { responder: scripted([
    [/^architect-plan$/, plan({ id: 'A-1', uncovered: ['REQ-001'], outcomes: [] }, [])],
    [/^design:/, () => { throw new Error('agent crashed') }],
    [/^close:/, OK],
  ]) })
  assert.equal(result.results[0].outcome, 'infra')
  assert.match(calls.find((c) => c.label === 'close:A-1').prompt, /close A-1 --outcome infra .* --cause H/)
})
