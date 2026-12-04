import { parse } from 'yaml'
import { git } from './git.mjs'

export const MODELS = ['haiku', 'sonnet', 'opus', 'fable']
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']
const REQUIRED_STAGES = ['architect', 'acceptance', 'implement', 'grade', 'diagnose', 'land']

export function parseBands(text) {
  const b = parse(text) ?? {}
  const errs = []
  const need = (cond, msg) => { if (!cond) errs.push(msg) }
  need(b.version === 1, 'version must be 1')
  need(Array.isArray(b.pipeline) && b.pipeline.length > 0, 'pipeline must be a non-empty list')
  need(b.stages && typeof b.stages === 'object', 'stages is required')
  for (const name of REQUIRED_STAGES) {
    const s = b.stages?.[name]
    if (!s) { errs.push(`stages.${name} is required`); continue }
    need(typeof s.agent === 'string', `stages.${name}.agent is required`)
    need(typeof s.skill === 'string', `stages.${name}.skill is required`)
    const attempts = s.attempts ?? [{ model: s.model, effort: s.effort }]
    attempts.forEach((a, i) => {
      const at = s.attempts ? `stages.${name}.attempts[${i}]` : `stages.${name}`
      need(MODELS.includes(a.model), `${at}.model must be one of ${MODELS.join('|')} (got ${a.model})`)
      need(EFFORTS.includes(a.effort), `${at}.effort must be one of ${EFFORTS.join('|')} (got ${a.effort})`)
    })
  }
  need(Number.isInteger(b.lanes) && b.lanes >= 1, 'lanes must be an integer ≥ 1')
  need(Number.isInteger(b.rework?.max) && b.rework.max >= 1, 'rework.max must be an integer ≥ 1')
  need(Number.isInteger(b.rework?.attempts_cap) && b.rework.attempts_cap >= b.rework?.max, 'rework.attempts_cap must be ≥ rework.max')
  need(['ci', 'local'].includes(b.scoring?.mode), 'scoring.mode must be ci|local')
  for (const k of ['pixel_ssim_min', 'landmark_px'])
    need(typeof b.thresholds?.[k] === 'number', `thresholds.${k} must be a number`)
  if (errs.length) throw new Error(`invalid bands.yaml:\n- ${errs.join('\n- ')}`)
  return b
}

export function loadBands({ cwd, ref = 'origin/main' }) {
  return parseBands(git(cwd, ['show', `${ref}:factory/bands.yaml`]))
}

export function stageAttempt(bands, stage, n) {
  const s = bands.stages[stage]
  const list = s.attempts ?? [{ model: s.model, effort: s.effort }]
  const a = list[Math.min(n, list.length - 1)]
  return { model: a.model, effort: a.effort }
}
