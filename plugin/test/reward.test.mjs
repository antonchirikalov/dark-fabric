import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeReward, assembleEpisode } from '../lib/reward.mjs'
import { writeRecordRef } from '../lib/records.mjs'
import { fetchAll } from '../lib/git.mjs'
import { makeRemote } from './helpers/gitfixture.mjs'
import { BRIEF } from './helpers/fixtures.mjs'

const W = { lambda_cost_per_mtok: 0.05, lambda_escalation: 0.3, lambda_hours: 0.01 }
const EP = { hard_gate_failed: false, acceptance_passed: 4, acceptance_total: 4, screens_passed: 1, screens_total: 2, first_grade_ship: true, rework_rounds: 1, bounces: 0, regressions: 0, escalations: 1, mtok: 2, hours: 10 }

test('computeReward follows spec §9.3', () => {
  assert.deepEqual(computeReward(EP, W), { q: 0.6, r: 0.1 })
  assert.deepEqual(computeReward({ ...EP, hard_gate_failed: true }, W), { q: 0.1, r: -0.4 })
  assert.equal(computeReward({ ...EP, screens_total: 0, screens_passed: 0 }, W).q, 1.1)
})

test('assembleEpisode reads only records and git', () => {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1'))
  a.write('docs/adr/ADR-001-stack.md', '---\nid: ADR-001\nstatus: accepted\naffects: [T-1]\nescalated: true\n---\n')
  a.commit('seed')
  a.push()
  const s1 = 'a'.repeat(40), s2 = 'b'.repeat(40)
  writeRecordRef(a.dir, `refs/scores/T-1/${s1}`, 'score-record.json', { pass: false, layers: { L3: { pass: false, passed: 1, total: 2 } } })
  writeRecordRef(a.dir, `refs/grades/T-1/${s1}/1`, 'grade-record.json', { verdict: 'DO_NOT_SHIP' })
  writeRecordRef(a.dir, `refs/scores/T-1/${s2}`, 'score-record.json', { pass: true, layers: { L3: { pass: true, passed: 2, total: 2 }, L4: { pass: true, screens: [{ pass: true }] } } })
  writeRecordRef(a.dir, `refs/grades/T-1/${s2}/1`, 'grade-record.json', { verdict: 'SHIP' })
  writeRecordRef(a.dir, 'refs/usage/h-0001', 'usage.json', { output_tokens: 3_000_000, tasks: ['T-1', 'T-2'] })
  a.commit('Login\n\nTask: T-1')
  a.push()
  fetchAll(a.dir)
  const ep = assembleEpisode(a.dir, 'T-1')
  assert.deepEqual(
    [ep.merged, ep.hard_gate_failed, ep.acceptance_passed, ep.screens_total, ep.first_grade_ship, ep.rework_rounds, ep.escalations, ep.mtok],
    [true, false, 2, 1, false, 1, 1, 1.5],
  )
  assert.ok(ep.hours >= 0)
})
