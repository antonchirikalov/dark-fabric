import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseBrief, readBriefs, branchFor } from '../lib/brief.mjs'
import { parseAdr, readAdrs } from '../lib/adr.mjs'
import { makeRemote } from './helpers/gitfixture.mjs'
import { BRIEF } from './helpers/fixtures.mjs'

test('parseBrief fills defaults and derives kind', () => {
  const b = parseBrief(BRIEF('T-7'), 'tasks/P01-auth/T-7-login.md')
  assert.equal(b.kind, 'task')
  assert.equal(b.risk, 'normal')
  assert.equal(branchFor(b), 'task/T-7-login')
  assert.equal(parseBrief(BRIEF('A-2'), 'tasks/x/A-2-x.md').kind, 'architect')
})

test('parseBrief rejects status field and bad ids', () => {
  assert.throws(() => parseBrief(BRIEF('T-1', 'status: done\n'), 'p.md'), /status field is forbidden/)
  assert.throws(() => parseBrief(BRIEF('X-1'), 'p.md'), /id must match/)
  assert.throws(() => parseBrief('no frontmatter', 'p.md'), /missing frontmatter/)
})

test('readBriefs collects errors without dropping valid briefs', () => {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('tasks/P01-auth/T-1-login.md', BRIEF('T-1'))
  a.write('tasks/P01-auth/T-2-bad.md', BRIEF('T-2', 'status: pending\n'))
  a.write('tasks/README.md', '# tasks')
  a.commit('briefs')
  a.push()
  const { briefs, errors } = readBriefs(a.dir)
  assert.deepEqual(briefs.map((b) => b.id), ['T-1'])
  assert.equal(errors.length, 1)
  assert.match(errors[0].path, /T-2-bad/)
})

test('ADRs parse status and affects', () => {
  const adr = parseAdr('---\nid: ADR-001\nstatus: proposed\naffects: [T-1]\nescalated: true\n---\n# Stack\n', 'docs/adr/ADR-001-stack.md')
  assert.deepEqual([adr.id, adr.status, adr.affects, adr.escalated], ['ADR-001', 'proposed', ['T-1'], true])
  const r = makeRemote()
  const a = r.clone('a')
  a.write('docs/adr/ADR-001-stack.md', '---\nid: ADR-001\nstatus: accepted\naffects: []\n---\n')
  a.write('docs/adr/README.md', '# ADRs')
  a.commit('adr')
  a.push()
  assert.deepEqual(readAdrs(a.dir).adrs.map((x) => x.status), ['accepted'])
  assert.deepEqual(readAdrs(a.dir).errors, [])
})

test('readAdrs collects per-file errors without dropping good ADRs', () => {
  const r = makeRemote()
  const a = r.clone('a')
  a.write('docs/adr/ADR-001-stack.md', '---\nid: ADR-001\nstatus: accepted\n---\n')
  a.write('docs/adr/ADR-002-broken.md', '---\nid: ADR-two\n---\n')
  a.write('docs/adr/ADR-003-yaml.md', '---\nid: [unclosed\n---\n')
  a.commit('adrs')
  a.push()
  const { adrs, errors } = readAdrs(a.dir)
  assert.deepEqual(adrs.map((x) => x.id), ['ADR-001'])
  assert.deepEqual(errors.map((e) => e.path), ['docs/adr/ADR-002-broken.md', 'docs/adr/ADR-003-yaml.md'])
  assert.match(errors[0].message, /id must match ADR-<n>/)
})

test('parseBrief requires list fields to be arrays of strings', () => {
  for (const field of ['depends_on', 'files', 'decisions', 'requires', 'reqs', 'screens']) {
    const bad = BRIEF('T-1').replace(new RegExp(`^${field}: .*$`, 'm'), `${field}: T-9`)
    assert.throws(() => parseBrief(bad, 'p.md'), new RegExp(`p.md: ${field} must be a list of strings`), field)
  }
  assert.throws(() => parseBrief(BRIEF('T-1').replace('depends_on: []', 'depends_on: [1]'), 'p.md'), /depends_on must be a list of strings/)
  assert.throws(() => parseBrief(BRIEF('T-1').replace('files: ["apps/web/src/features/auth/**"]', 'files: [{a: 1}]'), 'p.md'), /files must be a list of strings/)
})
