// The pipeline BOARD MODEL — a pure projection of git-ref truth into columns+cards, the local/export
// view of the task lifecycle (lifecycle.mjs). No network, no writes: the caller
// (cmd/board.mjs) fetches; this is f(local refs). boardModel's card shape is the PUBLIC EXPORT CONTRACT
// that downstream views (a web Kanban, an Obsidian sync, …) bind to — a contract test pins it.
import { tryGit } from './git.mjs'
import { deriveState } from './state.mjs'
import { boardLifecycle, landSha } from './lifecycle.mjs'

export const BOARD_COLUMNS = Object.freeze([
  { key: 'queue', name: 'Queue', stage: 'backlog' },
  { key: 'prep', name: 'Prep', stage: 'ship' },
  { key: 'dev', name: 'Dev', stage: 'ship' },
  { key: 'review', name: 'Review', stage: 'ship' },
  { key: 'main', name: 'In main', stage: 'land' },
  { key: 'stand', name: 'On stand', stage: 'build' },
  { key: 'accept', name: 'Accepted', stage: 'accept' },
  { key: 'deferred', name: 'Deferred', stage: 'parked' },
])
const FINAL = new Set(['main', 'stand', 'accept'])

const nextHint = (t) => {
  const unmet = (t.depends_on ?? []).find((d) => (t.blockers ?? []).includes(`dep ${d} not merged`))
  return unmet ? `after ${unmet}` : null
}
const stepLine = (t, column, sha) => {
  if (column === 'prep') return 'claim'
  if (column === 'dev') return t.branches?.length ? `implement ${t.branches[0]}` : 'implement'
  if (column === 'review') return 'score PASS · grade SHIP'
  if (column === 'main') return sha ? `land ${sha.slice(0, 7)}` : 'land'
  if (column === 'stand') return 'release'
  if (column === 'accept') return 'approved'
  return null
}
const refOf = (t, column) => {
  if (FINAL.has(column)) return 'origin/main'
  if (t.branches?.length) return t.branches[0]
  if (t.claim) return `claim/${t.id}`
  return null
}
const checkedSec = (cwd, t, column, land) => {
  if (t.claim?.date) return t.claim.date
  if (FINAL.has(column)) {
    if (land) { const r = tryGit(cwd, ['log', '-1', '--format=%ct', land]); if (r.ok && r.out) return Number(r.out) }
  }
  return 0
}
const isoOf = (sec) => (sec ? new Date(sec * 1000).toISOString() : null)

export function boardModel(cwd, { nowSec = Math.floor(Date.now() / 1000) } = {}) {
  const headRef = tryGit(cwd, ['rev-parse', 'origin/main'])
  const head = headRef.ok && headRef.out ? headRef.out : null
  const { tasks, errors } = deriveState({ cwd })
  const cards = tasks.map((t) => {
    const column = boardLifecycle(cwd, t.id, { state: t })
    const land = FINAL.has(column) ? landSha(cwd, t.id) : null
    const sha = t.claim?.sha ?? land
    return {
      id: t.id, title: t.title ?? t.id, column,
      priority: t.risk ?? null,
      step: stepLine(t, column, sha),
      next: nextHint(t),
      blocker: t.blockers?.[0] ?? null,
      owner: t.claim?.owner ?? null,
      checkedAt: isoOf(checkedSec(cwd, t, column, land)),
      sha,
      ref: refOf(t, column),
    }
  })
  const counts = Object.fromEntries(BOARD_COLUMNS.map((c) => [c.key, 0]))
  for (const c of cards) counts[c.column] = (counts[c.column] ?? 0) + 1
  const columns = BOARD_COLUMNS.map((c) => ({ ...c, count: counts[c.key] }))
  return { asOf: new Date(nowSec * 1000).toISOString(), head, columns, cards, errors }
}

export function emitBoardJSON(board) { return JSON.stringify(board, null, 2) + '\n' }
export function emitBoardNDJSON(board) {
  const header = JSON.stringify({ asOf: board.asOf, head: board.head, columns: board.columns, errors: board.errors })
  return [header, ...board.cards.map((c) => JSON.stringify(c))].join('\n') + '\n'
}
