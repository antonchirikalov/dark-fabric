export const meta = {
  name: 'factory-ship',
  description: 'Dark fabric Ship: claim lanes, then per lane refresh → implement → CI score → grade → rework/diagnose → close',
  phases: [
    { title: 'Plan' }, { title: 'Refresh' }, { title: 'Implement' }, { title: 'Score' },
    { title: 'Grade' }, { title: 'Diagnose' }, { title: 'Close' },
  ],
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
  type: 'object', required: ['instance', 'stages', 'rework', 'lanes'],
  properties: {
    instance: { type: 'string' }, stages: { type: 'object' }, rework: { type: 'object' }, thresholds: { type: 'object' },
    unmet: { type: 'array', items: { type: 'object', required: ['id', 'missing'], properties: { id: { type: 'string' }, missing: { type: 'array', items: { type: 'string' } } } } },
    lanes: { type: 'array', items: { type: 'object', required: ['id', 'path', 'branch', 'risk', 'refresh'], properties: {
      id: { type: 'string' }, title: { type: 'string' }, path: { type: 'string' }, branch: { type: 'string' },
      risk: { type: 'string' }, refresh: { type: 'boolean' },
    } } },
  },
}
const STOP = { enum: ['A', 'B', 'C', 'E'] }
const REFRESH = { type: 'object', required: ['outcome'], properties: { outcome: { enum: ['refreshed', 'unchanged', 'stopped'] }, stop_cause: STOP, note: { type: 'string' } } }
const IMPL = { type: 'object', required: ['outcome'], properties: { outcome: { enum: ['pushed', 'stopped'] }, sha: { type: 'string' }, stop_cause: STOP, note: { type: 'string' } } }
const SCORE = { type: 'object', required: ['found', 'pass', 'summary'], properties: { found: { type: 'boolean' }, pass: { type: 'boolean' }, summary: { type: 'string' } } }
const GRADE = {
  type: 'object', required: ['verdict', 'determinate_fix', 'findings'],
  properties: {
    verdict: { enum: ['SHIP', 'SHIP_WITH_FIXES', 'DO_NOT_SHIP'] }, determinate_fix: { type: 'boolean' },
    findings: { type: 'array', items: { type: 'object', required: ['severity', 'message'], properties: {
      severity: { type: 'string' }, message: { type: 'string' }, file: { type: 'string' }, line: { type: 'integer' },
    } } },
  },
}
const DIAG = { type: 'object', required: ['cause', 'evidence'], properties: { cause: { enum: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'] }, evidence: { type: 'string' } } }

// Diagnosis cause → lane outcome. D (determinate fix) and F (dispute) are handled inline.
const ROUTE = { D: 'escalate', A: 'rearchitect', B: 'rearchitect', C: 'rearchitect', G: 'rearchitect', E: 'question', H: 'parked', I: 'parked' }
const head = (effort, extra = '') => `Reasoning effort: ${effort}. Narration: off — state results, skip the play-by-play${extra}.`
const cli = (cmd, label, phase, schema, ask) =>
  agent(`Run \`${F} ${cmd}\` from the repository root. ${ask}`, { label, phase, model: 'haiku', effort: 'low', schema })

phase('Plan')
const plan = await cli('ship-plan --json', 'ship-plan', 'Plan', PLAN, 'Return its JSON output unchanged.')
if (!plan || plan.lanes.length === 0) {
  log('nothing claimable')
  return { instance: plan ? plan.instance : null, results: [], ...(plan && plan.unmet && plan.unmet.length ? { unmet: plan.unmet } : {}) }
}
const st = plan.stages
const tries = st.implement.attempts

function refresh(lane) {
  const a = st.architect
  return agent([
    head(a.effort),
    `Use the ${skillName(a.skill)} skill, section "Refresh".`,
    `Brief ${lane.path} (${lane.id}) predates changes on origin/main under its files or decisions.`,
    `On branch ${lane.branch} (create it from origin/main), update only that brief and set architected_against to the current origin/main sha. Push.`,
    'Return "unchanged" if nothing needed changing, or "stopped" with stop_cause if the task is no longer valid as written; when stopping, say in note what makes it invalid (the architect reads it).',
  ].join('\n'), { label: `refresh:${lane.id}`, phase: 'Refresh', agentType: a.agent, model: a.model, effort: a.effort, schema: REFRESH, isolation: 'worktree' })
}

function implement(lane, n, findings, refreshed) {
  const a = tries[Math.min(n, tries.length - 1)]
  return agent([
    head(a.effort),
    `Use the ${skillName(st.implement.skill)} skill.`,
    refreshed
      ? `Task ${lane.id}: brief ${lane.path} on branch ${lane.branch} (refreshed). Continue that branch.`
      : `Task ${lane.id}: brief ${lane.path} on origin/main. Branch ${lane.branch} (create it from origin/main if absent, otherwise continue it).`,
    `Attempt ${n + 1} of ${plan.rework.attempts_cap}.`,
    findings ? `Fix exactly these findings, nothing else:\n${JSON.stringify(findings, null, 2)}` : '',
    'Push the branch. Return the pushed HEAD sha, or outcome "stopped" with stop_cause if the brief cannot be implemented as written.',
    'When stopping, say in note exactly what blocks the brief: the failing check, the file outside files: that must change, and why. The architect re-briefs from that note.',
  ].filter(Boolean).join('\n'), {
    label: `implement:${lane.id}#${n + 1}`, phase: 'Implement',
    agentType: st.implement.agent, model: a.model, effort: a.effort, schema: IMPL, isolation: 'worktree',
  })
}

// Each wait (480 s) stays under the Bash tool's 600000 ms ceiling; 4 polls ≈ 32 min before declaring infra.
const SCORE_POLLS = 4
const scoreOnce = (lane, sha) =>
  cli(`score status ${lane.id} --sha ${sha} --wait 480`, `score:${lane.id}`, 'Score', SCORE,
    'Run it with a Bash timeout of 600000 ms. Return {found, pass, summary} from its JSON output.')
async function score(lane, sha) {
  for (let i = 0; i < SCORE_POLLS; i++) {
    const sc = await scoreOnce(lane, sha)
    if (sc && sc.found) return sc
  }
  return null
}

function grade(lane, sha, slot) {
  const g = st.grade
  return agent([
    head(g.effort, '; the findings list stays complete'),
    `Use the ${skillName(g.skill)} skill.`,
    `Grade ${lane.id} at commit ${sha} (brief ${lane.path}, branch ${lane.branch}). Grader slot: ${slot}.`,
    `You did not write this code. Record the verdict with \`${F} grade write ${lane.id} --sha ${sha} --file <path>\`, then return the same verdict.`,
  ].join('\n'), { label: `grade:${lane.id}:${slot}`, phase: 'Grade', agentType: g.agent, model: g.model, effort: g.effort, schema: GRADE })
}

function diagnose(lane, history) {
  const d = st.diagnose
  return agent([
    head(d.effort),
    `Use the ${skillName(d.skill)} skill.`,
    `Task ${lane.id} (brief ${lane.path}, branch ${lane.branch}) failed ${history.length} graded attempts:`,
    JSON.stringify(history, null, 2),
    'Choose exactly one cause A–I and give the evidence.',
  ].join('\n'), { label: `diagnose:${lane.id}`, phase: 'Diagnose', agentType: d.agent, model: d.model, effort: d.effort, schema: DIAG })
}

async function finish(lane, outcome, extra = {}) {
  const cause = extra.cause ? ` --cause ${extra.cause}` : ''
  // The note is the only place an implementer's or diagnostician's reason survives the lane; single-quote it for the shell.
  const note = extra.note ? ` --note '${String(extra.note).slice(0, 2000).replace(/'/g, "'\\''")}'` : ''
  const res = await cli(`close ${lane.id} --outcome ${outcome} --instance ${plan.instance}${cause}${note}`, `close:${lane.id}`, 'Close', OK,
    'Return {"ok": true} if it exited 0, otherwise {"ok": false}.')
  if (!res || !res.ok) {
    log(`close failed for ${lane.id} (${outcome})`)
    return { id: lane.id, outcome, ...extra, close_failed: true }
  }
  return { id: lane.id, outcome, ...extra }
}

async function attempt(lane, n, findings, refreshed) {
  const impl = await implement(lane, n, findings, refreshed)
  if (!impl) return { stop: 'H' }
  if (impl.outcome === 'stopped') return { stop: impl.stop_cause || 'G', note: impl.note }
  const sc = await score(lane, impl.sha)
  if (!sc || !sc.found) return { stop: 'H' }
  if (!sc.pass) return { sha: impl.sha, findings: [{ severity: 'blocker', message: `score failed: ${sc.summary}` }] }
  const graders = lane.risk === 'high' ? 2 : 1
  const gs = (await parallel(Array.from({ length: graders }, (_, i) => () => grade(lane, impl.sha, i + 1)))).filter(Boolean)
  if (gs.length < graders) return { stop: 'H' }
  if (gs.every((g) => g.verdict === 'SHIP')) return { ok: true, sha: impl.sha }
  return { sha: impl.sha, graders, verdicts: gs.map((g) => g.verdict), findings: gs.flatMap((g) => g.findings) }
}

async function runLane(lane) {
  try {
    return await runLaneInner(lane)
  } catch (e) {
    log(`lane ${lane.id} threw: ${e && e.message}`)
    return finish(lane, 'infra', { cause: 'H' })
  }
}

async function runLaneInner(lane) {
  let refreshed = false
  if (lane.refresh) {
    const r = await refresh(lane)
    if (!r) return finish(lane, 'infra', { cause: 'H' })
    if (r.outcome === 'stopped') return finish(lane, ROUTE[r.stop_cause || 'B'], { cause: r.stop_cause || 'B', note: r.note })
    refreshed = r.outcome === 'refreshed'
  }
  const history = []
  let findings = null
  let allowed = plan.rework.max
  for (let n = 0; n < plan.rework.attempts_cap; n++) {
    const r = await attempt(lane, n, findings, refreshed)
    if (r.ok) return finish(lane, 'ready', { sha: r.sha, attempts: n + 1 })
    if (r.stop) return finish(lane, r.stop === 'H' ? 'infra' : ROUTE[r.stop], { cause: r.stop, note: r.note })
    history.push(r)
    findings = r.findings
    if (history.length < allowed) continue
    if (history.length > plan.rework.max) break
    const d = await diagnose(lane, history)
    const cause = d ? d.cause : 'G'
    if (cause === 'D' && plan.rework.determinate_extra > 0) { allowed += plan.rework.determinate_extra; continue }
    if (cause === 'F') {
      // Tie-break only counts if the last attempt was graded (score passed) and SHIPs reach the required graders.
      const need = lane.risk === 'high' ? 2 : 1
      const prior = (r.verdicts || []).filter((v) => v === 'SHIP').length
      const tb = r.verdicts ? await grade(lane, r.sha, 'tiebreak') : null
      if (tb && tb.verdict === 'SHIP' && prior + 1 >= need) return finish(lane, 'ready', { sha: r.sha, attempts: n + 1 })
      return finish(lane, 'rearchitect', { cause, note: d && d.evidence })
    }
    return finish(lane, ROUTE[cause], { cause, note: d && d.evidence })
  }
  return finish(lane, 'escalate', { cause: 'attempts_exhausted' })
}

const results = await pipeline(plan.lanes, (lane) => runLane(lane))
await cli(`usage record --instance ${plan.instance} --output-tokens ${budget.spent()} --tasks ${plan.lanes.map((l) => l.id).join(',')}`,
  'usage', 'Close', OK, 'Return {"ok": true} if it exited 0, otherwise {"ok": false}.')
return { instance: plan.instance, results, ...(plan.unmet && plan.unmet.length ? { unmet: plan.unmet } : {}) }
