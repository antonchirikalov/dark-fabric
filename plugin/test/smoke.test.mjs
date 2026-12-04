import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const pluginRoot = fileURLToPath(new URL('../', import.meta.url))
const repoRoot = join(pluginRoot, '..')

test('marketplace points at the plugin and versions agree', () => {
  const mp = JSON.parse(readFileSync(join(repoRoot, '.claude-plugin/marketplace.json'), 'utf8'))
  const entry = mp.plugins.find((p) => p.name === 'dark-fabric')
  assert.equal(entry.source, './plugin')
  const manifest = JSON.parse(readFileSync(join(pluginRoot, '.claude-plugin/plugin.json'), 'utf8'))
  const pkg = JSON.parse(readFileSync(join(pluginRoot, 'package.json'), 'utf8'))
  assert.equal(manifest.version, pkg.version)
})

test('init → git repo → CLI runs against the installed copy', () => {
  const t = mkdtempSync(join(tmpdir(), 'df-smoke-'))
  const cli = (args, cwd = t) => spawnSync('node', [join(cwd, 'factory/bin/factory.mjs'), ...args], { cwd, encoding: 'utf8' })
  assert.equal(spawnSync('node', [join(pluginRoot, 'cli/factory.mjs'), 'init', t], { encoding: 'utf8' }).status, 0)
  assert.ok(existsSync(join(t, 'factory/lib/state.mjs')))
  const ci = spawnSync('npm', ['--prefix', join(t, 'factory'), 'ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], { encoding: 'utf8' })
  assert.equal(ci.status, 0, ci.stderr)
  const d = cli(['doctor', '--caps', 'git,node', '--require', 'git,node'])
  assert.equal(d.status, 0, d.stderr)
  assert.equal(JSON.parse(d.stdout).ok, true)
})
