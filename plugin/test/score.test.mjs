import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { checkL0, kindOf } from '../lib/score/l0.mjs'
import { parsePlaywright } from '../lib/score/gates.mjs'
import { scoreTask } from '../lib/score/run.mjs'
import { parseBands } from '../lib/bands.mjs'
import { run } from '../lib/cli.mjs'
import { captureIO } from './helpers/io.mjs'
import { makeRemote } from './helpers/gitfixture.mjs'
import { BRIEF } from './helpers/fixtures.mjs'

// Each test process scores under its own lock, never the host's real one.
process.env.FACTORY_SCORE_LOCK = join(tmpdir(), `df-score-lock-${process.pid}`)

const BANDS = readFileSync(new URL('../templates/repo/factory/bands.yaml', import.meta.url), 'utf8').replace('mode: ci', 'mode: local')
const PW = (expected, unexpected, file = 'acceptance/T-1.spec.ts') => JSON.stringify({
  stats: { expected, unexpected, flaky: 0, skipped: 0 },
  suites: [{ file, specs: [{ ok: unexpected === 0 }], suites: [] }],
})

function repo(gates = '') {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('factory/bands.yaml', BANDS)
  if (gates) a.write('factory/gates.yaml', gates)
  a.write('.gitignore', 'factory-out/\n')
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1').replace('screens: [login]', 'screens: []'))
  a.write('acceptance/T-1.spec.ts', '// spec')
  a.commit('seed')
  a.push()
  a.git(['checkout', '-q', '-b', 'task/T-1-login'])
  return a
}

test('kindOf', () => {
  assert.equal(kindOf('T-1', 'task/T-1-x'), 'task')
  assert.equal(kindOf('A-2', 'task/A-2-design'), 'design')
  assert.equal(kindOf('A-3', 'task/A-3-acc-T-1'), 'acceptance')
})

test('L0: task may not touch acceptance, protected paths or ignored files', () => {
  const a = repo()
  a.write('apps/web/login.ts', 'ok')
  a.write('acceptance/T-1.spec.ts', '// weakened')
  a.write('factory/bands.yaml', BANDS + '\n# tweak\n')
  a.git(['add', '-A'])
  a.write('factory-out/x.txt', 'x')
  a.git(['add', '-f', 'factory-out/x.txt'])
  a.git(['commit', '-q', '-m', 'T-1: work'])
  const sha = a.git(['rev-parse', 'HEAD'])
  const r = checkL0(a.dir, { id: 'T-1', sha, branch: 'task/T-1-login', briefPath: 'tasks/P01-auth/T-1-login.md' })
  assert.equal(r.pass, false)
  const v = r.violations.join('\n')
  assert.match(v, /acceptance\/T-1.spec.ts: not writable by task work/)
  assert.match(v, /factory\/bands.yaml: protected path/)
  assert.match(v, /factory-out\/x.txt: tracked file matches .gitignore/)
  assert.doesNotMatch(v, /apps\/web\/login.ts/)
})

test('L0: acceptance work may only touch acceptance/**', () => {
  const a = repo()
  a.write('acceptance/T-1.spec.ts', '// real spec')
  a.write('apps/web/x.ts', 'nope')
  const sha = a.commit('A-3: acceptance')
  const r = checkL0(a.dir, { id: 'A-3', sha, branch: 'task/A-3-acc-T-1' })
  assert.deepEqual(r.violations, ['apps/web/x.ts: outside acceptance scope'])
})

test('parsePlaywright: zero tests fails; failed files collected', () => {
  assert.equal(parsePlaywright(PW(0, 0)).reason, 'ran 0 tests')
  assert.equal(parsePlaywright(PW(0, 0)).pass, false)
  const r = parsePlaywright('noise before\n' + PW(3, 1))
  assert.deepEqual([r.pass, r.total, r.failed_files], [false, 4, ['acceptance/T-1.spec.ts']])
  assert.equal(parsePlaywright('not json').pass, false)
})

test('scoreTask runs gates from origin/main and records layers', () => {
  const gates = `unit: "true"\ne2e: |-\n  printf '%s' '${PW(2, 0)}'\n`
  const a = repo(gates)
  a.write('apps/web/login.ts', 'ok')
  const sha = a.commit('T-1: work')
  const rec = scoreTask(a.dir, { id: 'T-1', sha, bands: parseBands(BANDS) })
  assert.equal(rec.pass, true)
  assert.deepEqual(Object.keys(rec.layers), ['L0', 'L1', 'L3'])
  assert.equal(rec.layers.L3.total, 2)
})

test('missing e2e gate fails a T task (no code ships untested)', () => {
  const a = repo('unit: "true"\n')
  a.write('apps/web/login.ts', 'ok')
  const sha = a.commit('T-1: work')
  const rec = scoreTask(a.dir, { id: 'T-1', sha, bands: parseBands(BANDS) })
  assert.equal(rec.pass, false)
  assert.equal(rec.layers.L3.reason, 'factory/gates.yaml has no e2e gate')
})

test('score run --write-ref then status finds it', async () => {
  const a = repo(`unit: "true"\ne2e: |-\n  printf '%s' '${PW(1, 0)}'\n`)
  a.write('apps/web/login.ts', 'ok')
  const sha = a.commit('T-1: work')
  const io = captureIO(a.dir)
  assert.equal(await run(['score', 'run', 'T-1', '--sha', sha, '--write-ref'], io), 0)
  const io2 = captureIO(a.dir)
  assert.equal(await run(['score', 'status', 'T-1', '--sha', sha, '--wait', '0'], io2), 0)
  assert.deepEqual([io2.json().found, io2.json().pass], [true, true])
  const io3 = captureIO(a.dir)
  assert.equal(await run(['score', 'status', 'T-1', '--sha', 'deadbeef', '--wait', '0'], io3), 1)
  assert.equal(io3.json().found, false)
})

