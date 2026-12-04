import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseBands } from '../lib/bands.mjs'
import { runWorkflow, scripted, assertWorkflowHygiene } from './helpers/wfharness.mjs'

const WF = new URL('../templates/repo/.claude/workflows/land.js', import.meta.url)
const B = parseBands(readFileSync(new URL('../templates/repo/factory/bands.yaml', import.meta.url), 'utf8'))
const plan = (ready, build = { due: false }) => ({ stages: B.stages, rework: B.rework, thresholds: B.thresholds, ready, build })

test('merges in order, rebases when needed, skips not-ready', async () => {
  const { result, calls } = await runWorkflow(WF, { responder: scripted([
    [/^land-plan$/, plan([{ id: 'T-1', branch: 'task/T-1-a' }, { id: 'T-2', branch: 'task/T-2-b' }, { id: 'A-3', branch: 'task/A-3-design' }])],
    [/^merge:/, [{ result: 'merged', sha: 'm1' }, { result: 'needs-rebase' }, { result: 'not-ready', reason: 'score failed' }]],
    [/^rebase:/, [{ result: 'pushed', sha: 'r2' }]],
  ]) })
  assert.deepEqual(result, { merged: ['T-1'], rebased: ['T-2'], skipped: [{ id: 'A-3', reason: 'score failed' }], tagged: null })
  const rb = calls.find((c) => c.label === 'rebase:T-2')
  assert.deepEqual([rb.agentType, rb.model, rb.effort, rb.isolation], ['dark-fabric:factory-land', 'sonnet', 'low', 'worktree'])
  assertWorkflowHygiene(assert, calls)
})

test('tags a version when a phase completed', async () => {
  const { result } = await runWorkflow(WF, { responder: scripted([
    [/^land-plan$/, plan([], { due: true, version: 'v0.1.0' })],
    [/^tag$/, [{ result: 'tagged', tag: 'v0.1.0' }]],
  ]) })
  assert.equal(result.tagged, 'v0.1.0')
})

test('rebase runs no gates and names the namespaced land skill', async () => {
  const { calls } = await runWorkflow(WF, { responder: scripted([
    [/^land-plan$/, plan([{ id: 'T-1', branch: 'task/T-1-a' }])],
    [/^merge:/, [{ result: 'needs-rebase' }]],
    [/^rebase:/, [{ result: 'pushed', sha: 'r1' }]],
  ]) })
  const prompt = calls.find((c) => c.label === 'rebase:T-1').prompt
  assert.match(prompt, /Use the dark-fabric:factory-land-stage skill/)
  assert.match(prompt, /Do not run gates/)
  assert.doesNotMatch(prompt, /Run the unit gate/)
})
