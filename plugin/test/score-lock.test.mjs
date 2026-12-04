import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { acquireScoreLock } from '../lib/score/run.mjs'

const fresh = () => {
  const lock = join(mkdtempSync(join(tmpdir(), 'df-lock-')), 'score.lock')
  process.env.FACTORY_SCORE_LOCK = lock
  return lock
}
// A pid that is certainly gone: a child that has already exited.
const deadPid = () => spawnSync(process.execPath, ['-e', '']).pid

test('score lock: acquire writes our pid, release removes it', () => {
  const lock = fresh()
  const release = acquireScoreLock()
  assert.equal(readFileSync(join(lock, 'pid'), 'utf8'), String(process.pid))
  release()
  assert.equal(existsSync(lock), false)
})

test('score lock: a lock left by a dead process is taken over', () => {
  const lock = fresh()
  mkdirSync(lock)
  writeFileSync(join(lock, 'pid'), String(deadPid()))
  const release = acquireScoreLock({ pollMs: 10 })
  assert.equal(readFileSync(join(lock, 'pid'), 'utf8'), String(process.pid))
  release()
})

test('score lock: a live holder makes us wait, then time out with its pid', () => {
  const lock = fresh()
  mkdirSync(lock)
  writeFileSync(join(lock, 'pid'), String(process.ppid))
  assert.throws(() => acquireScoreLock({ maxWaitMs: 50, pollMs: 10 }), new RegExp(`held by pid ${process.ppid}`))
  assert.equal(readFileSync(join(lock, 'pid'), 'utf8'), String(process.ppid), 'the holder keeps its lock')
})

test('score lock: release does not remove a lock someone else now holds', () => {
  const lock = fresh()
  const release = acquireScoreLock()
  writeFileSync(join(lock, 'pid'), String(process.ppid))
  release()
  assert.equal(existsSync(lock), true)
})
