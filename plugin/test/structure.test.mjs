import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { parse } from 'yaml'
import { parseBands } from '../lib/bands.mjs'

const root = new URL('../', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8')
const fm = (text) => parse(/^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? '') ?? {}
const B = parseBands(read('templates/repo/factory/bands.yaml'))
// Plugin agents register as <plugin>:<agent>; the file is agents/<agent>.md.
const PREFIX = 'dark-fabric:'
const agentFile = (a) => a.replace(/^dark-fabric:/, '')

const SUPERPOWERS = {
  'factory-architect-stage': ['superpowers:brainstorming', 'superpowers:writing-plans'],
  'factory-acceptance': ['superpowers:test-driven-development'],
  'factory-implement': ['superpowers:test-driven-development', 'superpowers:verification-before-completion', 'superpowers:systematic-debugging'],
  'factory-grade': ['superpowers:requesting-code-review'],
  'factory-diagnose': ['superpowers:systematic-debugging'],
  'factory-land-stage': ['superpowers:receiving-code-review'],
  'factory-intake-stage': [],
}

test('every bands stage has an agent and a skill', () => {
  for (const [stage, s] of Object.entries(B.stages)) {
    assert.ok(s.agent.startsWith(PREFIX), `${stage}: agent ${s.agent} must carry the ${PREFIX} namespace`)
    assert.ok(existsSync(new URL(`agents/${agentFile(s.agent)}.md`, root)), `${stage}: agents/${agentFile(s.agent)}.md`)
    assert.ok(existsSync(new URL(`skills/${s.skill}/SKILL.md`, root)), `${stage}: skills/${s.skill}/SKILL.md`)
  }
})

test('agents: frontmatter, narration-off contract, skill pointer', () => {
  for (const s of Object.values(B.stages)) {
    const text = read(`agents/${agentFile(s.agent)}.md`)
    const meta = fm(text)
    assert.equal(meta.name, agentFile(s.agent))
    assert.ok(meta.description?.length > 20, `${s.agent}: description`)
    assert.match(text, /Narration off/, `${s.agent}: narration contract`)
    assert.match(text, new RegExp(`dark-fabric:${s.skill}`), `${s.agent}: must load its stage skill`)
    assert.doesNotMatch(text, /^model:/m, `${s.agent}: model comes from bands.yaml, not the agent file`)
  }
})

test('skills: frontmatter, superpowers references, prompt diet', () => {
  for (const [skill, refs] of Object.entries(SUPERPOWERS)) {
    const text = read(`skills/${skill}/SKILL.md`)
    assert.equal(fm(text).name, skill)
    for (const r of refs) assert.ok(text.includes(r), `${skill} must reference ${r}`)
    assert.ok(text.split('\n').length <= 150, `${skill} is over 150 lines`)
  }
  const corp = read('skills/dark-fabric/SKILL.md')
  for (const k of ['Operator playbook', 'bands.yaml', 'ADR', 'protected', 'superpowers']) assert.ok(corp.includes(k), `dark-fabric skill mentions ${k}`)
})

test('group commands drive the workflows and run doctor first', () => {
  for (const g of ['intake', 'architect', 'ship', 'land']) {
    const text = read(`commands/factory-${g}.md`)
    assert.ok(fm(text).description, `factory-${g}: description`)
    assert.ok(text.includes(`.claude/workflows/${g}.js`), `factory-${g} runs its workflow`)
    assert.ok(text.includes('factory/bin/factory.mjs doctor'), `factory-${g} runs doctor first`)
  }
  for (const c of ['init', 'doctor', 'status']) assert.ok(existsSync(new URL(`commands/factory-${c}.md`, root)))
})

test('factory-main protect job runs the landed check with a read-only persisted token', () => {
  const wf = parse(read('templates/repo/.github/workflows/factory-main.yml'))
  const job = wf.jobs.protect
  assert.deepEqual(job.permissions, { contents: 'read' })
  assert.equal(job.steps.find((s) => s.uses?.startsWith('actions/checkout')).with['persist-credentials'], true)
  const runs = job.steps.map((s) => s.run ?? '')
  const check = runs.findIndex((r) => r.includes('protect check'))
  const landed = runs.findIndex((r) => r.includes('protect landed'))
  assert.ok(check >= 0 && landed > check, 'landed runs after the signature check')
  const fetch = runs.slice(0, landed + 1).join('\n')
  assert.match(fetch, /refs\/scores\/\*/)
  assert.match(fetch, /refs\/grades\/\*/)
  for (const [name, j] of Object.entries(wf.jobs)) {
    if (name === 'protect') continue
    const co = j.steps.find((s) => s.uses?.startsWith('actions/checkout'))
    if (j.permissions?.contents !== 'write') assert.equal(co.with['persist-credentials'], false, `${name} keeps credentials off`)
  }
})

test('architect skill pins the requires: capability vocabulary', () => {
  const text = read('skills/factory-architect-stage/SKILL.md')
  const briefs = text.slice(text.indexOf('## Briefs'), text.indexOf('\n## ', text.indexOf('## Briefs') + 1))
  for (const c of ['git', 'node', 'docker', 'browser', 'display', 'ss_gateway']) assert.match(briefs, new RegExp(`\\b${c}\\b`), `lists ${c}`)
  assert.match(briefs, /P00-foundation[^\n]*\[git, node, docker\]/)
})

test('/factory-ship reports tasks skipped for missing capabilities', () => {
  assert.match(read('commands/factory-ship.md'), /unmet/)
})

test('no skill shares its name with a command (a command shadows the skill of the same name)', () => {
  const commands = readdirSync(new URL('commands/', root)).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, ''))
  const skills = readdirSync(new URL('skills/', root), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
  for (const s of skills) assert.ok(!commands.includes(s), `skills/${s} collides with commands/${s}.md`)
  for (const s of Object.values(B.stages)) assert.ok(!commands.includes(s.skill), `bands stage skill ${s.skill} collides with a command`)
})

test('workflows map legacy stage skill names from an existing bands.yaml', () => {
  for (const wf of ['architect', 'intake', 'land', 'ship']) {
    const text = read(`templates/repo/.claude/workflows/${wf}.js`)
    for (const g of ['intake', 'architect', 'land']) assert.ok(text.includes(`'factory-${g}': 'factory-${g}-stage'`), `${wf}.js maps factory-${g}`)
  }
})
