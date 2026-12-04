import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { scoreTask } from '../lib/score/run.mjs'
import { signRecord } from '../lib/score/sign.mjs'
import { parseBands } from '../lib/bands.mjs'
import { buildDue } from '../lib/plan.mjs'
import { makeRemote } from './helpers/gitfixture.mjs'
import { BRIEF } from './helpers/fixtures.mjs'

// Each test process scores under its own lock, never the host's real one.
process.env.FACTORY_SCORE_LOCK = join(tmpdir(), `df-score-lock-${process.pid}`)

const BANDS = readFileSync(new URL('../templates/repo/factory/bands.yaml', import.meta.url), 'utf8').replace('mode: ci', 'mode: local')
const PW = (expected) => JSON.stringify({ stats: { expected, unexpected: 0, flaky: 0, skipped: 0 }, suites: [] })
const GATES = `unit: "true"\ne2e: |-\n  printf '%s' '${PW(1)}' # SPECS={spec}\n`

// main with briefs T-1 (screens [login]) and T-2 (screens [other]), both specs, both mockups.
function mainRepo() {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('factory/bands.yaml', BANDS)
  a.write('factory/gates.yaml', GATES)
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1'))
  a.write('tasks/P01-auth/T-2-other.md', BRIEF('T-2').replace('screens: [login]', 'screens: [other]'))
  a.write('acceptance/T-1.spec.ts', '// spec 1')
  a.write('acceptance/T-2.spec.ts', '// spec 2')
  a.write('oracle/mockups/login.png', 'png')
  a.write('oracle/mockups/login.json', '{}')
  a.write('oracle/mockups/other.png', 'png')
  a.write('oracle/mockups/other.json', '{}')
  a.commit('seed')
  a.push()
  return a
}

test('main full suite with no merged task: L3 passes with total 0, no L4', () => {
  const a = mainRepo()
  const sha = a.git(['rev-parse', 'HEAD'])
  const rec = scoreTask(a.dir, { id: 'main', sha, bands: parseBands(BANDS) })
  assert.deepEqual(rec.layers.L3, { pass: true, total: 0, reason: 'no merged tasks' })
  assert.equal(rec.layers.L4, undefined)
  assert.equal(rec.pass, true)
})

test('main full suite runs e2e and L4 only for merged tasks', () => {
  const a = mainRepo()
  a.write('apps/web/login.ts', 'x')
  const sha = a.commit('Login\n\nTask: T-1')
  const rec = scoreTask(a.dir, { id: 'main', sha, bands: parseBands(BANDS) })
  assert.match(rec.layers.L3.cmd, /SPECS=acceptance\/T-1\.spec\.ts$/)
  assert.doesNotMatch(rec.layers.L3.cmd, /T-2/)
  assert.deepEqual(rec.layers.L4.screens.map((s) => s.screen), ['login'])
})

test('main with two merged tasks passes both specs space-separated', () => {
  const a = mainRepo()
  a.commit('Login\n\nTask: T-1')
  const sha = a.commit('Other\n\nTask: T-2')
  const rec = scoreTask(a.dir, { id: 'main', sha, bands: parseBands(BANDS) })
  assert.match(rec.layers.L3.cmd, /SPECS=acceptance\/T-1\.spec\.ts acceptance\/T-2\.spec\.ts$/)
  assert.deepEqual(rec.layers.L4.screens.map((s) => s.screen).sort(), ['login', 'other'])
})

test('score sign on main recomputes L4 only for merged briefs', () => {
  const a = mainRepo()
  const sha = a.commit('Login\n\nTask: T-1')
  const screens = join(a.dir, 'shots')
  mkdirSync(screens)
  const record = { task: 'main', sha, suite: 'full', pass: true, layers: { L1: { pass: true }, L3: { pass: true } } }
  const out = signRecord(a.dir, { record, sha, task: 'main', screensDir: screens, bands: parseBands(BANDS) })
  assert.deepEqual(out.layers.L4.screens.map((s) => s.screen), ['login'])
})

test('buildDue numbers versions by existing tags, not completed phases', () => {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('factory/bands.yaml', BANDS)
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1'))
  a.write('tasks/P02-billing/T-2-pay.md', BRIEF('T-2'))
  a.commit('seed')
  a.commit('Login\n\nTask: T-1')
  a.commit('Pay\n\nTask: T-2')
  a.push()
  a.git(['fetch', '-q', 'origin'])
  // two phases complete, no tags yet: the first build is v0.1.0
  assert.deepEqual(buildDue(a.dir), { due: true, version: 'v0.1.0' })
  a.git(['tag', 'v0.1.0'])
  assert.deepEqual(buildDue(a.dir), { due: true, version: 'v0.2.0' })
  a.git(['tag', 'v0.2.0'])
  assert.deepEqual(buildDue(a.dir), { due: false })
})
