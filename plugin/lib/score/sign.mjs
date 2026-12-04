import { join } from 'node:path'
import { tryGit } from '../git.mjs'
import { readBriefs } from '../brief.mjs'
import { checkL0 } from './l0.mjs'
import { compareScreen } from './visual.mjs'
import { mergedScope } from './run.mjs'

const TASK_ID = /^(T|A)-\d+$|^main$/

// Re-derive everything an untrusted (sandbox-produced) record could forge: L0 and L4 are recomputed here
// from the commit and the uploaded screenshots; L1/L3 are carried over but marked as sandbox-trusted only.
export function signRecord(cwd, { record, sha, task, screensDir, bands }) {
  if (!TASK_ID.test(task ?? '')) throw new Error(`invalid task id ${task}`)
  if (record?.sha !== sha) throw new Error(`record sha ${record?.sha} != ${sha}`)
  if (record?.task !== task) throw new Error(`record task ${record?.task} != ${task}`)
  if (!tryGit(cwd, ['cat-file', '-e', `${sha}^{commit}`]).ok) {
    const f = tryGit(cwd, ['fetch', '-q', 'origin', sha])
    if (!f.ok) throw new Error(`cannot fetch ${sha}: ${f.out.trim()}`)
  }
  const full = task === 'main'
  const isCode = full || task.startsWith('T-')
  const brief = full ? null : readBriefs(cwd).briefs.find((b) => b.id === task) ?? null
  const layers = {}

  if (!full) {
    const heads = tryGit(cwd, ['for-each-ref', '--format=%(refname:strip=3)', `refs/remotes/origin/task/${task}-*`])
    const branch = heads.ok && heads.out ? heads.out.split('\n')[0] : null
    layers.L0 = checkL0(cwd, { id: task, sha, branch, briefPath: brief?.path })
  }

  for (const k of ['L1', 'L3']) if (record.layers?.[k]) layers[k] = { ...record.layers[k], trust: 'sandbox' }
  if (isCode && !layers.L3) layers.L3 = { pass: false, reason: 'record has no L3', trust: 'sandbox' }

  if (isCode) {
    const mockDir = join(cwd, 'oracle', 'mockups')
    const screens = full ? mergedScope(cwd, sha).screens : brief?.screens ?? []
    if (screens.length) {
      const res = screens.map((screen) => compareScreen({ screen, actualDir: screensDir ?? join(cwd, 'factory-out', 'screens'), oracleDir: mockDir, thresholds: bands.thresholds }))
      layers.L4 = { pass: res.every((r) => r.pass), screens: res, trust: 'sandbox' }
    }
  }

  const out = { task, sha, tree: tryGit(cwd, ['rev-parse', `${sha}^{tree}`]).out, suite: full ? 'full' : 'task', layers }
  if (full) out.regressions = record.regressions ?? []
  out.pass = Object.values(layers).length > 0 && Object.values(layers).every((l) => l.pass)
  return out
}
