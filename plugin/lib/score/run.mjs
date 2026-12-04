import { existsSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { git, tryGit } from '../git.mjs'
import { readBriefs } from '../brief.mjs'
import { listRecords, readRecord } from '../records.mjs'
import { mergedIds } from '../state.mjs'
import { checkL0 } from './l0.mjs'
import { loadGates, runGate, parsePlaywright } from './gates.mjs'
import { compareScreen } from './visual.mjs'

const OUT = 'factory-out/screens'
const MOCKUPS = 'oracle/mockups'

// The full suite on main covers merged work only: T- tasks carrying a Task trailer reachable from sha.
export function mergedScope(cwd, sha) {
  const ids = [...mergedIds(cwd, sha)].filter((x) => /^T-\d+$/.test(x)).sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)))
  const briefs = readBriefs(cwd, sha).briefs.filter((b) => ids.includes(b.id))
  return { ids, screens: [...new Set(briefs.flatMap((b) => b.screens))] }
}

function previousMainL3(cwd, sha) {
  const parent = tryGit(cwd, ['rev-parse', `${sha}^`])
  if (!parent.ok) return null
  const rec = listRecords(cwd, 'scores', 'main').find((r) => r.parts[0] === parent.out)
  return rec ? readRecord(cwd, rec.ref, 'score-record.json').layers?.L3 ?? null : null
}

// One gate run per host. Score previews (`score run` without --write-ref) and real scores use the same
// host ports (gates.yaml), so they queue on this lock instead of colliding. A fixed path, not os.tmpdir():
// a scoring hook runs with a stripped environment, so TMPDIR differs between callers. FACTORY_SCORE_LOCK
// overrides it (tests, or hosts that score several repos at once).
const lockPath = () => process.env.FACTORY_SCORE_LOCK || '/tmp/factory-score.lock'
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
const lockHolder = (lock) => { try { return Number(readFileSync(`${lock}/pid`, 'utf8')) || 0 } catch { return 0 } }
const alive = (pid) => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
export function acquireScoreLock({ maxWaitMs = 90 * 60 * 1000, pollMs = 5000 } = {}) {
  const SCORE_LOCK = lockPath()
  const start = Date.now()
  for (;;) {
    try {
      mkdirSync(SCORE_LOCK)
      writeFileSync(`${SCORE_LOCK}/pid`, String(process.pid))
      break
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
      let holder = lockHolder(SCORE_LOCK)
      if (!holder) { sleepSync(Math.min(1000, pollMs)); holder = lockHolder(SCORE_LOCK) }          // holder may not have written its pid yet
      if (!holder || !alive(holder)) { rmSync(SCORE_LOCK, { recursive: true, force: true }); continue }
      if (Date.now() - start > maxWaitMs) throw new Error(`score lock ${SCORE_LOCK} held by pid ${holder} for over ${maxWaitMs / 60000} min`)
      sleepSync(pollMs)
    }
  }
  return () => { if (lockHolder(SCORE_LOCK) === process.pid) rmSync(SCORE_LOCK, { recursive: true, force: true }) }
}

export function scoreTask(cwd, { id, sha, bands, gates = loadGates(cwd) }) {
  const head = git(cwd, ['rev-parse', 'HEAD'])
  if (head !== sha) throw new Error(`working tree is at ${head}, not ${sha}`)
  const full = id === 'main'
  const brief = full ? null : readBriefs(cwd).briefs.find((b) => b.id === id) ?? null
  const heads = tryGit(cwd, ['for-each-ref', '--format=%(refname:strip=3)', `refs/remotes/origin/task/${id}-*`])
  const branch = !full && heads.ok && heads.out ? heads.out.split('\n')[0] : (tryGit(cwd, ['branch', '--show-current']).out || null)
  const layers = {}

  if (!full) layers.L0 = checkL0(cwd, { id, sha, branch, briefPath: brief?.path })

  const isCode = full || id.startsWith('T-')
  const release = isCode ? acquireScoreLock() : () => {}
  try {
    if (isCode && gates.unit) {
      const g = runGate(cwd, gates.unit)
      layers.L1 = { pass: g.exit === 0, cmd: g.cmd, exit: g.exit, stderr_tail: g.stderr }
    }

    const scope = full ? mergedScope(cwd, sha) : null
    const specs = full ? scope.ids.map((t) => `acceptance/${t}.spec.ts`) : [`acceptance/${id}.spec.ts`]
    const missing = specs.filter((f) => !existsSync(join(cwd, f)))
    if (isCode && !gates.e2e) {
      layers.L3 = { pass: false, reason: 'factory/gates.yaml has no e2e gate' }
    } else if (full && !scope.ids.length) {
      layers.L3 = { pass: true, total: 0, reason: 'no merged tasks' }
    } else if (isCode && missing.length) {
      layers.L3 = { pass: false, reason: `missing ${missing.join(', ')}` }
    } else if (isCode) {
      const up = gates.up ? runGate(cwd, gates.up) : { exit: 0 }
      const e2e = up.exit === 0 ? runGate(cwd, gates.e2e, { spec: specs.join(' ') }) : null
      if (gates.down) runGate(cwd, gates.down)
      layers.L3 = e2e
        ? { ...parsePlaywright(e2e.stdout), cmd: e2e.cmd, exit: e2e.exit }
        : { pass: false, reason: `up failed (exit ${up.exit})`, cmd: up.cmd }
      const mockDir = join(cwd, MOCKUPS)
      const screens = full ? scope.screens : brief?.screens ?? []
      if (screens.length) {
        const res = screens.map((screen) => compareScreen({ screen, actualDir: join(cwd, OUT), oracleDir: mockDir, thresholds: bands.thresholds }))
        layers.L4 = { pass: res.every((r) => r.pass), screens: res }
      }
    }

  } finally {
    release()
  }

  const rec = { task: id, sha, tree: git(cwd, ['rev-parse', `${sha}^{tree}`]), suite: full ? 'full' : 'task', layers }
  if (full && layers.L3) {
    const prev = previousMainL3(cwd, sha)
    const newly = (layers.L3.failed_files ?? []).filter((f) => prev && !(prev.failed_files ?? []).includes(f))
    const by = git(cwd, ['log', '-1', '--format=%(trailers:key=Task,valueonly)', sha]).trim()
    rec.regressions = newly.length && by ? [{ task: by, files: newly }] : []
  }
  const list = Object.values(layers)
  rec.pass = list.length > 0 && list.every((l) => l.pass)
  return rec
}

export function summarize(rec) {
  const bad = Object.entries(rec.layers).filter(([, l]) => !l.pass)
  if (!bad.length) return `pass (${Object.keys(rec.layers).join(', ')})`
  return bad.map(([k, l]) => `${k}: ${l.reason ?? (l.violations ?? l.screens?.flatMap((s) => s.reasons) ?? [`exit ${l.exit}`]).slice(0, 3).join('; ')}`).join(' | ')
}
