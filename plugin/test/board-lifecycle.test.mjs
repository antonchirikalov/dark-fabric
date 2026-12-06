import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { initRepo } from '../lib/init.mjs'
import { fetchAll } from '../lib/git.mjs'
import { deriveState } from '../lib/state.mjs'
import { taskLifecycle, boardLifecycle, collapseBoardState } from '../lib/lifecycle.mjs'
import { makeRemote } from './helpers/gitfixture.mjs'
import { BRIEF } from './helpers/fixtures.mjs'

const pluginRoot = fileURLToPath(new URL('../', import.meta.url))
const entryOf = (cwd, id) => deriveState({ cwd }).tasks.find((t) => t.id === id) ?? null

function repo() {
  const r = makeRemote()
  const a = r.clone('a')
  initRepo(a.dir, { pluginRoot })
  a.write('tasks/P01/T-10-queue.md', BRIEF('T-10').replace('screens: [login]', 'screens: []'))
  a.write('acceptance/T-10.spec.ts', '// spec')
  a.commit('seed'); a.push()
  return { r, a }
}

test('queue: a claimable brief with no blockers is queue, collapses to open', () => {
  const { a } = repo(); fetchAll(a.dir)
  assert.equal(taskLifecycle(a.dir, 'T-10'), 'open')
  const bs = boardLifecycle(a.dir, 'T-10', { state: entryOf(a.dir, 'T-10') })
  assert.equal(bs, 'queue')
  assert.equal(collapseBoardState(bs), 'open')
})

test('deferred: a blocked brief (unmet dep) is deferred, still collapses to open', () => {
  const { a } = repo()
  a.write('tasks/P01/T-11-dep.md', BRIEF('T-11').replace('depends_on: []', 'depends_on: [T-10]').replace('screens: [login]', 'screens: []'))
  a.write('acceptance/T-11.spec.ts', '// spec'); a.commit('dep task'); a.push(); fetchAll(a.dir)
  const bs = boardLifecycle(a.dir, 'T-11', { state: entryOf(a.dir, 'T-11') })
  assert.equal(bs, 'deferred')
  assert.equal(collapseBoardState(bs), taskLifecycle(a.dir, 'T-11'))
})

test('prep vs dev: a claim with no branch is prep; a task branch is dev', () => {
  const { a } = repo()
  a.git(['push', '-q', 'origin', 'HEAD:refs/heads/claim/T-10'])
  fetchAll(a.dir)
  assert.equal(boardLifecycle(a.dir, 'T-10', { state: entryOf(a.dir, 'T-10') }), 'prep')
  a.git(['push', '-q', 'origin', 'HEAD:refs/heads/task/T-10-work'])
  fetchAll(a.dir)
  assert.equal(boardLifecycle(a.dir, 'T-10', { state: entryOf(a.dir, 'T-10') }), 'dev')
})

test('main / stand: landed, then tagged — one coarse band', () => {
  const { a } = repo()
  a.write('apps/x.ts', 'x'); a.commit('Work\n\nTask: T-10'); a.push()
  fetchAll(a.dir)
  assert.equal(taskLifecycle(a.dir, 'T-10'), 'finalized')
  assert.equal(boardLifecycle(a.dir, 'T-10'), 'main')
  a.git(['tag', 'v0.1.0']); a.git(['push', '-q', 'origin', 'v0.1.0']); fetchAll(a.dir)
  assert.equal(boardLifecycle(a.dir, 'T-10'), 'stand')
  assert.equal(collapseBoardState('stand'), 'finalized')
})

test('INVARIANT: collapseBoardState(boardLifecycle) === taskLifecycle for every task in a mixed repo', () => {
  const { a } = repo()
  a.write('tasks/P01/T-11-dep.md', BRIEF('T-11').replace('depends_on: []', 'depends_on: [T-10]').replace('screens: [login]', 'screens: []'))
  a.write('acceptance/T-11.spec.ts', '// spec')
  a.write('apps/y.ts', 'y'); a.commit('Landed\n\nTask: T-10'); a.push()
  a.git(['push', '-q', 'origin', 'HEAD:refs/heads/task/T-11-work']); fetchAll(a.dir)
  for (const t of deriveState({ cwd: a.dir }).tasks) {
    const bs = boardLifecycle(a.dir, t.id, { state: t })
    assert.equal(collapseBoardState(bs), taskLifecycle(a.dir, t.id), `${t.id}: board ${bs} must collapse to its coarse state`)
  }
})
