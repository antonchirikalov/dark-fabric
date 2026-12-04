import { hostname } from 'node:os'
import { randomBytes } from 'node:crypto'
import { git, tryGit } from './git.mjs'

export const mintInstance = () => `${hostname().split('.')[0].replace(/[^A-Za-z0-9-]/g, '-')}-${randomBytes(4).toString('hex')}`

// Self-dating empty commit: its committer date is the claimant's, and two claimants never share a sha.
function claimCommit(cwd, id, instance) {
  git(cwd, ['fetch', '--quiet', 'origin', 'main'])
  return git(cwd, ['commit-tree', 'origin/main^{tree}', '-p', 'origin/main', '-m', `claim: ${id} by ${instance}`])
}

export function takeClaim(cwd, id, instance) {
  const sha = claimCommit(cwd, id, instance)
  const r = tryGit(cwd, ['push', '--porcelain', `--force-with-lease=refs/heads/claim/${id}:`, 'origin', `${sha}:refs/heads/claim/${id}`])
  return r.ok ? { result: 'claimed', sha } : { result: 'lost' }
}

export function releaseClaim(cwd, id) {
  const cur = tryGit(cwd, ['ls-remote', '--exit-code', 'origin', `refs/heads/claim/${id}`])
  if (!cur.ok) return { result: 'absent' }
  const sha = cur.out.split('\t')[0]
  const r = tryGit(cwd, ['push', '--porcelain', `--force-with-lease=refs/heads/claim/${id}:${sha}`, 'origin', `:refs/heads/claim/${id}`])
  return { result: r.ok ? 'released' : 'lost' }
}

// Takeover commit lists the judged claim as a second parent, so the push is a fast-forward of exactly that
// sha and git itself rejects it if the claim moved. (Empirically, `+`/--force on the refspec makes this git
// ignore the --force-with-lease expectation, so a forced push cannot be relied on to guard the takeover.)
export function takeoverClaim(cwd, id, staleSha, instance) {
  const ref = `refs/heads/claim/${id}`
  if (!staleSha || !tryGit(cwd, ['fetch', '--quiet', 'origin', ref]).ok) return { result: 'lost' }
  if (git(cwd, ['rev-parse', 'FETCH_HEAD']) !== staleSha) return { result: 'lost' }
  git(cwd, ['fetch', '--quiet', 'origin', 'main'])
  const sha = git(cwd, ['commit-tree', 'origin/main^{tree}', '-p', 'origin/main', '-p', staleSha, '-m', `claim: ${id} by ${instance}`, '-m', `takeover of ${staleSha}`])
  const r = tryGit(cwd, ['push', '--porcelain', `--force-with-lease=${ref}:${staleSha}`, 'origin', `${sha}:${ref}`])
  return r.ok ? { result: 'claimed', sha } : { result: 'lost' }
}
