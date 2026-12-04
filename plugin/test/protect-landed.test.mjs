import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkLanded } from '../lib/protect.mjs'
import { landMerge } from '../lib/land.mjs'
import { writeRecordRef } from '../lib/records.mjs'
import { patchId } from '../lib/patch.mjs'
import { git, fetchAll, tryGit } from '../lib/git.mjs'
import { main as protectMain } from '../lib/cmd/protect.mjs'
import { captureIO } from './helpers/io.mjs'
import { makeRemote } from './helpers/gitfixture.mjs'
import { BRIEF } from './helpers/fixtures.mjs'

const BANDS = readFileSync(new URL('../templates/repo/factory/bands.yaml', import.meta.url), 'utf8').replace('mode: ci', 'mode: local')

const keygen = (root, name) => {
  const key = join(root, name)
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key, '-C', name])
  return key
}

function setup() {
  const r = makeRemote()
  const a = r.clone('a')
  const op = keygen(r.root, 'operator')
  const ci = keygen(r.root, 'ci')
  const signers = join(r.root, 'allowed_signers')
  const line = (p, k) => `${p} namespaces="git" ${readFileSync(k + '.pub', 'utf8')}`
  writeFileSync(signers, line('operator', op) + line('ci', ci))
  a.git(['config', 'gpg.format', 'ssh'])
  a.git(['config', 'user.signingkey', ci])
  a.write('factory/bands.yaml', BANDS)
  a.write('factory/allowed_signers', readFileSync(signers, 'utf8'))
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1'))
  const base = a.commit('seed')
  a.push()
  return { r, a, op, ci, signers, base }
}

function landT1(a) {
  a.git(['checkout', '-q', '-b', 'task/T-1-login'])
  a.write('apps/web/login.ts', 'export const login = 1\n')
  const tip = a.commit('T-1: login')
  a.git(['push', '-q', 'origin', 'task/T-1-login'])
  writeRecordRef(a.dir, `refs/scores/T-1/${tip}`, 'score-record.json', { pass: true }, { sign: true })
  const mb = a.git(['merge-base', tip, 'origin/main'])
  writeRecordRef(a.dir, `refs/grades/T-1/${tip}/1`, 'grade-record.json', { verdict: 'SHIP', patch_id: patchId(a.dir, mb, tip) })
  const res = landMerge(a.dir, 'T-1')
  assert.equal(res.result, 'merged')
  a.git(['checkout', '-q', 'main'])
  a.git(['reset', '-q', '--hard', 'origin/main'])
  return res.sha
}

test('operator-signed commit is ok', () => {
  const { a, op, signers, base } = setup()
  a.write('docs/x.md', 'x')
  a.git(['add', '-A'])
  a.git(['-c', `user.signingkey=${op}`, 'commit', '-q', '-S', '-m', 'operator edit'])
  const head = a.git(['rev-parse', 'HEAD'])
  const res = checkLanded(a.dir, base, head, signers)
  assert.deepEqual([res.ok, res.checked, res.violations], [true, 1, []])
})

test('a land-produced commit with a CI-signed passing score and a SHIP grade is ok', () => {
  const { a, signers, base } = setup()
  const landed = landT1(a)
  const res = checkLanded(a.dir, base, landed, signers)
  assert.deepEqual(res.violations, [])
  assert.equal(res.ok, true)
})

test('a Task trailer without a score is a violation', () => {
  const { a, signers, base } = setup()
  a.write('apps/web/evil.ts', 'x')
  const bad = a.commit('Evil\n\nTask: T-1')
  const res = checkLanded(a.dir, base, bad, signers)
  assert.equal(res.ok, false)
  assert.equal(res.violations[0].sha, bad)
  assert.match(res.violations[0].reason, /no CI-signed passing score/)
})

test('an unsigned commit without a Task trailer is a violation', () => {
  const { a, signers, base } = setup()
  a.write('apps/web/evil.ts', 'x')
  const bad = a.commit('direct push')
  const res = checkLanded(a.dir, base, bad, signers)
  assert.equal(res.ok, false)
  assert.match(res.violations[0].reason, /not operator-signed and no Task trailer/)
})

