export const meta = {
  name: 'factory-architect',
  description: 'Dark fabric Architect: design/briefs/ADRs for uncovered requirements and bounced tasks, then acceptance tests per brief; each contract-graded',
  phases: [{ title: 'Plan' }, { title: 'Design' }, { title: 'Acceptance' }, { title: 'Contract grade' }, { title: 'Close' }],
}

const F = 'node factory/bin/factory.mjs'
// Plugin skills are namespaced; a bare name can also match the repo's own workflow skill of the same name.
// Stage skills are named factory-<stage>-stage: a skill that shares its name with a plugin command
// is shadowed by the command. Legacy names in an operator-owned bands.yaml map to the stage skill.
const LEGACY_SKILLS = { 'factory-intake': 'factory-intake-stage', 'factory-architect': 'factory-architect-stage', 'factory-land': 'factory-land-stage' }
const skillName = (s) => {
  const bare = s.replace(/^dark-fabric:/, '')
  return s.includes(':') && !s.startsWith('dark-fabric:') ? s : `dark-fabric:${LEGACY_SKILLS[bare] ?? bare}`
}
const OK = { type: 'object', required: ['ok'], properties: { ok: { type: 'boolean' } } }
const PLAN = {
  type: 'object', required: ['instance', 'stages', 'rework', 'design', 'acceptance'],
  properties: {
    instance: { type: 'string' }, stages: { type: 'object' }, rework: { type: 'object' }, thresholds: { type: 'object' },
    design: { type: ['object', 'null'] },
    acceptance: { type: 'array', items: { type: 'object', required: ['id', 'task', 'path'], properties: { id: { type: 'string' }, task: { type: 'string' }, path: { type: 'string' } } } },
  },
}
const WORK = {
  type: 'object', required: ['outcome', 'branch', 'sha'],
  properties: {
    outcome: { enum: ['pushed', 'nothing-to-do', 'stopped'] }, branch: { type: 'string' }, sha: { type: 'string' },
    briefs: { type: 'array', items: { type: 'string' } }, adrs_proposed: { type: 'array', items: { type: 'string' } },
  },
}
const GRADE = {
  type: 'object', required: ['verdict', 'determinate_fix', 'findings'],
  properties: {
    verdict: { enum: ['SHIP', 'SHIP_WITH_FIXES', 'DO_NOT_SHIP'] }, determinate_fix: { type: 'boolean' },
    findings: { type: 'array', items: { type: 'object', required: ['severity', 'message'], properties: { severity: { type: 'string' }, message: { type: 'string' } } } },
  },
}
const head = (effort, extra = '') => `Reasoning effort: ${effort}. Narration: off — state results, skip the play-by-play${extra}.`
const cli = (cmd, label, phase) =>
  agent(`Run \`${F} ${cmd}\` from the repository root. Return {"ok": true} if it exited 0, otherwise {"ok": false}.`, { label, phase, model: 'haiku', effort: 'low', schema: OK })

phase('Plan')
const plan = await agent(`Run \`${F} architect-plan --json\` from the repository root and return its JSON output unchanged.`,
  { label: 'architect-plan', phase: 'Plan', model: 'haiku', effort: 'low', schema: PLAN })
if (!plan || (!plan.design && plan.acceptance.length === 0)) return { instance: plan ? plan.instance : null, results: [], escalations: [] }
const st = plan.stages

function design(item, findings) {
  const a = st.architect
  return agent([
    head(a.effort),
    `Use the ${skillName(a.skill)} skill.`,
    `Work item ${item.id} on branch task/${item.id}-design (check out the existing branch, created at origin/main).`,
    `Requirements with no brief yet: ${item.uncovered.join(', ') || 'none'}.`,
    `Bounced tasks needing re-architecture: ${item.outcomes.length ? JSON.stringify(item.outcomes) : 'none'}.`,
    findings ? `Fix exactly these contract-grade findings:\n${JSON.stringify(findings, null, 2)}` : '',
    'Escalate one-way doors and oracle conflicts as ADRs with status: proposed and escalated: true. Push, then return the schema.',
  ].filter(Boolean).join('\n'), { label: `design:${item.id}`, phase: 'Design', agentType: a.agent, model: a.model, effort: a.effort, schema: WORK, isolation: 'worktree' })
}

function acceptance(item, findings) {
  const a = st.acceptance
  return agent([
    head(a.effort),
    `Use the ${skillName(a.skill)} skill.`,
    `Write acceptance/${item.task}.spec.ts for brief ${item.path} on branch task/${item.id}-acc-${item.task} (check out the existing branch, created at origin/main).`,
    'You are not the implementer. The spec must fail on current origin/main (RED) and pass only when the brief is met.',
    findings ? `Fix exactly these contract-grade findings:\n${JSON.stringify(findings, null, 2)}` : '',
    'Push, then return the schema.',
  ].filter(Boolean).join('\n'), { label: `acceptance:${item.id}`, phase: 'Acceptance', agentType: a.agent, model: a.model, effort: a.effort, schema: WORK, isolation: 'worktree' })
}

function contractGrade(item, work, kind) {
  const g = st.grade
  return agent([
    head(g.effort, '; the findings list stays complete'),
    `Use the ${skillName(g.skill)} skill in CONTRACT mode (${kind}).`,
    `Grade work item ${item.id} at ${work.sha} on ${work.branch}. Grader slot: 1.`,
    `Record the verdict with \`${F} grade write ${item.id} --sha ${work.sha} --file <path>\`, then return the same verdict.`,
  ].join('\n'), { label: `grade:${item.id}`, phase: 'Contract grade', agentType: g.agent, model: g.model, effort: g.effort, schema: GRADE })
}

async function produce(item, kind, run) {
  try {
    let findings = null
    for (let n = 0; n < plan.rework.max; n++) {
      const w = await run(item, findings)
      if (!w) return await closeInfra(item, kind)
      if (w.outcome === 'nothing-to-do') {
        await cli(`claim release ${item.id}`, `release:${item.id}`, 'Close')
        return { id: item.id, kind, outcome: 'nothing-to-do' }
      }
      if (w.outcome === 'stopped') break
      const g = await contractGrade(item, w, kind)
      if (g && g.verdict === 'SHIP') return { id: item.id, kind, outcome: 'ready', branch: w.branch, adrs_proposed: w.adrs_proposed || [] }
      findings = g ? g.findings : [{ severity: 'blocker', message: 'grader returned nothing' }]
    }
    await cli(`close ${item.id} --outcome escalate --instance ${plan.instance} --cause attempts_exhausted`, `close:${item.id}`, 'Close')
    return { id: item.id, kind, outcome: 'escalate' }
  } catch (e) {
    // An agent call threw: never leave the claim held.
    return await closeInfra(item, kind)
  }
}

async function closeInfra(item, kind) {
  try { await cli(`close ${item.id} --outcome infra --instance ${plan.instance} --cause H`, `close:${item.id}`, 'Close') } catch (e) { log(`close ${item.id} failed: ${e}`) }
  return { id: item.id, kind, outcome: 'infra' }
}

const items = [
  ...(plan.design ? [{ item: plan.design, kind: 'design', run: design }] : []),
  ...plan.acceptance.map((item) => ({ item, kind: 'acceptance', run: acceptance })),
]
const results = await pipeline(items, (x) => produce(x.item, x.kind, x.run))
const escalations = results.filter(Boolean).flatMap((r) => r.adrs_proposed || [])
if (escalations.length) log(`escalated to operator: ${escalations.join(', ')}`)
return { instance: plan.instance, results, escalations }
