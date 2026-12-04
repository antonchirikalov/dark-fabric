import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { git, gitZ, tryGit } from './git.mjs'
import { isProtected } from './protected.mjs'
import { signerOf, listRecords, readRecord } from './records.mjs'
import { patchId } from './patch.mjs'

export function checkRange(cwd, base, head, signersFile) {
  const out = git(cwd, ['rev-list', '--reverse', base ? `${base}..${head}` : head])
  const commits = out ? out.split('\n') : []
  const violations = []
  for (const sha of commits) {
    const hasParent = tryGit(cwd, ['rev-parse', '--verify', '-q', `${sha}^1`]).ok
    const files = hasParent
      ? gitZ(cwd, ['diff', '-z', '--no-renames', '--name-only', `${sha}^1`, sha])
      : gitZ(cwd, ['diff-tree', '-z', '--no-commit-id', '--name-only', '-r', '--root', '--no-renames', sha])
    const prot = files.filter(isProtected)
    if (!prot.length) continue
    const signer = signerOf(cwd, sha, signersFile)
    if (signer.status !== 'G' || signer.principal !== 'operator') violations.push({ sha, files: prot, signer })
  }
  return { ok: violations.length === 0, checked: commits.length, violations }
}

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'
const signedBy = (cwd, ref, signersFile, principal) => {
  const s = signerOf(cwd, ref, signersFile)
  return s.status === 'G' && s.principal === principal
}
const treeOf = (cwd, rev) => { const r = tryGit(cwd, ['rev-parse', '--verify', '-q', `${rev}^{tree}`]); return r.ok ? r.out : null }
const readOr = (cwd, ref, file) => { try { return readRecord(cwd, ref, file) } catch { return null } }

// Detective control (spec §4.2): every first-parent commit on main is operator-signed, or is a land
// of a task whose tree has a CI-signed passing score and whose patch has a SHIP grade.
export function checkLanded(cwd, base, head, signersFile) {
  const out = git(cwd, ['rev-list', '--first-parent', '--reverse', base ? `${base}..${head}` : head])
  const commits = out ? out.split('\n') : []
  const violations = []
  for (const sha of commits) {
    if (signedBy(cwd, sha, signersFile, 'operator')) continue
    const ids = git(cwd, ['log', '-1', '--format=%(trailers:key=Task,valueonly)', sha]).split('\n').map((s) => s.trim()).filter(Boolean)
    if (!ids.length) { violations.push({ sha, reason: 'not operator-signed and no Task trailer' }); continue }
    if (ids.length > 1) { violations.push({ sha, reason: `more than one Task trailer: ${ids.join(', ')}` }); continue }
    const id = ids[0]
    const tree = treeOf(cwd, sha)
    // The task tip is usually gone after land; the CI-signed record carries its tree.
    const scored = listRecords(cwd, 'scores', id).some((r) => {
      if (!signedBy(cwd, r.ref, signersFile, 'ci')) return false
      const rec = readOr(cwd, r.ref, 'score-record.json')
      return rec?.pass === true && (rec.tree ?? treeOf(cwd, r.parts[0])) === tree
    })
    if (!scored) { violations.push({ sha, task: id, reason: `no CI-signed passing score for ${id} with this tree` }); continue }
    const parent = tryGit(cwd, ['rev-parse', '--verify', '-q', `${sha}^1`])
    const pid = patchId(cwd, parent.ok ? parent.out : EMPTY_TREE, sha)
    const graded = listRecords(cwd, 'grades', id).some((r) => {
      const g = readOr(cwd, r.ref, 'grade-record.json')
      return g?.verdict === 'SHIP' && g.patch_id === pid
    })
    if (!graded) violations.push({ sha, task: id, reason: `no SHIP grade for this patch of ${id}` })
  }
  return { ok: violations.length === 0, checked: commits.length, violations }
}

export function signersFileAt(cwd, ref) {
  const r = tryGit(cwd, ['show', `${ref}:factory/allowed_signers`])
  if (!r.ok) return null
  const file = join(mkdtempSync(join(tmpdir(), 'df-signers-')), 'allowed_signers')
  writeFileSync(file, r.out + '\n')
  return file
}
