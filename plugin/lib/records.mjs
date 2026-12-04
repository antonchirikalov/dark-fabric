import { writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { git, tryGit } from './git.mjs'

export function writeRecordRef(cwd, ref, filename, data, { sign = false } = {}) {
  const blob = git(cwd, ['hash-object', '-w', '--stdin'], { input: JSON.stringify(data, null, 2) + '\n' })
  const tree = git(cwd, ['mktree'], { input: `100644 blob ${blob}\t${filename}\n` })
  const commit = git(cwd, ['commit-tree', ...(sign ? ['-S'] : []), tree, '-m', ref])
  // A fresh root commit is never a fast-forward of an existing ref, so an existing record rejects the push.
  const r = tryGit(cwd, ['push', '-q', 'origin', `${commit}:${ref}`])
  if (!r.ok) throw new Error(`record ${ref} exists or push failed: ${r.out.trim()}`)
  git(cwd, ['update-ref', ref, commit])
  return commit
}

export const readRecord = (cwd, ref, filename) => JSON.parse(git(cwd, ['show', `${ref}:${filename}`]))

export function listRecords(cwd, kind, id) {
  const prefix = `refs/${kind}/${id}/`
  const r = tryGit(cwd, ['for-each-ref', '--sort=committerdate', '--format=%(refname) %(objectname)', prefix])
  if (!r.ok || !r.out) return []
  return r.out.split('\n').map((line) => {
    const [ref, sha] = line.split(' ')
    return { ref, sha, parts: ref.slice(prefix.length).split('/') }
  })
}

export function signerOf(cwd, sha, signersFile) {
  const out = git(cwd, ['-c', 'gpg.format=ssh', '-c', `gpg.ssh.allowedSignersFile=${signersFile}`, 'log', '-1', '--format=%G?%x09%GS', sha])
  const [status, principal = ''] = out.split('\t')
  return { status, principal }
}

export function signersFileFromMain(cwd) {
  const r = tryGit(cwd, ['show', 'origin/main:factory/allowed_signers'])
  if (!r.ok) return null
  const file = join(mkdtempSync(join(tmpdir(), 'df-signers-')), 'allowed_signers')
  writeFileSync(file, r.out + '\n')
  return file
}

export function findScore(cwd, id, sha, { requireCi = false, signersFile = null } = {}) {
  const ref = `refs/scores/${id}/${sha}`
  if (!tryGit(cwd, ['rev-parse', '--verify', '-q', ref]).ok) return null
  if (requireCi) {
    if (!signersFile) throw new Error('scoring.mode is ci but factory/allowed_signers is missing on origin/main')
    const s = signerOf(cwd, ref, signersFile)
    if (s.status !== 'G' || s.principal !== 'ci') return null
  }
  return readRecord(cwd, ref, 'score-record.json')
}
