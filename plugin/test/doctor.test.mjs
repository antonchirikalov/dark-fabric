import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { buildProfile, missingCaps, findSuperpowers } from '../lib/doctor.mjs'
import { run } from '../lib/cli.mjs'
import { captureIO } from './helpers/io.mjs'

test('profile lists passing probes and survives throwing ones', () => {
  const p = buildProfile({ a: () => true, b: () => false, c: () => { throw new Error('x') } })
  assert.deepEqual(p.caps, ['a'])
  assert.equal(typeof p.disk_free_gb, 'number')
  assert.deepEqual(missingCaps(p, ['a', 'b']), ['b'])
})

test('findSuperpowers picks the highest complete version', () => {
  const root = mkdtempSync(join(tmpdir(), 'df-plugins-'))
  for (const v of ['5.9.0', '6.4.1', '6.10.0-broken']) {
    const d = join(root, 'claude-plugins-official', 'superpowers', v, 'skills', 'test-driven-development')
    mkdirSync(d, { recursive: true })
    if (!v.includes('broken')) writeFileSync(join(d, 'SKILL.md'), '# tdd')
  }
  assert.equal(findSuperpowers(root), '6.4.1')
  assert.equal(findSuperpowers(join(root, 'nope')), null)
})

test('doctor exits 2 and names missing caps', async () => {
  const io = captureIO()
  assert.equal(await run(['doctor', '--caps', 'git,node', '--require', 'git,docker'], io), 2)
  assert.deepEqual(io.json().missing, ['docker'])
})

test('browser probe accepts a global playwright when npx has none', () => {
  const bin = mkdtempSync(join(tmpdir(), 'df-bin-'))
  const probe = (path) => execFileSync(process.execPath, ['--input-type=module', '-e',
    `import(${JSON.stringify(new URL('../lib/doctor.mjs', import.meta.url).href)}).then((m) => process.stdout.write(String(m.PROBES.browser())))`],
  { env: { ...process.env, PATH: path }, encoding: 'utf8' })
  assert.equal(probe(bin), 'false')
  writeFileSync(join(bin, 'playwright'), '#!/bin/sh\necho "Version 1.50.0"\n', { mode: 0o755 })
  assert.equal(probe(bin), 'true')
})
