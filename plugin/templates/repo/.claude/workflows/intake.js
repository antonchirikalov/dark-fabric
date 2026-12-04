export const meta = {
  name: 'factory-intake',
  description: 'Dark fabric Intake: snapshot a Confluence requirement page and its mockups into an oracle branch for operator signature',
  phases: [{ title: 'Config' }, { title: 'Intake' }],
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
const CONFIG = { type: 'object', required: ['intake'], properties: { intake: { type: 'object' } } }
const INTAKE = {
  type: 'object', required: ['outcome', 'branch', 'reqs', 'screens'],
  properties: {
    outcome: { enum: ['pushed', 'unchanged'] }, branch: { type: 'string' },
    reqs: { type: 'array', items: { type: 'string' } }, screens: { type: 'array', items: { type: 'string' } },
  },
}

if (!args || !args.page) return { error: 'args.page (Confluence page id) is required, e.g. {"page": "100000001"}' }

const cfg = await agent(`Run \`${F} state --with-bands --json\` from the repository root and return {"intake": <the bands.stages.intake object>}.`,
  { label: 'config', phase: 'Config', model: 'haiku', effort: 'low', schema: CONFIG })
if (!cfg) return { error: 'could not read factory bands config' }
const i = cfg.intake
const r = await agent([
  `Reasoning effort: ${i.effort}. Narration: off — state results, skip the play-by-play.`,
  `Use the ${skillName(i.skill)} skill.`,
  `Confluence page ${args.page}.`,
  args.screens ? `Limit this intake to screens: ${args.screens.join(', ')} and the requirements they show.` : 'Take every requirement row and mockup on the page.',
  `Work on branch intake/${args.page} (create it from origin/main). Push it. Do not merge it: the operator reviews and signs the oracle.`,
].join('\n'), { label: 'intake', phase: 'Intake', agentType: i.agent, model: i.model, effort: i.effort, schema: INTAKE, isolation: 'worktree' })

return {
  ...r,
  next: r && r.outcome === 'pushed'
    ? `Operator: review ${r.branch}, then squash-merge it into main as a commit signed with your operator key (dark-fabric skill, "Operator playbook").`
    : null,
}
