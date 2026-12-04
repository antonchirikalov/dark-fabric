#!/usr/bin/env node
// PreToolUse guard: agents may never edit operator-owned paths. Exit 2 blocks the tool call.
import { readFileSync, existsSync, realpathSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { relative, resolve, dirname, join, sep } from 'node:path'
import { isProtected } from '../lib/protected.mjs'

const block = (msg) => { process.stderr.write(`dark-fabric: ${msg}\n`); process.exit(2) }

let input
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}')
  if (!input || typeof input !== 'object') throw new Error('not an object')
} catch (e) {
  block(`malformed hook input (${e.message}); refusing the edit (fail closed).`)
}
const file = input.tool_input?.file_path ?? input.tool_input?.notebook_path
if (!file || process.env.FACTORY_OPERATOR === '1') process.exit(0)

// Absolute, normalized, symlink-resolved path (resolving the nearest existing ancestor for new files).
const abs = resolve(input.cwd ?? process.cwd(), String(file))
let dir = dirname(abs)
while (!existsSync(dir) && dirname(dir) !== dir) dir = dirname(dir)
const real = join(realpathSync(dir), relative(dir, abs))

// The repository that actually contains the file: worktrees have their own top level.
const toplevel = (d) => {
  try { return execFileSync('git', ['-C', d, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return null }
}
const realOr = (p) => { try { return realpathSync(p) } catch { return resolve(p) } }
const root = toplevel(realpathSync(dir)) ?? realOr(process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd())
const rel = relative(root, real).split(sep).join('/')

if (isProtected(rel)) {
  block(`${rel} is a protected path (operator-signed only). Do not edit it; if it must change, escalate with an ADR (status: proposed).`)
}
process.exit(0)
