import { parse } from 'yaml'
import { git } from './git.mjs'
import { lsTree } from './brief.mjs'

const FM = /^---\n([\s\S]*?)\n---/

export function parseAdr(text, path) {
  const m = FM.exec(text)
  if (!m) throw new Error(`${path}: missing frontmatter`)
  const fm = parse(m[1]) ?? {}
  if (!/^ADR-\d+$/.test(fm.id ?? '')) throw new Error(`${path}: id must match ADR-<n>`)
  return { id: fm.id, status: String(fm.status ?? 'proposed'), affects: fm.affects ?? [], escalated: fm.escalated === true, path }
}

export function readAdrs(cwd, ref = 'origin/main') {
  const adrs = [], errors = []
  for (const p of lsTree(cwd, ref, 'docs/adr/').filter((x) => /\/ADR-\d+[^/]*\.md$/.test(x))) {
    try {
      adrs.push(parseAdr(git(cwd, ['show', `${ref}:${p}`]), p))
    } catch (e) {
      errors.push({ path: p, message: e.message })
    }
  }
  return { adrs, errors }
}
