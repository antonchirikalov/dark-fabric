import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deriveState } from '../lib/state.mjs'
import { writeRecordRef, listRecords, readRecord } from '../lib/records.mjs'
import { fetchAll } from '../lib/git.mjs'
import { makeRemote } from './helpers/gitfixture.mjs'
import { BRIEF } from './helpers/fixtures.mjs'

const byId = (s) => Object.fromEntries(s.tasks.map((t) => [t.id, t]))

function seed() {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1'))
  a.write('tasks/P01-auth/T-2-reset.md', BRIEF('T-2').replace('depends_on: []', 'depends_on: [T-1]'))
  a.write('tasks/P01-auth/T-3-register.md', BRIEF('T-3').replace('decisions: []', 'decisions: [ADR-001]'))
  a.write('tasks/P01-auth/T-4-verify.md', BRIEF('T-4'))
  a.write('docs/adr/ADR-001-stack.md', '---\nid: ADR-001\nstatus: proposed\naffects: [T-3]\n---\n')
  for (const id of ['T-1', 'T-2', 'T-3']) a.write(`acceptance/${id}.spec.ts`, '// spec')
  a.commit('seed')
  a.push()
  return { r, a }
}

test('empty remote yields no tasks and no crash', () => {
  const r = makeRemote()
  const a = r.clone('a')
  fetchAll(a.dir)
  assert.deepEqual(deriveState({ cwd: a.dir }), { tasks: [], errors: [] })
})

test('blockers: deps, proposed decisions, missing acceptance', () => {
  const { a } = seed()
  fetchAll(a.dir)
  const s = byId(deriveState({ cwd: a.dir }))
  assert.equal(s['T-1'].state, 'claimable')
  assert.deepEqual(s['T-2'].blockers, ['dep T-1 not merged'])
  assert.deepEqual(s['T-3'].blockers, ['ADR-001 proposed'])
  assert.deepEqual(s['T-4'].blockers, ['acceptance missing'])
})

test('merge trailer marks merged and unblocks dependants', () => {
  const { a } = seed()
  a.write('apps/x.ts', 'x')
  a.commit('Login page\n\nTask: T-1')
  a.push()
  fetchAll(a.dir)
  const s = byId(deriveState({ cwd: a.dir }))
  assert.equal(s['T-1'].state, 'merged')
  assert.equal(s['T-2'].state, 'claimable')
})

test('claim, branch and staleness', () => {
  const { a } = seed()
  const c = a.git(['commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'claim: T-1 by host-ab12'])
  a.git(['push', '-q', 'origin', `${c}:refs/heads/claim/T-1`])
  fetchAll(a.dir)
  const date = Number(a.git(['log', '-1', '--format=%ct', c]))
  let s = byId(deriveState({ cwd: a.dir, nowSec: date + 60 }))
  assert.equal(s['T-1'].state, 'claimed')
  assert.equal(s['T-1'].claim.owner, 'host-ab12')
  a.git(['push', '-q', 'origin', `HEAD:refs/heads/task/T-1-login`])
  fetchAll(a.dir)
  s = byId(deriveState({ cwd: a.dir, nowSec: date + 60 }))
  assert.equal(s['T-1'].state, 'in-progress')
  s = byId(deriveState({ cwd: a.dir, nowSec: date + 5 * 3600, staleAfterHours: 4 }))
  assert.equal(s['T-1'].state, 'stale-claim')
})

test('records are write-once and listable', () => {
  const { a } = seed()
  const sha = a.git(['rev-parse', 'HEAD'])
  writeRecordRef(a.dir, `refs/grades/T-1/${sha}/1`, 'grade-record.json', { verdict: 'SHIP' })
  assert.throws(() => writeRecordRef(a.dir, `refs/grades/T-1/${sha}/1`, 'grade-record.json', { verdict: 'DO_NOT_SHIP' }), /exists or push failed/)
  fetchAll(a.dir)
  const recs = listRecords(a.dir, 'grades', 'T-1')
  assert.deepEqual(recs[0].parts, [sha, '1'])
  assert.equal(readRecord(a.dir, recs[0].ref, 'grade-record.json').verdict, 'SHIP')
})

test('outcome awaiting architect blocks the task until the brief changes', () => {
  const { a } = seed()
  const blob = a.git(['rev-parse', 'HEAD:tasks/P01-auth/T-1-login.md'])
  writeRecordRef(a.dir, 'refs/outcomes/T-1/1', 'outcome.json', { id: 'T-1', outcome: 'rearchitect', brief_blob: blob })
  fetchAll(a.dir)
  assert.deepEqual(byId(deriveState({ cwd: a.dir }))['T-1'].blockers, ['outcome rearchitect awaiting architect'])
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1') + '\nRefreshed.\n')
  a.commit('refresh T-1')
  a.push()
  fetchAll(a.dir)
  assert.equal(byId(deriveState({ cwd: a.dir }))['T-1'].state, 'claimable')
})

test('malformed and status: briefs are reported in errors; valid briefs still listed', () => {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1'))
  a.write('tasks/P01-auth/T-2-bad.md', BRIEF('T-2', 'status: done\n'))
  a.write('tasks/P01-auth/T-3-nofm.md', 'no frontmatter here\n')
  a.write('acceptance/T-1.spec.ts', '// spec')
  a.commit('seed')
  a.push()
  fetchAll(a.dir)
  const s = deriveState({ cwd: a.dir })
  assert.deepEqual(s.errors.map((e) => e.path).sort(), ['tasks/P01-auth/T-2-bad.md', 'tasks/P01-auth/T-3-nofm.md'])
  assert.match(s.errors.find((e) => e.path.includes('T-2')).message, /status/)
  assert.deepEqual(s.tasks.map((t) => [t.id, t.state]), [['T-1', 'claimable']])
})

test('a malformed ADR next to a good one: state still works and reports the error', () => {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1').replace('decisions: []', 'decisions: [ADR-001]'))
  a.write('tasks/P01-auth/T-2-scalar.md', BRIEF('T-2').replace('depends_on: []', 'depends_on: T-1'))
  a.write('docs/adr/ADR-001-stack.md', '---\nid: ADR-001\nstatus: accepted\n---\n')
  a.write('docs/adr/ADR-002-bad.md', 'no frontmatter\n')
  a.write('acceptance/T-1.spec.ts', '// spec')
  a.commit('seed')
  a.push()
  fetchAll(a.dir)
  const s = deriveState({ cwd: a.dir })
  assert.deepEqual(s.tasks.map((t) => [t.id, t.state]), [['T-1', 'claimable']])
  assert.deepEqual(s.errors.map((e) => e.path).sort(), ['docs/adr/ADR-002-bad.md', 'tasks/P01-auth/T-2-scalar.md'])
  assert.match(s.errors.find((e) => e.path.includes('T-2')).message, /depends_on must be a list of strings/)
})
