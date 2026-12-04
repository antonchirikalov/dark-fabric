import { test } from 'node:test'
import assert from 'node:assert/strict'
import { globToRegExp, matchesAny, globsOverlap } from '../lib/glob.mjs'
import { isProtected } from '../lib/protected.mjs'

test('glob ** crosses directories, * does not', () => {
  assert.ok(globToRegExp('apps/web/**').test('apps/web/src/a/b.ts'))
  assert.ok(globToRegExp('src/*.ts').test('src/a.ts'))
  assert.ok(!globToRegExp('src/*.ts').test('src/x/a.ts'))
  assert.ok(globToRegExp('a/**/b.ts').test('a/b.ts'))
  assert.ok(globToRegExp('file.v1.ts').test('file.v1.ts'))
  assert.ok(!globToRegExp('file.v1.ts').test('fileXv1.ts'))
})

test('matchesAny and overlap', () => {
  assert.ok(matchesAny('oracle/x.md', ['docs/**', 'oracle/**']))
  assert.ok(globsOverlap('apps/api/**', 'apps/api/src/auth/**'))
  assert.ok(!globsOverlap('apps/api/**', 'apps/web/**'))
})

test('protected paths', () => {
  for (const p of ['oracle/requirements/REQ-001.md', 'factory/bands.yaml', 'factory/package-lock.json', 'factory/.npmrc', './factory/lib/state.mjs', '.github/workflows/factory-score.yml', '.claude/workflows/ship.js', 'bench/portal/T-01.json'])
    assert.ok(isProtected(p), p)
  for (const p of ['apps/web/src/main.ts', 'tasks/P01/T-01-x.md', 'docs/adr/ADR-001-stack.md', 'acceptance/T-01.spec.ts'])
    assert.ok(!isProtected(p), p)
})
