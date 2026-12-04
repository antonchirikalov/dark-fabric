import { git, gitZ } from '../git.mjs'
import { isProtected } from '../protected.mjs'
import { matchesAny } from '../glob.mjs'

const RULES = {
  task: { forbid: ['acceptance/**', 'docs/adr/**', '.claude/**', 'oracle/**'] },
  design: { allowOnly: ['docs/**', 'tasks/**', 'CLAUDE.md', '.claude/skills/project-*/**'] },
  acceptance: { allowOnly: ['acceptance/**'] },
}

export const kindOf = (id, branch) => (id.startsWith('T-') ? 'task' : /-acc-T-\d+$/.test(branch ?? '') ? 'acceptance' : 'design')

export function checkL0(cwd, { id, sha, branch, briefPath }) {
  const base = git(cwd, ['merge-base', sha, 'origin/main'])
  const files = gitZ(cwd, ['diff', '-z', '--no-renames', '--name-only', base, sha])
  const kind = kindOf(id, branch)
  const rule = RULES[kind]
  const violations = []
  for (const f of files) {
    if (isProtected(f)) violations.push(`${f}: protected path`)
    if (rule.forbid && matchesAny(f, rule.forbid)) violations.push(`${f}: not writable by ${kind} work`)
    if (kind === 'task' && f.startsWith('tasks/') && f !== briefPath) violations.push(`${f}: a task may only refresh its own brief`)
    if (rule.allowOnly && !matchesAny(f, rule.allowOnly)) violations.push(`${f}: outside ${kind} scope`)
  }
  if (files.length) {
    // exit 0 ⇔ at least one path is ignored
    let ignored = []
    try { ignored = gitZ(cwd, ['check-ignore', '--no-index', '-z', '--stdin'], { input: files.join('\0') + '\0' }) } catch { /* exit 1: none ignored */ }
    for (const f of ignored) violations.push(`${f}: tracked file matches .gitignore`)
  }
  return { pass: violations.length === 0, kind, base, files: files.length, violations }
}
