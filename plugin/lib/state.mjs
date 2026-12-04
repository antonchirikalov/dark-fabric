import { git, tryGit } from './git.mjs'
import { readBriefs, lsTree } from './brief.mjs'
import { readAdrs } from './adr.mjs'
import { listRecords, readRecord } from './records.mjs'

const AWAITING = ['rearchitect', 'question', 'parked', 'escalate']

function remoteHeads(cwd) {
  const r = tryGit(cwd, ['for-each-ref', '--format=%(refname:strip=3) %(objectname) %(committerdate:unix)', 'refs/remotes/origin/'])
  const heads = new Map()
  if (r.ok && r.out) for (const line of r.out.split('\n')) {
    const [name, sha, date] = line.split(' ')
    if (name !== 'HEAD') heads.set(name, { sha, date: Number(date) })
  }
  return heads
}

export function mergedIds(cwd, ref) {
  const r = tryGit(cwd, ['log', ref, '--format=%(trailers:key=Task,valueonly,separator=%x2C)'])
  return new Set(r.ok ? r.out.split(/[\n,]/).map((s) => s.trim()).filter(Boolean) : [])
}

function pendingOutcome(cwd, ref, brief) {
  const recs = listRecords(cwd, 'outcomes', brief.id)
  if (!recs.length) return null
  const last = readRecord(cwd, recs[recs.length - 1].ref, 'outcome.json')
  if (!AWAITING.includes(last.outcome)) return null
  const blob = tryGit(cwd, ['rev-parse', `${ref}:${brief.path}`])
  return blob.ok && blob.out === last.brief_blob ? last.outcome : null
}

export function deriveState({ cwd, ref = 'origin/main', nowSec = Math.floor(Date.now() / 1000), staleAfterHours = 4 }) {
  if (!tryGit(cwd, ['rev-parse', '--verify', '-q', ref]).ok) return { tasks: [], errors: [] }
  const { briefs, errors: briefErrors } = readBriefs(cwd, ref)
  const { adrs: adrList, errors: adrErrors } = readAdrs(cwd, ref)
  const errors = [...briefErrors, ...adrErrors]
  const adrs = new Map(adrList.map((a) => [a.id, a]))
  const merged = mergedIds(cwd, ref)
  const acceptance = new Set(lsTree(cwd, ref, 'acceptance/'))
  const heads = remoteHeads(cwd)

  const tasks = briefs.map((b) => {
    const claim = heads.get(`claim/${b.id}`)
    const branches = [...heads.keys()].filter((k) => k.startsWith(`task/${b.id}-`))
    const newest = Math.max(claim?.date ?? 0, ...branches.map((k) => heads.get(k).date))
    const blockers = []
    for (const d of b.depends_on) if (!merged.has(d)) blockers.push(`dep ${d} not merged`)
    for (const id of b.decisions) {
      const a = adrs.get(id)
      if (!a) blockers.push(`${id} missing`)
      else if (!['accepted', 'assumed'].includes(a.status)) blockers.push(`${id} ${a.status}`)
    }
    if (b.kind === 'task' && !acceptance.has(`acceptance/${b.id}.spec.ts`)) blockers.push('acceptance missing')
    const outcome = pendingOutcome(cwd, ref, b)
    if (outcome) blockers.push(`outcome ${outcome} awaiting architect`)

    let state
    if (merged.has(b.id)) state = 'merged'
    else if (claim) state = (nowSec - newest) / 3600 >= staleAfterHours ? 'stale-claim' : branches.length ? 'in-progress' : 'claimed'
    else state = blockers.length ? 'blocked' : 'claimable'

    const owner = claim ? (git(cwd, ['log', '-1', '--format=%s', claim.sha]).match(/ by (\S+)$/)?.[1] ?? null) : null
    return {
      id: b.id, kind: b.kind, title: b.title, path: b.path, state, blockers,
      files: b.files, requires: b.requires, risk: b.risk, depends_on: b.depends_on,
      decisions: b.decisions, screens: b.screens, architected_against: b.architected_against ?? null,
      claim: claim ? { sha: claim.sha, owner, date: claim.date } : null, branches,
    }
  })
  return { tasks, errors }
}
