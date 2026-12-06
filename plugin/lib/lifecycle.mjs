// Task lifecycle as a pure function of git refs, for the pipeline board.
// Coarse states: open → in-progress → to-review → finalized. boardLifecycle refines them into the
// 8 board columns and never contradicts them (collapseBoardState proves the equality in tests).
// Pure read of local refs: the caller fetches (fetchAll) first.
import { tryGit } from './git.mjs'
import { mergedIds } from './state.mjs'
import { loadBands } from './bands.mjs'
import { findScore, listRecords, readRecord, signersFileFromMain } from './records.mjs'

// The same trust rule land uses: in ci mode only a ci-signed score counts.
function scoreOpts(cwd) {
  let ci = true
  try { ci = loadBands({ cwd }).scoring.mode === 'ci' } catch { /* no bands: stay strict */ }
  return { requireCi: ci, signersFile: ci ? signersFileFromMain(cwd) : null }
}

export function taskLifecycle(cwd, taskId, { sha = null } = {}) {
  // Landed is the only "done": the Task: trailer on origin/main, exactly what deriveState calls merged.
  if (mergedIds(cwd, 'origin/main').has(taskId)) return 'finalized'

  const heads = tryGit(cwd, ['for-each-ref', '--format=%(objectname)', `refs/remotes/origin/task/${taskId}-*`])
  const tips = heads.ok && heads.out ? heads.out.split('\n') : []
  const tip = sha ?? tips[0] ?? null
  const grades = listRecords(cwd, 'grades', taskId)

  if (tip) {
    // to-review = a trusted passing score AND a SHIP grade, both bound to this tip. A stale SHIP on an
    // older sha does not count, so a reworked tip shows as in-progress until it is graded again.
    let score = null
    try { score = findScore(cwd, taskId, tip, scoreOpts(cwd)) } catch { score = null }
    const shipped = grades.some((r) => {
      if (r.parts[0] !== tip) return false
      try { return readRecord(cwd, r.ref, 'grade-record.json').verdict === 'SHIP' } catch { return false }
    })
    return score?.pass === true && shipped ? 'to-review' : 'in-progress'
  }
  if (tryGit(cwd, ['rev-parse', '--verify', '-q', `refs/remotes/origin/claim/${taskId}`]).ok) return 'in-progress'
  // Records with no live lane (a bounced branch already archived): work happened and is not landed.
  if (grades.length || listRecords(cwd, 'scores', taskId).length) return 'in-progress'
  return 'open'
}

export function landSha(cwd, taskId) {
  const r = tryGit(cwd, ['log', 'origin/main', '--format=%H%x09%(trailers:key=Task,valueonly,separator=%x2C)'])
  if (!r.ok || !r.out) return null
  for (const line of r.out.split('\n')) {
    const [sha, tasks = ''] = line.split('\t')
    if (tasks.split(',').map((s) => s.trim()).includes(taskId)) return sha
  }
  return null
}

const onStand = (cwd, sha) => {
  const r = tryGit(cwd, ['tag', '--contains', sha, '--list', 'v*'])
  return r.ok && r.out.trim().length > 0
}

// `state` is the task's deriveState entry, used only to split the open band into queue (claimable)
// and deferred (blocked). Without it the task degrades to queue, the less advanced column.
// The board keeps an "accept" column for client sign-off; nothing in this version records approvals,
// so landed tasks stop at main or stand.
export function boardLifecycle(cwd, taskId, { sha = null, state = null } = {}) {
  const coarse = taskLifecycle(cwd, taskId, { sha })
  if (coarse === 'to-review') return 'review'
  if (coarse === 'finalized') {
    const land = landSha(cwd, taskId)
    return land && onStand(cwd, land) ? 'stand' : 'main'
  }
  if (coarse === 'in-progress') {
    const branch = tryGit(cwd, ['for-each-ref', '--format=%(objectname)', `refs/remotes/origin/task/${taskId}-*`])
    return branch.ok && branch.out ? 'dev' : 'prep'
  }
  return state?.state === 'blocked' ? 'deferred' : 'queue'
}

const BOARD_TO_COARSE = Object.freeze({
  queue: 'open', deferred: 'open', prep: 'in-progress', dev: 'in-progress',
  review: 'to-review', main: 'finalized', stand: 'finalized', accept: 'finalized',
})
export function collapseBoardState(s) { return BOARD_TO_COARSE[s] ?? 'open' }
