import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { landMerge, buildTag } from '../lib/land.mjs'
import { writeRecordRef } from '../lib/records.mjs'
import { patchId } from '../lib/patch.mjs'
import { fetchAll, tryGit } from '../lib/git.mjs'
import { makeRemote } from './helpers/gitfixture.mjs'
import { BRIEF } from './helpers/fixtures.mjs'

const BANDS = readFileSync(new URL('../templates/repo/factory/bands.yaml', import.meta.url), 'utf8').replace('mode: ci', 'mode: local')

function setup() {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('factory/bands.yaml', BANDS)
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1'))
  a.commit('seed')
  a.push()
  a.git(['checkout', '-q', '-b', 'task/T-1-login'])
  a.write('apps/web/login.ts', 'export const login = 1\n')
  const tip = a.commit('T-1: login')
  a.git(['push', '-q', 'origin', 'task/T-1-login'])
  return { r, a, tip }
}

const grade = (a, sha, verdict = 'SHIP') => {
  const base = a.git(['merge-base', sha, 'origin/main'])
  writeRecordRef(a.dir, `refs/grades/T-1/${sha}/1`, 'grade-record.json', { verdict, patch_id: patchId(a.dir, base, sha) })
}
const score = (a, sha, pass = true) => writeRecordRef(a.dir, `refs/scores/T-1/${sha}`, 'score-record.json', { pass })

test('not ready without score and SHIP grade', () => {
  const { a, tip } = setup()
  assert.equal(landMerge(a.dir, 'T-1').result, 'not-ready')
  score(a, tip)
  assert.match(landMerge(a.dir, 'T-1').reason, /needs 1 SHIP grade/)
})

test('merges with trailer, deletes branch, releases claim', () => {
  const { a, tip } = setup()
  score(a, tip)
  grade(a, tip)
  const res = landMerge(a.dir, 'T-1')
  assert.equal(res.result, 'merged')
  fetchAll(a.dir)
  assert.match(a.git(['log', '-1', '--format=%B', 'origin/main']), /Task: T-1/)
  assert.ok(!tryGit(a.dir, ['ls-remote', '--exit-code', 'origin', 'refs/heads/task/T-1-login']).ok)
})

test('grade survives a clean rebase; a changed patch needs a new grade', () => {
  const { r, a, tip } = setup()
  grade(a, tip)
  const b = r.clone('b')
  b.write('README.md', 'other work')
  b.commit('Other\n\nTask: T-9')
  b.push()
  assert.equal(landMerge(a.dir, 'T-1').result, 'needs-rebase')
  a.git(['rebase', '-q', 'origin/main'])
  const rebased = a.git(['rev-parse', 'HEAD'])
  a.git(['push', '-q', '--force-with-lease', 'origin', 'task/T-1-login'])
  score(a, rebased)
  assert.equal(landMerge(a.dir, 'T-1').result, 'merged')
})

test('buildTag needs a passing full-suite score for main', () => {
  const { a } = setup()
  fetchAll(a.dir)
  const main = a.git(['rev-parse', 'origin/main'])
  assert.equal(buildTag(a.dir, 'v0.1.0').result, 'not-ready')
  writeRecordRef(a.dir, `refs/scores/main/${main}`, 'score-record.json', { pass: true, suite: 'full' })
  const res = buildTag(a.dir, 'v0.1.0')
  assert.equal(res.result, 'tagged')
  assert.ok(tryGit(a.dir, ['ls-remote', '--exit-code', 'origin', 'refs/tags/v0.1.0']).ok)
  assert.equal(buildTag(a.dir, 'v0.1.0').result, 'not-ready')
})

test('refuses a patch touching protected paths even with score and SHIP grade', () => {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('factory/bands.yaml', BANDS)
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1'))
  a.commit('seed')
  a.push()
  a.git(['checkout', '-q', '-b', 'task/T-1-login'])
  a.write('factory/bands.yaml', BANDS + '\n# loosened\n')
  const tip = a.commit('T-1: edit bands')
  a.git(['push', '-q', 'origin', 'task/T-1-login'])
  score(a, tip)
  grade(a, tip)
  const res = landMerge(a.dir, 'T-1')
  assert.equal(res.result, 'not-ready')
  assert.match(res.reason, /touches protected paths: factory\/bands\.yaml/)
  fetchAll(a.dir)
  assert.ok(!/Task: T-1/.test(a.git(['log', '-1', '--format=%B', 'origin/main'])))
})

test('T- task without a brief on main is not ready', () => {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('factory/bands.yaml', BANDS)
  a.commit('seed')
  a.push()
  a.git(['checkout', '-q', '-b', 'task/T-1-login'])
  a.write('apps/web/login.ts', 'x\n')
  const tip = a.commit('T-1: login')
  a.git(['push', '-q', 'origin', 'task/T-1-login'])
  score(a, tip)
  grade(a, tip)
  const res = landMerge(a.dir, 'T-1')
  assert.equal(res.result, 'not-ready')
  assert.match(res.reason, /brief not found for T-1/)
})

test('buildTag refuses a passing score that is not a full-suite score', () => {
  const { a } = setup()
  fetchAll(a.dir)
  const main = a.git(['rev-parse', 'origin/main'])
  writeRecordRef(a.dir, `refs/scores/main/${main}`, 'score-record.json', { pass: true, suite: 'task' })
  const res = buildTag(a.dir, 'v0.2.0')
  assert.equal(res.result, 'not-ready')
  assert.match(res.reason, /not a full-suite/)
})

test('score.pass must be exactly true', () => {
  const { a, tip } = setup()
  writeRecordRef(a.dir, `refs/scores/T-1/${tip}`, 'score-record.json', { pass: 'yes' })
  grade(a, tip)
  assert.match(landMerge(a.dir, 'T-1').reason, /score failed/)
})

test('refuses a task that renames a protected file out of its path', () => {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('factory/bands.yaml', BANDS)
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1'))
  a.commit('seed')
  a.push()
  a.git(['checkout', '-q', '-b', 'task/T-1-login'])
  mkdirSync(join(a.dir, 'apps'), { recursive: true })
  a.git(['mv', 'factory/bands.yaml', 'apps/bands.yaml'])
  const tip = a.commit('T-1: move bands')
  a.git(['push', '-q', 'origin', 'task/T-1-login'])
  score(a, tip)
  grade(a, tip)
  const res = landMerge(a.dir, 'T-1')
  assert.equal(res.result, 'not-ready')
  assert.match(res.reason, /touches protected paths: factory\/bands\.yaml/)
})
