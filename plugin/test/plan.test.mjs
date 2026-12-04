import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { selectLanes, shipPlan, landPlan, architectPlan, needsRefresh } from '../lib/plan.mjs'
import { writeRecordRef } from '../lib/records.mjs'
import { releaseClaim } from '../lib/claim.mjs'
import { fetchAll } from '../lib/git.mjs'
import { makeRemote } from './helpers/gitfixture.mjs'
import { BRIEF } from './helpers/fixtures.mjs'

const BANDS = readFileSync(new URL('../templates/repo/factory/bands.yaml', import.meta.url), 'utf8')
const t = (id, over = {}) => ({ id, kind: 'task', path: `tasks/P01/${id}-x.md`, state: 'claimable', blockers: [], files: [`apps/${id}/**`], requires: ['git'], ...over })

test('selectLanes respects slots, caps, blockers and file overlap', () => {
  const tasks = [
    t('T-1', { state: 'in-progress', files: ['apps/shared/**'] }),
    t('T-2', { files: ['apps/shared/a/**', 'apps/shared/b/**', 'apps/shared/c/**'] }),
    t('T-3', { requires: ['docker'] }),
    t('T-4', { blockers: ['dep T-9 not merged'], state: 'blocked' }),
    t('T-5'), t('T-6'), t('T-7'),
  ]
  const picked = selectLanes(tasks, { lanes: 3, overlapMax: 2, caps: ['git'] })
  assert.deepEqual(picked.map((x) => x.id), ['T-5', 'T-6'])
})

function repo() {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('factory/bands.yaml', BANDS)
  a.write('oracle/requirements/REQ-001-login.md', '# Login')
  a.write('oracle/requirements/REQ-002-reset.md', '# Reset')
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1'))
  a.write('acceptance/T-1.spec.ts', '// spec')
  a.write('tasks/P01-auth/T-2-other.md', BRIEF('T-2').replace('REQ-001', 'REQ-001'))
  a.commit('seed')
  a.push()
  return a
}

test('shipPlan claims what it returns', () => {
  const a = repo()
  const plan = shipPlan(a.dir, { caps: ['git'], instance: 'host-0001' })
  assert.deepEqual(plan.lanes.map((l) => [l.id, l.branch]), [['T-1', 'task/T-1-login']])
  assert.equal(plan.stages.grade.model, 'opus')
  assert.equal(shipPlan(a.dir, { caps: ['git'], instance: 'host-0002' }).lanes.length, 0)
})

test('needsRefresh when main changed under the brief files', () => {
  const a = repo()
  const base = a.git(['rev-parse', 'HEAD'])
  a.write('apps/web/src/features/auth/login.ts', 'x')
  a.commit('change')
  a.push()
  fetchAll(a.dir)
  const task = { files: ['apps/web/src/features/auth/**'], decisions: [], architected_against: base }
  assert.equal(needsRefresh(a.dir, task), true)
  assert.equal(needsRefresh(a.dir, { ...task, files: ['apps/api/**'] }), false)
})

test('landPlan lists branches with a SHIP grade; build due when a phase completes', () => {
  const a = repo()
  a.git(['push', '-q', 'origin', 'HEAD:refs/heads/task/T-1-login'])
  const sha = a.git(['rev-parse', 'HEAD'])
  writeRecordRef(a.dir, `refs/grades/T-1/${sha}/1`, 'grade-record.json', { verdict: 'SHIP' })
  let plan = landPlan(a.dir)
  assert.deepEqual(plan.ready, [{ id: 'T-1', branch: 'task/T-1-login' }])
  assert.deepEqual(plan.build, { due: false })
  a.commit('Login\n\nTask: T-1')
  a.commit('Other\n\nTask: T-2')
  a.push()
  plan = landPlan(a.dir)
  assert.deepEqual(plan.build, { due: true, version: 'v0.1.0' })
})

test('architectPlan: uncovered requirements → design; missing acceptance → acceptance items', () => {
  const a = repo()
  const plan = architectPlan(a.dir, { instance: 'host-0001' })
  assert.deepEqual(plan.design.uncovered, ['REQ-002'])
  assert.equal(plan.design.id, 'A-1')
  assert.deepEqual(plan.acceptance.map((x) => [x.id, x.task]), [['A-2', 'T-2']])
  const again = architectPlan(a.dir, { instance: 'host-0002' })
  assert.equal(again.design, null)
  assert.deepEqual(again.acceptance, [])
  releaseClaim(a.dir, 'A-1')
  const third = architectPlan(a.dir, { instance: 'host-0003' })
  assert.equal(third.design.id, 'A-3')
  assert.deepEqual(third.acceptance, [])
})

test('shipPlan reports claimable tasks skipped for missing capabilities', () => {
  const a = repo()
  a.write('tasks/P01-auth/T-3-visual.md', BRIEF('T-3').replace('requires: [git]', 'requires: [git, browser, docker]'))
  a.write('acceptance/T-3.spec.ts', '// spec')
  a.commit('visual brief')
  a.push()
  const plan = shipPlan(a.dir, { caps: ['git', 'docker'], instance: 'host-0001' })
  assert.deepEqual(plan.lanes.map((l) => l.id), ['T-1'])
  assert.deepEqual(plan.unmet, [{ id: 'T-3', missing: ['browser'] }])
})
