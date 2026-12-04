import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseBands, loadBands, stageAttempt } from '../lib/bands.mjs'
import { makeRemote } from './helpers/gitfixture.mjs'

const TEMPLATE = new URL('../templates/repo/factory/bands.yaml', import.meta.url)
const text = readFileSync(TEMPLATE, 'utf8')

test('template bands.yaml is valid', () => {
  const b = parseBands(text)
  assert.equal(b.version, 1)
  assert.equal(b.defaults.narration, 'off')
  assert.equal(b.stages.grade.model, 'opus')
})

test('stageAttempt clamps to the last attempt', () => {
  const b = parseBands(text)
  assert.deepEqual(stageAttempt(b, 'implement', 0), { model: 'sonnet', effort: 'medium' })
  assert.deepEqual(stageAttempt(b, 'implement', 9), { model: 'opus', effort: 'high' })
  assert.deepEqual(stageAttempt(b, 'grade', 0), { model: 'opus', effort: 'high' })
})

test('invalid bands lists every problem', () => {
  const bad = text.replace('model: opus,   effort: high, graders', 'model: gpt4, effort: extreme, graders').replace('lanes: 4', 'lanes: 0')
  assert.throws(() => parseBands(bad), (e) => /stages\.grade\.model/.test(e.message) && /stages\.grade\.effort/.test(e.message) && /lanes/.test(e.message))
})

test('loadBands reads from origin/main, not the working tree', () => {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('factory/bands.yaml', text)
  a.commit('init')
  a.push()
  a.write('factory/bands.yaml', 'garbage: [')
  assert.equal(loadBands({ cwd: a.dir }).version, 1)
})