function squashWith(a, { scoreKey, patch }) {
  a.git(['checkout', '-q', '-b', 'task/T-1-login'])
  a.write('apps/web/login.ts', 'export const login = 1\n')
  const tip = a.commit('T-1: login')
  a.git(['push', '-q', 'origin', 'task/T-1-login'])
  a.git(['config', 'user.signingkey', scoreKey])
  writeRecordRef(a.dir, `refs/scores/T-1/${tip}`, 'score-record.json', { pass: true }, { sign: true })
  const mb = a.git(['merge-base', tip, 'origin/main'])
  writeRecordRef(a.dir, `refs/grades/T-1/${tip}/1`, 'grade-record.json', { verdict: 'SHIP', patch_id: patch ?? patchId(a.dir, mb, tip) })
  a.git(['checkout', '-q', 'main'])
  a.git(['merge', '-q', '--squash', tip])
  a.git(['commit', '-q', '-m', 'Login\n\nTask: T-1'])
  return a.git(['rev-parse', 'HEAD'])
}

test('a score signed by a non-ci key is a violation', () => {
  const { a, op, signers, base } = setup()
  const head = squashWith(a, { scoreKey: op })
  const res = checkLanded(a.dir, base, head, signers)
  assert.equal(res.ok, false)
  assert.match(res.violations[0].reason, /no CI-signed passing score/)
})

test('a SHIP grade for a different patch is a violation', () => {
  const { a, ci, signers, base } = setup()
  const head = squashWith(a, { scoreKey: ci, patch: 'deadbeef' })
  const res = checkLanded(a.dir, base, head, signers)
  assert.equal(res.ok, false)
  assert.match(res.violations[0].reason, /no SHIP grade for this patch/)
})

test('CLI: protect landed exits 1 on violations and reads signers at base', async () => {
  const { a, base } = setup()
  const landed = landT1(a)
  fetchAll(a.dir)
  const ok = captureIO(a.dir)
  assert.equal(await protectMain(['landed', '--base', base, '--head', landed], ok), 0)
  assert.equal(ok.json().ok, true)
  a.write('apps/web/evil.ts', 'x')
  const bad = a.commit('direct push')
  const io = captureIO(a.dir)
  assert.equal(await protectMain(['landed', '--base', base, '--head', bad], io), 1)
  assert.equal(io.json().violations.length, 1)
})

test('a fresh clone without the deleted task tip still verifies via the signed record tree', () => {
  const { r, a, signers, base } = setup()
  a.git(['checkout', '-q', '-b', 'task/T-1-login'])
  a.write('apps/web/login.ts', 'export const login = 1\n')
  const tip = a.commit('T-1: login')
  a.git(['push', '-q', 'origin', 'task/T-1-login'])
  const tree = a.git(['rev-parse', `${tip}^{tree}`])
  writeRecordRef(a.dir, `refs/scores/T-1/${tip}`, 'score-record.json', { task: 'T-1', sha: tip, tree, pass: true }, { sign: true })
  const mb = a.git(['merge-base', tip, 'origin/main'])
  writeRecordRef(a.dir, `refs/grades/T-1/${tip}/1`, 'grade-record.json', { verdict: 'SHIP', patch_id: patchId(a.dir, mb, tip) })
  const landed = landMerge(a.dir, 'T-1').sha
  // --no-local: a local clone would hardlink every object, including the deleted tip
  const fresh = join(r.root, 'fresh')
  git(r.root, ['clone', '-q', '--no-local', r.remote, fresh])
  const c = { dir: fresh }
  git(fresh, ['fetch', '-q', 'origin', '+refs/scores/*:refs/scores/*', '+refs/grades/*:refs/grades/*'])
  assert.equal(tryGit(c.dir, ['cat-file', '-e', `${tip}^{commit}`]).ok, false, 'tip must be absent in the fresh clone')
  const res = checkLanded(c.dir, base, landed, signers)
  assert.deepEqual(res.violations, [])
})

test('signRecord stamps the commit tree on the record', async () => {
  const { signRecord } = await import('../lib/score/sign.mjs')
  const { parseBands } = await import('../lib/bands.mjs')
  const { a } = setup()
  a.write('apps/web/x.ts', 'x')
  const sha = a.commit('A-1: design')
  const out = signRecord(a.dir, { record: { task: 'A-1', sha, layers: {} }, sha, task: 'A-1', bands: parseBands(BANDS) })
  assert.equal(out.tree, a.git(['rev-parse', `${sha}^{tree}`]))
})
