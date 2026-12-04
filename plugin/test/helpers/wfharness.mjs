import { readFileSync } from 'node:fs'

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
const FORBIDDEN = /\bDate\.now\(|\bMath\.random\(|\bnew Date\(\s*\)|\brequire\(|\bimport\s*\(/

// Runs a Workflow script with stubbed agent()/parallel()/pipeline(), recording every agent call.
export async function runWorkflow(url, { responder, args, spent = 1234 } = {}) {
  const src = readFileSync(url, 'utf8')
  if (FORBIDDEN.test(src)) throw new Error('workflow uses a forbidden API (Date.now/Math.random/new Date()/require/import())')
  const body = src.replace(/^export const meta\s*=/m, 'const meta =')
  const calls = []
  const agent = async (prompt, opts = {}) => {
    calls.push({ prompt, ...opts })
    return responder(opts.label ?? '', prompt, opts, calls)
  }
  const parallel = async (thunks) => Promise.all(thunks.map((t) => t().catch(() => null)))
  const pipeline = async (items, ...stages) => Promise.all(items.map(async (item, i) => {
    let v = item
    for (const s of stages) { try { v = await s(v, item, i) } catch { return null } }
    return v
  }))
  const noop = () => {}
  const budget = { total: null, spent: () => spent, remaining: () => Infinity }
  const workflow = async () => { throw new Error('nested workflows are not used by factory workflows') }
  const fn = new AsyncFunction('agent', 'parallel', 'pipeline', 'phase', 'log', 'args', 'budget', 'workflow', body)
  const result = await fn(agent, parallel, pipeline, noop, noop, args, budget, workflow)
  return { result, calls }
}

export function scripted(rules) {
  const table = rules.map(([re, v]) => [re, Array.isArray(v) ? [...v] : v])
  return (label, prompt, opts) => {
    for (const [re, v] of table) {
      if (!re.test(label)) continue
      if (Array.isArray(v)) {
        if (!v.length) throw new Error(`no scripted response left for ${label}`)
        return v.shift()
      }
      return typeof v === 'function' ? v(label, prompt, opts) : v
    }
    throw new Error(`unexpected agent call ${label}`)
  }
}

export function assertWorkflowHygiene(assert, calls) {
  for (const c of calls) {
    assert.ok(c.schema && c.schema.type === 'object', `${c.label}: every agent call needs an object schema`)
    assert.ok(['haiku', 'sonnet', 'opus', 'fable'].includes(c.model), `${c.label}: model ${c.model}`)
    assert.ok(['low', 'medium', 'high', 'xhigh', 'max'].includes(c.effort), `${c.label}: effort ${c.effort}`)
    if (c.agentType) assert.match(c.prompt, /^Reasoning effort: \w+\. Narration: off/, `${c.label}: stage prompt header`)
  }
}
