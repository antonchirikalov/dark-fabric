export const meta = {
  name: 'factory-land',
  description: 'Dark fabric Land: merge scored and graded task branches into main one at a time; tag a version when a phase completes',
  phases: [{ title: 'Plan' }, { title: 'Merge' }, { title: 'Build' }],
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
const PLAN = {
  type: 'object', required: ['stages', 'ready', 'build'],
  properties: {
    stages: { type: 'object' }, rework: { type: 'object' }, thresholds: { type: 'object' },
    ready: { type: 'array', items: { type: 'object', required: ['id', 'branch'], properties: { id: { type: 'string' }, branch: { type: 'string' } } } },
    build: { type: 'object', required: ['due'], properties: { due: { type: 'boolean' }, version: { type: 'string' } } },
  },
}
const MERGE = { type: 'object', required: ['result'], properties: { result: { enum: ['merged', 'needs-rebase', 'not-ready'] }, sha: { type: 'string' }, reason: { type: 'string' } } }
const REBASE = { type: 'object', required: ['result'], properties: { result: { enum: ['pushed', 'conflict-unresolved'] }, sha: { type: 'string' } } }
const TAG = { type: 'object', required: ['result'], properties: { result: { enum: ['tagged', 'not-ready'] }, tag: { type: 'string' }, reason: { type: 'string' } } }
const cli = (cmd, label, phase, schema) =>
  agent(`Run \`${F} ${cmd}\` from the repository root and return its JSON output unchanged (it may exit non-zero; still return the JSON).`,
    { label, phase, model: 'haiku', effort: 'low', schema })

phase('Plan')
const plan = await cli('land-plan --json', 'land-plan', 'Plan', PLAN)
if (!plan) return { merged: [], rebased: [], skipped: [], tagged: null }
const st = plan.stages.land

const merged = [], rebased = [], skipped = []
for (const item of plan.ready) {
  const r = await cli(`land merge ${item.id}`, `merge:${item.id}`, 'Merge', MERGE)
  if (r && r.result === 'merged') { merged.push(item.id); continue }
  if (r && r.result === 'needs-rebase') {
    const rb = await agent([
      `Reasoning effort: ${st.effort}. Narration: off — state results, skip the play-by-play.`,
      `Use the ${skillName(st.skill)} skill.`,
      `Rebase ${item.branch} onto origin/main. Resolve conflicts preserving both sides' intent; never edit acceptance/**, oracle/** or factory/**.`,
      'Do not run gates or start containers: push with --force-with-lease and the scorer re-scores the new tip. Return conflict-unresolved only for a merge conflict you cannot resolve. Do not merge.',
    ].join('\n'), { label: `rebase:${item.id}`, phase: 'Merge', agentType: st.agent, model: st.model, effort: st.effort, schema: REBASE, isolation: 'worktree' })
    if (rb && rb.result === 'pushed') rebased.push(item.id)
    else skipped.push({ id: item.id, reason: 'conflict-unresolved' })
    continue
  }
  skipped.push({ id: item.id, reason: (r && r.reason) || 'no result' })
}

let tagged = null
if (plan.build.due) {
  const t = await cli(`build tag --version ${plan.build.version}`, 'tag', 'Build', TAG)
  if (t && t.result === 'tagged') tagged = t.tag
  else log(`build ${plan.build.version} not ready: ${t ? t.reason : 'no result'}`)
}
return { merged, rebased, skipped, tagged }
