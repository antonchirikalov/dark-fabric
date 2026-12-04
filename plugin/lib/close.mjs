import { git, tryGit, fetchAll } from './git.mjs'
import { writeRecordRef, listRecords } from './records.mjs'
import { releaseClaim } from './claim.mjs'
import { readBriefs } from './brief.mjs'

export const OUTCOMES = ['ready', 'rearchitect', 'question', 'parked', 'escalate', 'infra']

export function closeLane(cwd, { id, outcome, instance, cause = null, note = null }) {
  if (!OUTCOMES.includes(outcome)) throw new Error(`outcome must be ${OUTCOMES.join('|')}`)
  if (outcome === 'ready') return { ok: true, outcome, kept: 'claim' }
  fetchAll(cwd)
  const heads = tryGit(cwd, ['for-each-ref', '--format=%(refname:strip=3)', `refs/remotes/origin/task/${id}-*`])
  const branch = heads.ok && heads.out ? heads.out.split('\n')[0] : null
  const n = listRecords(cwd, 'outcomes', id).length + 1
  let archived = null
  if (branch) {
    const sha = git(cwd, ['rev-parse', `origin/${branch}`])
    archived = `refs/archive/${id}/${n}`
    git(cwd, ['push', '-q', 'origin', `${sha}:${archived}`])
    git(cwd, ['push', '-q', 'origin', `:refs/heads/${branch}`])
  }
  const brief = readBriefs(cwd).briefs.find((b) => b.id === id)
  const blob = brief ? tryGit(cwd, ['rev-parse', `origin/main:${brief.path}`]) : null
  writeRecordRef(cwd, `refs/outcomes/${id}/${n}`, 'outcome.json', {
    id, outcome, cause, note, instance, archived, brief_blob: blob?.ok ? blob.out : null,
  })
  releaseClaim(cwd, id)
  return { ok: true, outcome, archived, n }
}
