import { tryGit } from './git.mjs'
import { listRecords, readRecord } from './records.mjs'
import { readAdrs } from './adr.mjs'

const round = (x) => Math.round(x * 1000) / 1000

export function computeReward(ep, w) {
  const acc = ep.acceptance_total ? ep.acceptance_passed / ep.acceptance_total : 0
  const vis = ep.screens_total ? ep.screens_passed / ep.screens_total : 1
  const base = ep.hard_gate_failed ? 0 : acc * vis
  const q = base + 0.2 * (ep.first_grade_ship ? 1 : 0) - 0.1 * ep.rework_rounds - 0.5 * ep.bounces - 2 * ep.regressions
  const r = q - w.lambda_cost_per_mtok * ep.mtok - w.lambda_escalation * ep.escalations - w.lambda_hours * ep.hours
  return { q: round(q), r: round(r) }
}

const commitTime = (cwd, ref) => Number(tryGit(cwd, ['log', '-1', '--format=%ct', ref]).out || 0)

export function assembleEpisode(cwd, id) {
  const scoreRefs = listRecords(cwd, 'scores', id)
  const scores = scoreRefs.map((r) => readRecord(cwd, r.ref, 'score-record.json'))
  const grades = listRecords(cwd, 'grades', id).map((r) => ({ sha: r.parts[0], ...readRecord(cwd, r.ref, 'grade-record.json') }))
  const outcomes = listRecords(cwd, 'outcomes', id).map((r) => readRecord(cwd, r.ref, 'outcome.json'))

  const log = tryGit(cwd, ['log', 'origin/main', '--format=%H %ct %(trailers:key=Task,valueonly,separator=%x2C)'])
  const mergeLine = (log.ok ? log.out.split('\n') : []).find((l) => l.split(' ')[2]?.split(',').map((s) => s.trim()).includes(id))
  const mergedAt = mergeLine ? Number(mergeLine.split(' ')[1]) : null

  const final = scores.filter((s) => s.pass).at(-1) ?? scores.at(-1) ?? null
  const l3 = final?.layers?.L3, l4 = final?.layers?.L4

  const regressions = listRecords(cwd, 'scores', 'main')
    .map((r) => readRecord(cwd, r.ref, 'score-record.json'))
    .reduce((n, s) => n + (s.regressions ?? []).filter((x) => x.task === id).length, 0)

  const usage = tryGit(cwd, ['for-each-ref', '--format=%(refname)', 'refs/usage/'])
  const mtok = (usage.ok && usage.out ? usage.out.split('\n') : [])
    .map((ref) => readRecord(cwd, ref, 'usage.json'))
    .filter((u) => u.tasks.includes(id))
    .reduce((s, u) => s + u.output_tokens / u.tasks.length, 0) / 1e6

  const started = scoreRefs.length ? commitTime(cwd, scoreRefs[0].ref) : null

  return {
    id,
    merged: mergedAt !== null,
    hard_gate_failed: !final?.pass,
    acceptance_passed: l3?.passed ?? 0,
    acceptance_total: l3?.total ?? 0,
    screens_passed: l4 ? l4.screens.filter((s) => s.pass).length : 0,
    screens_total: l4 ? l4.screens.length : 0,
    first_grade_ship: grades[0]?.verdict === 'SHIP',
    rework_rounds: Math.max(0, new Set(grades.map((g) => g.sha)).size - 1),
    bounces: outcomes.filter((o) => o.outcome !== 'infra').length,
    regressions,
    escalations: readAdrs(cwd).adrs.filter((a) => a.escalated && a.affects.includes(id)).length,
    mtok: round(mtok),
    hours: started && mergedAt ? round(Math.max(0, mergedAt - started) / 3600) : 0,
  }
}
