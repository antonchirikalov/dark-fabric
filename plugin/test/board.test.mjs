import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { initRepo } from '../lib/init.mjs'
import { fetchAll } from '../lib/git.mjs'
import { boardModel, emitBoardJSON, emitBoardNDJSON, BOARD_COLUMNS } from '../lib/board.mjs'
import { makeRemote } from './helpers/gitfixture.mjs'
import { BRIEF } from './helpers/fixtures.mjs'

const pluginRoot = fileURLToPath(new URL('../', import.meta.url))
function repo() {
  const r = makeRemote(); const a = r.clone('a'); initRepo(a.dir, { pluginRoot })
  a.write('tasks/P01/T-1.md', BRIEF('T-1').replace('screens: [login]', 'screens: []'))
  a.write('acceptance/T-1.spec.ts', '// spec')
  a.write('tasks/P01/T-2.md', BRIEF('T-2').replace('depends_on: []', 'depends_on: [T-1]').replace('screens: [login]', 'screens: []'))
  a.write('acceptance/T-2.spec.ts', '// spec')
  a.commit('seed'); a.push(); return { a }
}

test('boardModel places tasks in columns with derived counts and a stable card shape', () => {
  const { a } = repo(); fetchAll(a.dir)
  const b = boardModel(a.dir, { nowSec: 1700000000 })
  assert.equal(b.asOf, new Date(1700000000 * 1000).toISOString())
  assert.equal(b.columns.length, 8)
  const byKey = Object.fromEntries(b.columns.map((c) => [c.key, c.count]))
  assert.equal(byKey.queue, 1, 'T-1 is claimable → queue')
  assert.equal(byKey.deferred, 1, 'T-2 has an unmet dep → deferred')
  const q = b.cards.find((c) => c.id === 'T-1')
  assert.deepEqual(Object.keys(q).sort(), ['blocker','checkedAt','column','id','next','owner','priority','ref','sha','step','title'].sort())
  assert.equal(q.column, 'queue')
  const blk = b.cards.find((c) => c.id === 'T-2')
  assert.equal(blk.column, 'deferred')
  assert.equal(blk.blocker, 'dep T-1 not merged')
})

test('each column carries its factory pipeline stage', () => {
  const stageByKey = Object.fromEntries(BOARD_COLUMNS.map((c) => [c.key, c.stage]))
  assert.deepEqual(stageByKey, {
    queue: 'backlog', prep: 'ship', dev: 'ship', review: 'ship',
    main: 'land', stand: 'build', accept: 'accept', deferred: 'parked',
  })
})

test('emitBoardJSON round-trips to the same model', () => {
  const { a } = repo(); fetchAll(a.dir)
  const b = boardModel(a.dir, { nowSec: 1700000000 })
  const parsed = JSON.parse(emitBoardJSON(b))
  assert.deepEqual(parsed, b)
})

test('emitBoardNDJSON: a header line then one JSON card per line', () => {
  const { a } = repo(); fetchAll(a.dir)
  const b = boardModel(a.dir, { nowSec: 1700000000 })
  const lines = emitBoardNDJSON(b).trim().split('\n')
  assert.equal(lines.length, 1 + b.cards.length)
  assert.deepEqual(JSON.parse(lines[0]).columns.length, 8)
  for (let i = 1; i < lines.length; i++) assert.ok(JSON.parse(lines[i]).id, 'each card line has an id')
})
