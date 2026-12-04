import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { checkRange } from '../lib/protect.mjs'
import { main as protectMain } from '../lib/cmd/protect.mjs'
import { captureIO } from './helpers/io.mjs'
import { makeRemote } from './helpers/gitfixture.mjs'

function keys(root) {
  const key = join(root, 'operator_key')
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key, '-C', 'operator'])
  const signers = join(root, 'allowed_signers')
  writeFileSync(signers, `operator namespaces="git" ${readFileSync(key + '.pub', 'utf8')}`)
  return { key, signers }
}

test('protected changes need the operator signature; others do not', () => {
  const r = makeRemote()
  const a = r.clone('a')
  const { key, signers } = keys(r.root)
  const base = a.commit('init')
  a.git(['config', 'gpg.format', 'ssh'])
  a.git(['config', 'user.signingkey', key])

  a.write('factory/bands.yaml', 'version: 1\n')
  a.git(['add', '-A'])
  a.git(['commit', '-q', '-S', '-m', 'operator: bands'])
  const signed = a.git(['rev-parse', 'HEAD'])

  a.write('apps/web/x.ts', 'x')
  a.commit('feature')

  a.write('oracle/requirements/REQ-001.md', 'tampered')
  const bad = a.commit('sneaky oracle edit')

  const res = checkRange(a.dir, base, bad, signers)
  assert.equal(res.checked, 3)
  assert.equal(res.ok, false)
  assert.deepEqual(res.violations.map((v) => v.sha), [bad])
  assert.deepEqual(res.violations[0].files, ['oracle/requirements/REQ-001.md'])
  assert.equal(checkRange(a.dir, base, signed, signers).ok, true)
})

test('an unsigned merge commit that adds a protected file is a violation', () => {
  const r = makeRemote()
  const a = r.clone('a')
  const { signers } = keys(r.root)
  const base = a.commit('init')
  a.git(['checkout', '-q', '-b', 'side'])
  a.write('side.txt', 's')
  a.commit('side')
  a.git(['checkout', '-q', 'main'])
  a.write('main.txt', 'm')
  a.commit('main work')
  a.git(['merge', '--no-ff', '--no-commit', 'side'])
  a.write('oracle/x', 'evil')
  a.git(['add', '-A'])
  a.git(['commit', '-q', '-m', 'merge side'])
  const merge = a.git(['rev-parse', 'HEAD'])
  const res = checkRange(a.dir, base, merge, signers)
  assert.equal(res.ok, false)
  assert.ok(res.violations.some((v) => v.sha === merge && v.files.includes('oracle/x')))
})

test('CLI trusts allowed_signers at base: a self-signed key swap is still a violation', async () => {
  const r = makeRemote()
  const a = r.clone('a')
  const op = keys(r.root)
  const atk = join(r.root, 'attacker')
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', atk, '-C', 'attacker'])
  a.write('factory/allowed_signers', readFileSync(op.signers, 'utf8'))
  const base = a.commit('init with signers')
  a.git(['config', 'gpg.format', 'ssh'])
  a.git(['config', 'user.signingkey', atk])
  a.write('factory/allowed_signers', readFileSync(op.signers, 'utf8') + `operator namespaces="git" ${readFileSync(atk + '.pub', 'utf8')}`)
  a.write('oracle/x', 'evil')
  a.git(['add', '-A'])
  a.git(['commit', '-q', '-S', '-m', 'swap keys'])
  const head = a.git(['rev-parse', 'HEAD'])
  const io = captureIO(a.dir)
  assert.equal(await protectMain(['check', '--base', base, '--head', head], io), 1)
  assert.equal(io.json().ok, false)
  const io2 = captureIO(a.dir)
  assert.equal(await protectMain(['check', '--head', head], io2), 64)
})

test('an unsigned rename of a protected file out of its path is a violation', () => {
  const r = makeRemote()
  const a = r.clone('a')
  const { signers } = keys(r.root)
  a.write('factory/bands.yaml', 'version: 1\nsome: content\nmore: lines\n')
  const base = a.commit('init')
  mkdirSync(join(a.dir, 'apps'), { recursive: true })
  a.git(['mv', 'factory/bands.yaml', 'apps/bands.yaml'])
  const head = a.commit('move')
  const res = checkRange(a.dir, base, head, signers)
  assert.equal(res.ok, false)
  assert.deepEqual(res.violations[0].files, ['factory/bands.yaml'])
})
