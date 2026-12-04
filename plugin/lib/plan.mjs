import { tryGit, fetchAll } from './git.mjs'
import { globsOverlap, matchesAny } from './glob.mjs'
import { loadBands } from './bands.mjs'
import { deriveState, mergedIds } from './state.mjs'
import { takeClaim, takeoverClaim, mintInstance } from './claim.mjs'
import { branchFor, readBriefs, lsTree } from './brief.mjs'
import { listRecords, readRecord } from './records.mjs'

const view = (b) => ({ stages: b.stages, rework: b.rework, thresholds: b.thresholds })

function remoteBranches(cwd) {
  const r = tryGit(cwd, ['for-each-ref', '--format=%(refname:strip=3)', 'refs/remotes/origin/'])
  return r.ok && r.out ? r.out.split('\n').filter((n) => n !== 'HEAD') : []
}

export function selectLanes(tasks, { lanes, overlapMax, caps }) {
  const inFlight = tasks.filter((t) => t.state === 'claimed' || t.state === 'in-progress')
  const slots = Math.max(0, lanes - inFlight.length)
  const candidates = tasks
    .filter((t) => t.kind === 'task' && (t.state === 'claimable' || t.state === 'stale-claim'))
    .filter((t) => t.blockers.length === 0 && t.requires.every((r) => caps.includes(r)))
    .sort((a, b) => a.path.localeCompare(b.path))
  const picked = []
  for (const t of candidates) {
    if (picked.length >= slots) break
    const busy = [...inFlight, ...picked]
    const shared = busy.reduce((n, o) => n + t.files.filter((f) => o.files.some((g) => globsOverlap(f, g))).length, 0)
    if (shared > overlapMax) continue
    picked.push(t)
  }
  return picked
}

export function needsRefresh(cwd, task) {
  if (!task.architected_against) return false
  const r = tryGit(cwd, ['diff', '-z', '--name-only', task.architected_against, 'origin/main'])
  if (!r.ok) return true
  const changed = r.out.split('\0').filter(Boolean)
  const globs = [...task.files, ...task.decisions.map((d) => `docs/adr/${d}-*`)]
  return changed.some((p) => matchesAny(p, globs))
}

export function shipPlan(cwd, { caps, instance = mintInstance() }) {
  fetchAll(cwd)
  const bands = loadBands({ cwd })
  const { tasks } = deriveState({ cwd, staleAfterHours: bands.claims.stale_after_hours })
  const lanes = []
  for (const t of selectLanes(tasks, { lanes: bands.lanes, overlapMax: bands.claims.overlap_files_max, caps })) {
    const r = t.state === 'stale-claim' ? takeoverClaim(cwd, t.id, t.claim.sha, instance) : takeClaim(cwd, t.id, instance)
    if (r.result !== 'claimed') continue
    lanes.push({ id: t.id, title: t.title, path: t.path, branch: branchFor(t), risk: t.risk, refresh: needsRefresh(cwd, t) })
  }
  const unmet = tasks
    .filter((t) => t.kind === 'task' && (t.state === 'claimable' || t.state === 'stale-claim') && t.blockers.length === 0)
    .map((t) => ({ id: t.id, missing: t.requires.filter((r) => !caps.includes(r)) }))
    .filter((u) => u.missing.length)
  return { instance, ...view(bands), lanes, unmet }
}

export function buildDue(cwd) {
  const { tasks } = deriveState({ cwd })
  const phases = new Map()
  for (const t of tasks.filter((x) => x.kind === 'task')) {
    const p = t.path.split('/')[1]
    phases.set(p, [...(phases.get(p) ?? []), t])
  }
  const complete = [...phases.values()].filter((v) => v.every((t) => t.state === 'merged')).length
  const r = tryGit(cwd, ['tag', '-l', 'v0.*.0'])
  const tags = r.ok && r.out ? r.out.split('\n').length : 0
  return complete > tags ? { due: true, version: `v0.${tags + 1}.0` } : { due: false }
}

export function landPlan(cwd) {
  fetchAll(cwd)
  const bands = loadBands({ cwd })
  const merged = mergedIds(cwd, 'origin/main')
  const ready = []
  for (const name of remoteBranches(cwd)) {
    const id = name.match(/^task\/((?:T|A)-\d+)-/)?.[1]
    if (!id || merged.has(id)) continue
    const shipped = listRecords(cwd, 'grades', id).some((r) => readRecord(cwd, r.ref, 'grade-record.json').verdict === 'SHIP')
    if (!shipped) continue
    const claimDate = Number(tryGit(cwd, ['log', '-1', '--format=%ct', `origin/claim/${id}`]).out || 0)
    ready.push({ id, branch: name, claimDate })
  }
  ready.sort((a, b) => a.claimDate - b.claimDate)
  return { ...view(bands), ready: ready.slice(0, bands.land.batch).map(({ id, branch }) => ({ id, branch })), build: buildDue(cwd) }
}

function nextArchitectNumber(cwd, branches) {
  const seen = [...branches, ...mergedIds(cwd, 'origin/main')]
    .map((s) => Number(s.match(/A-(\d+)/)?.[1] ?? 0))
  return Math.max(0, ...seen) + 1
}

export function architectPlan(cwd, { instance = mintInstance() } = {}) {
  fetchAll(cwd)
  const bands = loadBands({ cwd })
  const { tasks } = deriveState({ cwd, staleAfterHours: bands.claims.stale_after_hours })
  const branches = remoteBranches(cwd)
  let next = nextArchitectNumber(cwd, branches)
  const take = (suffix) => {
    for (let guard = 0; guard < 1000; guard++) {
      const id = `A-${next++}`
      if (takeClaim(cwd, id, instance).result === 'claimed') {
        tryGit(cwd, ['push', 'origin', `origin/main:refs/heads/task/${id}${suffix}`])
        return id
      }
    }
    throw new Error('could not claim an architect id')
  }

  const reqs = lsTree(cwd, 'origin/main', 'oracle/requirements/').map((p) => p.match(/(REQ-\d+)/)?.[1]).filter(Boolean)
  const covered = new Set(readBriefs(cwd).briefs.flatMap((b) => b.reqs))
  const uncovered = reqs.filter((r) => !covered.has(r))
  const outcomes = tasks
    .filter((t) => t.blockers.some((b) => b.startsWith('outcome ')))
    .map((t) => ({ id: t.id, path: t.path, blocker: t.blockers.find((b) => b.startsWith('outcome ')) }))
  const live = (id) => branches.includes(`claim/${id}`)
  const designOpen = branches.some((n) => { const m = n.match(/^task\/(A-\d+)-design$/); return m && live(m[1]) })
  const design = !designOpen && (uncovered.length || outcomes.length) ? { id: take('-design'), uncovered, outcomes } : null

  const accOpen = new Set(branches.map((n) => { const m = n.match(/^task\/(A-\d+)-acc-(T-\d+)$/); return m && live(m[1]) ? m[2] : null }).filter(Boolean))
  const acceptance = tasks
    .filter((t) => t.kind === 'task' && t.state !== 'merged' && t.blockers.includes('acceptance missing') && !accOpen.has(t.id))
    .map((t) => ({ id: take(`-acc-${t.id}`), task: t.id, path: t.path }))
  return { instance, ...view(bands), design, acceptance }
}
