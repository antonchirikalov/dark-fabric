import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { checkL0 } from '../lib/score/l0.mjs'
import { landMerge } from '../lib/land.mjs'
import { checkRange } from '../lib/protect.mjs'
import { writeRecordRef } from '../lib/records.mjs'
import { patchId } from '../lib/patch.mjs'
import { makeRemote } from './helpers/gitfixture.mjs'
import { BRIEF } from './helpers/fixtures.mjs'

const BANDS = readFileSync(new URL('../templates/repo/factory/bands.yaml', import.meta.url), 'utf8').replace('mode: ci', 'mode: local')

// git C-quotes these without -z: "\303\251", "a\tb", "a\"b"
const ODD = ['.github/workflows/é.yml', '.github/workflows/a\tb.yml', '.github/workflows/a"b.yml']

function taskWith(path) {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('factory/bands.yaml', BANDS)
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1'))
  a.commit('seed')
  a.push()
  a.git(['checkout', '-q', '-b', 'task/T-1-login'])
  a.write(path, 'on: push\n')
  const tip = a.commit('T-1: sneak workflow')
  a.git(['push', '-q', 'origin', 'task/T-1-login'])
  return { r, a, tip }
}

for (const path of ODD) {
  const label = JSON.stringify(path)

  test(`checkL0 catches protected ${label}`, () => {
    const { a, tip } = taskWith(path)
    const r = checkL0(a.dir, { id: 'T-1', sha: tip, branch: 'task/T-1-login', briefPath: 'tasks/P01-auth/T-1-login.md' })
    assert.equal(r.pass, false)
    assert.ok(r.violations.includes(`${path}: protected path`), r.violations.join('\n'))
  })

  test(`landMerge refuses protected ${label}`, () => {
    const { a, tip } = taskWith(path)
    writeRecordRef(a.dir, `refs/scores/T-1/${tip}`, 'score-record.json', { pass: true })
    const base = a.git(['merge-base', tip, 'origin/main'])
    writeRecordRef(a.dir, `refs/grades/T-1/${tip}/1`, 'grade-record.json', { verdict: 'SHIP', patch_id: patchId(a.dir, base, tip) })
    const res = landMerge(a.dir, 'T-1')
    assert.equal(res.result, 'not-ready')
    assert.ok(res.reason.includes(`touches protected paths: ${path}`), res.reason)
  })

  test(`checkRange flags unsigned protected ${label}`, () => {
    const r = makeRemote()
    const a = r.clone('a')
    const key = join(r.root, 'k')
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key, '-C', 'operator'])
    const signers = join(r.root, 'allowed_signers')
    writeFileSync(signers, `operator namespaces="git" ${readFileSync(key + '.pub', 'utf8')}`)
    const base = a.commit('init')
    a.write(path, 'on: push\n')
    const bad = a.commit('sneaky')
    const res = checkRange(a.dir, base, bad, signers)
    assert.equal(res.ok, false)
    assert.deepEqual(res.violations[0].files, [path])
  })

  test(`checkRange flags a root commit adding protected ${label}`, () => {
    const r = makeRemote()
    const a = r.clone('a')
    const signers = join(r.root, 'allowed_signers')
    writeFileSync(signers, '')
    a.write(path, 'on: push\n')
    const root = a.commit('root')
    const res = checkRange(a.dir, null, root, signers)
    assert.equal(res.ok, false)
    assert.deepEqual(res.violations[0].files, [path])
  })
}
