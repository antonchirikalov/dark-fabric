import { test } from 'node:test'
import assert from 'node:assert/strict'
import { run } from '../lib/cli.mjs'
import { captureIO } from './helpers/io.mjs'

test('version prints the package version', async () => {
  const io = captureIO()
  assert.equal(await run(['version'], io), 0)
  assert.match(io.out, /^\d+\.\d+\.\d+\n$/)
})

test('unknown command exits 64 and prints usage', async () => {
  const io = captureIO()
  assert.equal(await run(['nope'], io), 64)
  assert.match(io.err, /usage: factory </)
})

test('a throwing command exits 1 with the command name', async () => {
  const io = captureIO('/definitely/not/a/dir')
  assert.equal(await run(['state', '--no-fetch'], io), 1)
  assert.match(io.err, /^factory state: /)
})
