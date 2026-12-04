import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { initRepo } from '../lib/init.mjs'

const pluginRoot = fileURLToPath(new URL('../', import.meta.url))
const target = () => mkdtempSync(join(tmpdir(), 'df-init-'))

test('fresh install writes templates, CLI copy, CLAUDE.md block, hook, gitignore', () => {
  const t = target()
  const res = initRepo(t, { pluginRoot })
  for (const f of ['factory/bands.yaml', 'factory/gates.yaml', '.claude/workflows/ship.js', '.github/workflows/factory-score.yml', 'factory/lib/state.mjs', 'factory/bin/factory.mjs', 'factory/hooks/guard.mjs', 'factory/package.json', 'factory/package-lock.json', '.github/workflows/factory-sign.yml', 'docs/adr/README.md'])
    assert.ok(res.created.includes(f), f)
  assert.ok(!res.created.includes('CLAUDE.factory.md'))
  assert.match(readFileSync(join(t, 'CLAUDE.md'), 'utf8'), /<!-- dark-fabric:begin -->[\s\S]*<!-- dark-fabric:end -->/)
  const settings = JSON.parse(readFileSync(join(t, '.claude/settings.json'), 'utf8'))
  assert.ok(settings.hooks.PreToolUse.some((h) => h.hooks[0].command.includes('factory/hooks/guard.mjs')))
  assert.match(readFileSync(join(t, '.gitignore'), 'utf8'), /factory-out\//)
  assert.ok(res.checklist.length >= 5)
  const all = res.checklist.join('\n')
  assert.doesNotMatch(all, /FACTORY_OPERATOR=1 git commit/)
  assert.match(all, /launch Claude Code with FACTORY_OPERATOR=1 when you edit protected files yourself; commit with `git commit -S`/)
  const v = spawnSync('node', [join(t, 'factory/bin/factory.mjs'), 'version'], { encoding: 'utf8' })
  assert.match(v.stdout, /^\d+\.\d+\.\d+/)
})

test('installed guard resolves its lib import and blocks a protected path', () => {
  const t = target()
  initRepo(t, { pluginRoot })
  const g = spawnSync('node', [join(t, 'factory/hooks/guard.mjs')], {
    encoding: 'utf8',
    input: JSON.stringify({ tool_input: { file_path: join(t, 'oracle/x.md') } }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: t, FACTORY_OPERATOR: '' },
  })
  assert.equal(g.status, 2, g.stderr)
  assert.match(g.stderr, /protected path/)
})

test('re-run is idempotent and preserves operator files and existing content', () => {
  const t = target()
  mkdirSync(join(t, '.claude'), { recursive: true })
  writeFileSync(join(t, 'CLAUDE.md'), '# Product rules\nKeep me.\n')
  writeFileSync(join(t, '.claude/settings.json'), JSON.stringify({ permissions: { allow: ['Bash(ls)'] } }))
  initRepo(t, { pluginRoot })
  writeFileSync(join(t, 'factory/bands.yaml'), '# operator tuned\n')
  const again = initRepo(t, { pluginRoot })
  assert.deepEqual([again.created, again.updated], [[], []])
  assert.ok(again.skipped.includes('factory/bands.yaml'))
  assert.equal(readFileSync(join(t, 'factory/bands.yaml'), 'utf8'), '# operator tuned\n')
  const claude = readFileSync(join(t, 'CLAUDE.md'), 'utf8')
  assert.match(claude, /Keep me\./)
  assert.equal(claude.match(/dark-fabric:begin/g).length, 1)
  const settings = JSON.parse(readFileSync(join(t, '.claude/settings.json'), 'utf8'))
  assert.deepEqual(settings.permissions.allow, ['Bash(ls)'])
  assert.equal(settings.hooks.PreToolUse.length, 1)
})

test('managed files are upgraded', () => {
  const t = target()
  initRepo(t, { pluginRoot })
  writeFileSync(join(t, '.claude/workflows/ship.js'), '// stale')
  assert.ok(initRepo(t, { pluginRoot }).updated.includes('.claude/workflows/ship.js'))
})
