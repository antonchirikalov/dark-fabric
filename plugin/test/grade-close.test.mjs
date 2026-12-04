import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateGradeRecord, CAUSES } from '../lib/grade.mjs'
import { closeLane } from '../lib/close.mjs'
import { deriveState } from '../lib/state.mjs'
import { fetchAll, tryGit } from '../lib/git.mjs'
import { run } from '../lib/cli.mjs'
import { captureIO } from './helpers/io.mjs'
import { makeRemote } from './helpers/gitfixture.mjs'
import { BRIEF } from './helpers/fixtures.mjs'

const rec = (over = {}) => ({ task: 'T-1', sha: 'abc', slot: 1, verdict: 'SHIP', determinate_fix: false, findings: [], model: 'opus', ...over })

test('causes A–I exist', () => {
  assert.deepEqual(Object.keys(CAUSES), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'])
})

test('grade record rules', () => {
  assert.deepEqual(validateGradeRecord(rec()), [])
  assert.deepEqual(validateGradeRecord(rec({ slot: 'tiebreak' })), [])
  assert.match(validateGradeRecord(rec({ findings: [{ severity: 'critical', message: 'x' }] })).join(), /SHIP cannot carry/)
  assert.match(validateGradeRecord(rec({ verdict: 'DO_NOT_SHIP' })).join(), /needs at least one/)
  assert.match(validateGradeRecord(rec({ verdict: 'MAYBE', slot: 0 })).join(), /verdict.*slot|slot.*verdict/s)
})

function lane() {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1'))
  a.write('acceptance/T-1.spec.ts', '// spec')
  a.commit('seed')
  a.push()
  a.git(['push', '-q', 'origin', 'HEAD:refs/heads/task/T-1-login'])
  const c = a.git(['commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'claim: T-1 by h-0001'])
  a.git(['push', '-q', 'origin', `${c}:refs/heads/claim/T-1`])
  return a
}

test('close ready keeps the claim', () => {
  const a = lane()
  assert.deepEqual(closeLane(a.dir, { id: 'T-1', outcome: 'ready', instance: 'h-0001' }), { ok: true, outcome: 'ready', kept: 'claim' })
  assert.ok(tryGit(a.dir, ['ls-remote', '--exit-code', 'origin', 'refs/heads/claim/T-1']).ok)
})

test('close rearchitect archives the branch, releases the claim, blocks the task', () => {
  const a = lane()
  const res = closeLane(a.dir, { id: 'T-1', outcome: 'rearchitect', instance: 'h-0001', cause: 'B', note: 'stale premise' })
  assert.equal(res.archived, 'refs/archive/T-1/1')
  assert.ok(!tryGit(a.dir, ['ls-remote', '--exit-code', 'origin', 'refs/heads/task/T-1-login']).ok)
  assert.ok(!tryGit(a.dir, ['ls-remote', '--exit-code', 'origin', 'refs/heads/claim/T-1']).ok)
  fetchAll(a.dir)
  const t = deriveState({ cwd: a.dir }).tasks[0]
  assert.equal(t.state, 'blocked')
  assert.deepEqual(t.blockers, ['outcome rearchitect awaiting architect'])
})

test('grade write validates and writes the ref', async () => {
  const a = lane()
  const sha = a.git(['rev-parse', 'HEAD'])
  const file = join(mkdtempSync(join(tmpdir(), 'df-g-')), 'g.json')
  writeFileSync(file, JSON.stringify(rec({ sha })))
  const io = captureIO(a.dir)
  assert.equal(await run(['grade', 'write', 'T-1', '--sha', sha, '--file', file], io), 0)
  assert.equal(io.json().ref, `refs/grades/T-1/${sha}/1`)
  assert.equal(typeof io.json().patch_id, 'string')
  writeFileSync(file, JSON.stringify(rec({ sha, verdict: 'DO_NOT_SHIP' })))
  const io2 = captureIO(a.dir)
  assert.equal(await run(['grade', 'write', 'T-1', '--sha', sha, '--file', file], io2), 1)
})

test('usage record writes one ref per instance', async () => {
  const a = lane()
  const io = captureIO(a.dir)
  assert.equal(await run(['usage', 'record', '--instance', 'h-0001', '--output-tokens', '1200', '--tasks', 'T-1'], io), 0)
  assert.equal(io.json().ref, 'refs/usage/h-0001')
})
