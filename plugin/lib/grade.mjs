export const CAUSES = {
  A: 'instrument wrong or missing',
  B: 'stale or false premise in brief',
  C: 'task too big',
  D: 'implementation wrong; fix list determinate',
  E: 'needs an operator decision',
  F: 'grader/implementer dispute',
  G: 'other',
  H: 'harness defect (skill gap, flaky tool or environment)',
  I: 'grader defect (contradictory verdicts)',
}

const SEVERITIES = ['blocker', 'critical', 'high', 'medium', 'low']
const VERDICTS = ['SHIP', 'SHIP_WITH_FIXES', 'DO_NOT_SHIP']

export function validateGradeRecord(rec) {
  const errs = []
  for (const k of ['task', 'sha', 'model']) if (typeof rec[k] !== 'string' || !rec[k]) errs.push(`${k} is required`)
  if (!(Number.isInteger(rec.slot) && rec.slot >= 1) && rec.slot !== 'tiebreak') errs.push('slot must be an integer ≥ 1 or "tiebreak"')
  if (!VERDICTS.includes(rec.verdict)) errs.push(`verdict must be ${VERDICTS.join('|')}`)
  if (typeof rec.determinate_fix !== 'boolean') errs.push('determinate_fix must be boolean')
  if (!Array.isArray(rec.findings)) errs.push('findings must be an array')
  else rec.findings.forEach((f, i) => {
    if (!SEVERITIES.includes(f.severity)) errs.push(`findings[${i}].severity must be ${SEVERITIES.join('|')}`)
    if (typeof f.message !== 'string' || !f.message) errs.push(`findings[${i}].message is required`)
  })
  const blocking = (Array.isArray(rec.findings) ? rec.findings : []).filter((f) => f.severity === 'blocker' || f.severity === 'critical').length
  if (rec.verdict === 'SHIP' && blocking) errs.push('SHIP cannot carry blocker/critical findings')
  if (rec.verdict === 'DO_NOT_SHIP' && !blocking) errs.push('DO_NOT_SHIP needs at least one blocker/critical finding')
  return errs
}
