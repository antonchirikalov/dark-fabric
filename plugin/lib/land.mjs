import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { git, gitZ, tryGit, fetchAll } from './git.mjs'
import { loadBands } from './bands.mjs'
import { patchId } from './patch.mjs'
import { listRecords, readRecord, findScore, signersFileFromMain } from './records.mjs'
import { releaseClaim } from './claim.mjs'
import { readBriefs } from './brief.mjs'
import { isProtected } from './protected.mjs'

const scoreOpts = (cwd, bands) => {
  const requireCi = bands.scoring.mode === 'ci'
  return { requireCi, signersFile: requireCi ? signersFileFromMain(cwd) : null }
}

export function landMerge(cwd, id, { bands } = {}) {
  fetchAll(cwd)
  bands ??= loadBands({ cwd })
  const heads = tryGit(cwd, ['for-each-ref', '--format=%(refname:strip=3)', `refs/remotes/origin/task/${id}-*`])
  const branch = heads.ok && heads.out ? heads.out.split('\n')[0] : null
  if (!branch) return { result: 'not-ready', reason: 'no task branch' }

  const main = git(cwd, ['rev-parse', 'origin/main'])
  const tip = git(cwd, ['rev-parse', `origin/${branch}`])
  if (git(cwd, ['merge-base', tip, main]) !== main) return { result: 'needs-rebase', branch }

  const score = findScore(cwd, id, tip, scoreOpts(cwd, bands))
  if (!score) return { result: 'not-ready', reason: `no trusted score for ${tip.slice(0, 8)}` }
  if (score.pass !== true) return { result: 'not-ready', reason: 'score failed' }

  const touched = gitZ(cwd, ['diff', '-z', '--no-renames', '--name-only', main, tip]).filter(isProtected)
  if (touched.length) return { result: 'not-ready', reason: `touches protected paths: ${touched.join(', ')}` }

  const pid = patchId(cwd, main, tip)
  const brief = readBriefs(cwd).briefs.find((b) => b.id === id)
  if (!brief && id.startsWith('T-')) return { result: 'not-ready', reason: `brief not found for ${id}` }
  const needed = brief?.risk === 'high' ? 2 : 1
  const slots = new Set(
    listRecords(cwd, 'grades', id)
      .filter((r) => { const g = readRecord(cwd, r.ref, 'grade-record.json'); return g.verdict === 'SHIP' && g.patch_id === pid })
      .map((r) => r.parts[1]),
  )
  if (slots.size < needed) return { result: 'not-ready', reason: `needs ${needed} SHIP grade(s) for this patch, has ${slots.size}` }

  const title = brief?.title ?? git(cwd, ['log', '-1', '--format=%s', tip])
  const wt = join(mkdtempSync(join(tmpdir(), 'df-land-')), 'wt')
  git(cwd, ['worktree', 'add', '-q', '--detach', wt, main])
  try {
    git(wt, ['merge', '--squash', '-q', tip])
    git(wt, ['commit', '-q', '-m', `${title}\n\nTask: ${id}`])
    const sha = git(wt, ['rev-parse', 'HEAD'])
    const push = tryGit(wt, ['push', '-q', 'origin', `${sha}:refs/heads/main`])
    if (!push.ok) return { result: 'not-ready', reason: `main moved during land: ${push.out.trim()}` }
    tryGit(cwd, ['push', '-q', 'origin', `:refs/heads/${branch}`])
    releaseClaim(cwd, id)
    return { result: 'merged', sha }
  } finally {
    tryGit(cwd, ['worktree', 'remove', '--force', wt])
  }
}

export function buildTag(cwd, version, { bands } = {}) {
  fetchAll(cwd)
  bands ??= loadBands({ cwd })
  if (tryGit(cwd, ['rev-parse', '--verify', '-q', `refs/tags/${version}`]).ok) return { result: 'not-ready', reason: `${version} exists` }
  const main = git(cwd, ['rev-parse', 'origin/main'])
  const score = findScore(cwd, 'main', main, scoreOpts(cwd, bands))
  if (!score) return { result: 'not-ready', reason: `no trusted full-suite score for main ${main.slice(0, 8)} yet` }
  if (score.suite !== 'full') return { result: 'not-ready', reason: 'main score is not a full-suite score' }
  if (score.pass !== true) return { result: 'not-ready', reason: 'main full suite failing' }
  const prev = tryGit(cwd, ['describe', '--tags', '--abbrev=0', main])
  const range = prev.ok ? `${prev.out}..${main}` : main
  const tasks = [...new Set(git(cwd, ['log', range, '--format=%(trailers:key=Task,valueonly)']).split('\n').map((s) => s.trim()).filter(Boolean))]
  const notes = `${version}\n\nTasks:\n${tasks.map((t) => `- ${t}`).join('\n')}\n\nScore: refs/scores/main/${main}`
  git(cwd, ['tag', '-a', version, '-m', notes, main])
  git(cwd, ['push', '-q', 'origin', `refs/tags/${version}`])
  return { result: 'tagged', tag: version, tasks }
}
