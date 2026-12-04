import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, dirname, relative } from 'node:path'

const BEGIN = '<!-- dark-fabric:begin -->'
const END = '<!-- dark-fabric:end -->'
const SPECIAL = new Set(['CLAUDE.factory.md'])
const MANAGED = (rel) => rel.startsWith('.claude/workflows/') || rel.startsWith('.github/workflows/factory-')
// [path in the plugin, path under factory/ in the target repo]; the plugin keeps the CLI in cli/ because a top-level bin/ is rejected by hosted-plugin review
const CLI_PARTS = [['cli', 'bin'], ['lib', 'lib'], ['hooks/guard.mjs', 'hooks/guard.mjs'], ['package.json', 'package.json'], ['package-lock.json', 'package-lock.json']]
const GUARD = 'node "$CLAUDE_PROJECT_DIR/factory/hooks/guard.mjs"'
const IGNORE = ['factory-out/', 'factory/node_modules/']

export const CHECKLIST = [
  'Create a PRIVATE GitHub repository and push this repo to it (plain git; the factory never calls the GitHub API).',
  'Generate the operator SSH signing key and a CI SSH signing key; put both public keys in factory/allowed_signers with principals "operator" and "ci".',
  'Create a GitHub environment named "factory-signing" restricted to deployment branch main, and add the CI private key there as the secret FACTORY_CI_SIGNING_KEY (NOT as a repository secret).',
  'Set Settings -> Actions -> Workflow permissions to read-only by default.',
  'Protect main: no force-push, no deletion, pushes restricted to the operator and the Land deploy key.',
  'Edit factory/bands.yaml if needed (launch Claude Code with FACTORY_OPERATOR=1 when you edit protected files yourself; commit with `git commit -S`), then commit everything signed: git commit -S -m "factory: init" && git push.',
  'Run /factory-intake <confluence page id> on the desktop app, review the intake branch, merge it signed.',
  'Start the loops: /loop 30m /factory-architect, /loop /factory-ship, /loop 10m /factory-land.',
]

const walk = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n)
  return statSync(p).isDirectory() ? walk(p) : [p]
})

function put(target, rel, content, report) {
  const dst = join(target, rel)
  const was = existsSync(dst) ? readFileSync(dst, 'utf8') : null
  if (was === content) return
  mkdirSync(dirname(dst), { recursive: true })
  writeFileSync(dst, content)
  ;(was === null ? report.created : report.updated).push(rel)
}

export function initRepo(target, { pluginRoot, force = false }) {
  const report = { created: [], updated: [], skipped: [] }
  const tpl = join(pluginRoot, 'templates', 'repo')
  if (!existsSync(tpl)) throw new Error('templates not found: run init from the plugin, not from an installed factory/ copy')

  for (const src of walk(tpl)) {
    const rel = relative(tpl, src)
    if (SPECIAL.has(rel)) continue
    if (existsSync(join(target, rel)) && !force && !MANAGED(rel)) { report.skipped.push(rel); continue }
    put(target, rel, readFileSync(src, 'utf8'), report)
  }

  for (const [from, to] of CLI_PARTS) {
    const src = join(pluginRoot, from)
    const files = statSync(src).isDirectory() ? walk(src) : [src]
    for (const f of files) put(target, join('factory', to, relative(src, f)), readFileSync(f, 'utf8'), report)
  }

  const claudePath = join(target, 'CLAUDE.md')
  const block = `${BEGIN}\n${readFileSync(join(tpl, 'CLAUDE.factory.md'), 'utf8').trimEnd()}\n${END}`
  const claude = existsSync(claudePath) ? readFileSync(claudePath, 'utf8') : ''
  const nextClaude = claude.includes(BEGIN)
    ? claude.replace(new RegExp(`${BEGIN}[\\s\\S]*?${END}`), () => block)
    : `${claude}${claude && !claude.endsWith('\n') ? '\n' : ''}${claude ? '\n' : ''}${block}\n`
  put(target, 'CLAUDE.md', nextClaude, report)

  const giPath = join(target, '.gitignore')
  const gi = existsSync(giPath) ? readFileSync(giPath, 'utf8') : ''
  const missing = IGNORE.filter((l) => !gi.split('\n').includes(l))
  if (missing.length) put(target, '.gitignore', `${gi}${gi && !gi.endsWith('\n') ? '\n' : ''}${missing.join('\n')}\n`, report)

  const setPath = join(target, '.claude', 'settings.json')
  const settings = existsSync(setPath) ? JSON.parse(readFileSync(setPath, 'utf8')) : {}
  settings.hooks ??= {}
  settings.hooks.PreToolUse ??= []
  if (!settings.hooks.PreToolUse.some((h) => (h.hooks ?? []).some((x) => x.command?.includes('factory/hooks/guard.mjs')))) {
    settings.hooks.PreToolUse.push({ matcher: 'Edit|Write|MultiEdit|NotebookEdit', hooks: [{ type: 'command', command: GUARD }] })
  }
  put(target, '.claude/settings.json', JSON.stringify(settings, null, 2) + '\n', report)

  return { ...report, checklist: CHECKLIST }
}
