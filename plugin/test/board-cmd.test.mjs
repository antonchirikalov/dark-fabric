import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { initRepo } from '../lib/init.mjs'
import { run } from '../lib/cli.mjs'
import { captureIO } from './helpers/io.mjs'
import { makeRemote } from './helpers/gitfixture.mjs'
import { BRIEF } from './helpers/fixtures.mjs'

const pluginRoot = fileURLToPath(new URL('../', import.meta.url))
function repo() {
  const r = makeRemote(); const a = r.clone('a'); initRepo(a.dir, { pluginRoot })
  a.write('tasks/P01/T-1.md', BRIEF('T-1').replace('screens: [login]', 'screens: []'))
  a.write('acceptance/T-1.spec.ts', '// spec'); a.commit('seed'); a.push(); return { a }
}

test('factory board --json --no-fetch emits a parseable model', async () => {
  const { a } = repo()
  const io = captureIO(a.dir)
  assert.equal(await run(['board', '--json', '--no-fetch'], io), 0, io.err)
  const b = io.json()
  assert.equal(b.columns.length, 8)
  assert.ok(b.cards.find((c) => c.id === 'T-1'))
})

test('factory board --no-fetch renders a TUI frame with column headers', async () => {
  const { a } = repo()
  const io = captureIO(a.dir)
  assert.equal(await run(['board', '--no-fetch'], io), 0, io.err)
  assert.match(io.out, /Queue \(/)
  assert.match(io.out, /pipeline/)
})

test('factory board --ndjson emits a header plus one line per card', async () => {
  const { a } = repo()
  const io = captureIO(a.dir)
  assert.equal(await run(['board', '--ndjson', '--no-fetch'], io), 0, io.err)
  const lines = io.out.trim().split('\n')
  assert.ok(lines.length >= 2)
  assert.equal(JSON.parse(lines[0]).columns.length, 8)
})
