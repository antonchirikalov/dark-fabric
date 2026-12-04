import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { makeRemote } from './helpers/gitfixture.mjs'

const GUARD = fileURLToPath(new URL('../hooks/guard.mjs', import.meta.url))
const hook = (input, env = {}) => spawnSync('node', [GUARD], {
  input: JSON.stringify(input), encoding: 'utf8',
  env: { ...process.env, CLAUDE_PROJECT_DIR: '/repo', FACTORY_OPERATOR: '', ...env },
})

test('blocks writes to protected paths with exit 2', () => {
  const r = hook({ tool_name: 'Write', tool_input: { file_path: '/repo/factory/bands.yaml' } })
  assert.equal(r.status, 2)
  assert.match(r.stderr, /factory\/bands.yaml is a protected path/)
  assert.equal(hook({ tool_name: 'Edit', cwd: '/repo', tool_input: { file_path: 'oracle/mockups/login.json' } }).status, 2)
})

test('allows product code, non-file tools, and the operator', () => {
  assert.equal(hook({ tool_name: 'Edit', tool_input: { file_path: '/repo/apps/web/src/login.tsx' } }).status, 0)
  assert.equal(hook({ tool_name: 'Bash', tool_input: { command: 'ls' } }).status, 0)
  assert.equal(hook({ tool_name: 'Write', tool_input: { file_path: '/repo/factory/bands.yaml' } }, { FACTORY_OPERATOR: '1' }).status, 0)
})

const raw = (stdin, env = {}) => spawnSync('node', [GUARD], {
  input: stdin, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: '/repo', FACTORY_OPERATOR: '', ...env },
})

function fixture() {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('factory/bands.yaml', 'version: 1\n')
  a.commit('seed')
  const wt = join(r.root, 'wt')
  a.git(['worktree', 'add', '-q', '-b', 'task/T-1-x', wt])
  return { a, wt }
}

test('blocks protected paths inside a separate git worktree', () => {
  const { a, wt } = fixture()
  const r = hook({ tool_name: 'Edit', cwd: a.dir, tool_input: { file_path: join(wt, 'factory/bands.yaml') } }, { CLAUDE_PROJECT_DIR: a.dir })
  assert.equal(r.status, 2, r.stderr)
  assert.match(r.stderr, /factory\/bands.yaml is a protected path/)
  // a not-yet-existing protected file in the worktree is still blocked
  assert.equal(hook({ tool_name: 'Write', cwd: a.dir, tool_input: { file_path: join(wt, 'oracle/new/dir/x.md') } }, { CLAUDE_PROJECT_DIR: a.dir }).status, 2)
  assert.equal(hook({ tool_name: 'Write', cwd: a.dir, tool_input: { file_path: join(wt, 'apps/web/x.ts') } }, { CLAUDE_PROJECT_DIR: a.dir }).status, 0)
})

test('blocks traversal spellings of protected paths', () => {
  const { a } = fixture()
  assert.equal(hook({ tool_name: 'Edit', cwd: a.dir, tool_input: { file_path: 'factory/../factory/bands.yaml' } }, { CLAUDE_PROJECT_DIR: a.dir }).status, 2)
  assert.equal(hook({ tool_name: 'Edit', cwd: join(a.dir, 'apps'), tool_input: { file_path: '../factory/bands.yaml' } }, { CLAUDE_PROJECT_DIR: a.dir }).status, 2)
})

test('malformed stdin fails closed with exit 2', () => {
  const r = raw('{not json')
  assert.equal(r.status, 2)
  assert.match(r.stderr, /dark-fabric: .*malformed/i)
})
