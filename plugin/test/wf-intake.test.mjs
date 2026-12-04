import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseBands } from '../lib/bands.mjs'
import { runWorkflow, scripted, assertWorkflowHygiene } from './helpers/wfharness.mjs'

const WF = new URL('../templates/repo/.claude/workflows/intake.js', import.meta.url)
const B = parseBands(readFileSync(new URL('../templates/repo/factory/bands.yaml', import.meta.url), 'utf8'))

test('requires a page id', async () => {
  const { result, calls } = await runWorkflow(WF, { responder: scripted([]), args: {} })
  assert.match(result.error, /args.page/)
  assert.equal(calls.length, 0)
})

test('pushes an intake branch for operator signature, never merges', async () => {
  const { result, calls } = await runWorkflow(WF, {
    args: { page: '100000001', screens: ['login', 'login-error'] },
    responder: scripted([
      [/^config$/, { intake: B.stages.intake }],
      [/^intake$/, [{ outcome: 'pushed', branch: 'intake/100000001', reqs: ['REQ-001', 'REQ-002'], screens: ['login', 'login-error'] }]],
    ]),
  })
  assert.equal(result.branch, 'intake/100000001')
  assert.match(result.next, /operator/i)
  const i = calls.find((c) => c.label === 'intake')
  assert.deepEqual([i.agentType, i.model, i.effort], ['dark-fabric:factory-intake', 'sonnet', 'medium'])
  assert.match(i.prompt, /login, login-error/)
  assert.match(i.prompt, /Do not merge/)
  assertWorkflowHygiene(assert, calls)
})
