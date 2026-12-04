import { test } from 'node:test'
import assert from 'node:assert/strict'
import { takeClaim, releaseClaim, takeoverClaim, mintInstance } from '../lib/claim.mjs'
import { fetchAll } from '../lib/git.mjs'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { makeRemote } from './helpers/gitfixture.mjs'

function two() {
  const r = makeRemote()
  const a = r.clone('a')
  a.commit('init')
  a.push()
  const b = r.clone('b')
  fetchAll(a.dir)
  fetchAll(b.dir)
  return { a, b }
}

test('instance id is <host>-<8hex>', () => {
  assert.match(mintInstance(), /^[A-Za-z0-9-]+-[0-9a-f]{8}$/)
})

test('concurrent claims: exactly one wins', () => {
  const { a, b } = two()
  const ra = takeClaim(a.dir, 'T-1', 'host-aaaa')
  const rb = takeClaim(b.dir, 'T-1', 'host-bbbb')
  assert.deepEqual([ra.result, rb.result].sort(), ['claimed', 'lost'])
})

test('release then re-claim; takeover requires the judged sha', () => {
  const { a, b } = two()
  const first = takeClaim(a.dir, 'T-1', 'host-aaaa')
  assert.equal(releaseClaim(a.dir, 'T-1').result, 'released')
  assert.equal(releaseClaim(a.dir, 'T-1').result, 'absent')
  const second = takeClaim(b.dir, 'T-1', 'host-bbbb')
  assert.equal(second.result, 'claimed')
  assert.equal(takeoverClaim(a.dir, 'T-1', first.sha, 'host-cccc').result, 'lost')
  const third = takeoverClaim(a.dir, 'T-1', second.sha, 'host-cccc')
  assert.equal(third.result, 'claimed')
  assert.equal(a.git(['log', '-1', '--format=%s', third.sha]), 'claim: T-1 by host-cccc')
})

test('parallel CLI processes from two clones: exactly one claims', async () => {
  const { a, b } = two()
  const bin = fileURLToPath(new URL('../cli/factory.mjs', import.meta.url))
  const run = (dir, instance) => new Promise((resolve) => {
    const p = spawn(process.execPath, [bin, 'claim', 'take', 'T-9', '--instance', instance], { cwd: dir })
    let out = ''
    p.stdout.on('data', (d) => { out += d })
    p.on('close', (code) => resolve({ code, res: JSON.parse(out) }))
  })
  const [ra, rb] = await Promise.all([run(a.dir, 'host-aaaa'), run(b.dir, 'host-bbbb')])
  assert.deepEqual([ra.res.result, rb.res.result].sort(), ['claimed', 'lost'])
  assert.deepEqual([ra.code, rb.code].sort(), [0, 1])
})