test('missing e2e gate fails the full suite on main', () => {
  const a = repo('unit: "true"\n')
  a.git(['checkout', '-q', 'main'])
  const sha = a.git(['rev-parse', 'HEAD'])
  const rec = scoreTask(a.dir, { id: 'main', sha, bands: parseBands(BANDS) })
  assert.equal(rec.pass, false)
  assert.equal(rec.layers.L3.reason, 'factory/gates.yaml has no e2e gate')
})

test('L4: missing captured screenshot fails with a readable reason, no throw', () => {
  const a = repo(`unit: "true"\ne2e: |-\n  printf '%s' '${PW(1, 0)}'\n`)
  a.git(['checkout', '-q', 'main'])
  a.write('oracle/mockups/login.png', 'png')
  a.write('oracle/mockups/login.json', '{}')
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1'))
  a.commit('oracle')
  a.push()
  a.git(['checkout', '-q', 'task/T-1-login'])
  a.git(['merge', '-q', '--ff-only', 'main'])
  a.write('apps/web/login.ts', 'ok')
  const sha = a.commit('T-1: work')
  const rec = scoreTask(a.dir, { id: 'T-1', sha, bands: parseBands(BANDS) })
  assert.equal(rec.pass, false)
  assert.equal(rec.layers.L3.pass, true)
  assert.match(rec.layers.L4.screens[0].reasons[0], /^missing /)
})

test('L0: renaming a protected file out of its path is still a protected-path violation', () => {
  const a = repo()
  mkdirSync(join(a.dir, 'apps'), { recursive: true })
  a.git(['mv', 'factory/bands.yaml', 'apps/bands.yaml'])
  const sha = a.commit('T-1: move bands')
  const r = checkL0(a.dir, { id: 'T-1', sha, branch: 'task/T-1-login', briefPath: 'tasks/P01-auth/T-1-login.md' })
  assert.equal(r.pass, false)
  assert.match(r.violations.join('\n'), /factory\/bands.yaml: protected path/)
})

function signSetup() {
  const a = repo(`unit: "true"\ne2e: |-\n  printf '%s' '${PW(1, 0)}'\n`)
  a.git(['checkout', '-q', 'main'])
  a.write('oracle/mockups/login.png', 'png')
  a.write('oracle/mockups/login.json', '{}')
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1'))
  a.commit('oracle')
  a.push()
  a.git(['checkout', '-q', 'task/T-1-login'])
  a.git(['merge', '-q', '--ff-only', 'main'])
  return a
}
const forged = (task, sha) => ({ task, sha, suite: 'task', pass: true, layers: { L0: { pass: true }, L1: { pass: true }, L3: { pass: true }, L4: { pass: true } } })
const signArgs = (f, sha, task, screens) => ['score', 'sign', '--record', f, '--sha', sha, '--task', task, ...(screens ? ['--screens', screens] : [])]

test('score sign rejects sha/task mismatch and bad task ids', async () => {
  const a = signSetup()
  a.write('apps/web/login.ts', 'ok')
  const sha = a.commit('T-1: work')
  const f = join(a.dir, 'rec.json')
  writeFileSync(f, JSON.stringify(forged('T-1', sha)))
  for (const [s, t] of [['deadbeef', 'T-1'], [sha, 'T-2'], [sha, '../x']]) {
    const io = captureIO(a.dir)
    assert.equal(await run(signArgs(f, s, t), io), 1)
    assert.equal(io.json().signed, false)
  }
})

test('score sign overrides a forged passing L0 and recomputes L4 from screens', async () => {
  const a = signSetup()
  a.write('acceptance/T-1.spec.ts', '// weakened')
  const sha = a.commit('T-1: work')
  const f = join(a.dir, 'rec.json')
  writeFileSync(f, JSON.stringify(forged('T-1', sha)))
  const empty = join(a.dir, 'screens')
  mkdirSync(empty)
  const io = captureIO(a.dir)
  assert.equal(await run(signArgs(f, sha, 'T-1', empty), io), 1)
  const rec = io.json()
  assert.equal(rec.layers.L0.pass, false)
  assert.match(rec.layers.L0.violations.join('\n'), /acceptance\/T-1.spec.ts/)
  assert.equal(rec.layers.L4.pass, false)
  assert.match(rec.layers.L4.screens[0].reasons[0], /^missing /)
  assert.equal(rec.layers.L3.trust, 'sandbox')
  assert.equal(rec.layers.L4.trust, 'sandbox')
  assert.equal(rec.pass, false)
  const ref = a.git(['rev-parse', '--verify', `refs/scores/T-1/${sha}`])
  assert.ok(ref)
})

test('score run --out writes the record file and no ref', async () => {
  const a = repo(`unit: "true"\ne2e: |-\n  printf '%s' '${PW(1, 0)}'\n`)
  a.write('apps/web/login.ts', 'ok')
  const sha = a.commit('T-1: work')
  const io = captureIO(a.dir)
  assert.equal(await run(['score', 'run', 'T-1', '--sha', sha, '--out', 'factory-out/score-record.json'], io), 0)
  assert.equal(JSON.parse(readFileSync(join(a.dir, 'factory-out/score-record.json'), 'utf8')).sha, sha)
  assert.throws(() => a.git(['rev-parse', '--verify', '-q', `refs/scores/T-1/${sha}`]))
})
