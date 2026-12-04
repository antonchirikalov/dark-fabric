import { spawnSync } from 'node:child_process'
import { parse } from 'yaml'
import { tryGit } from '../git.mjs'

export function loadGates(cwd, ref = 'origin/main') {
  const r = tryGit(cwd, ['show', `${ref}:factory/gates.yaml`])
  return r.ok ? parse(r.out) ?? {} : {}
}

export function runGate(cwd, command, vars = {}) {
  const cmd = Object.entries(vars).reduce((c, [k, v]) => c.replaceAll(`{${k}}`, v), command)
  const r = spawnSync('sh', ['-c', cmd], { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 45 * 60 * 1000 })
  return { cmd, exit: r.status ?? 1, stdout: r.stdout ?? '', stderr: (r.stderr ?? '').slice(-4000) }
}

function failedFiles(suites, acc = new Set()) {
  for (const s of suites ?? []) {
    if ((s.specs ?? []).some((sp) => sp.ok === false)) acc.add(s.file)
    failedFiles(s.suites, acc)
  }
  return acc
}

export function parsePlaywright(stdout) {
  let report
  try {
    report = JSON.parse(stdout.slice(stdout.indexOf('{')))
  } catch {
    return { pass: false, passed: 0, failed: 0, total: 0, failed_files: [], reason: 'unparseable playwright JSON report' }
  }
  const s = report.stats ?? {}
  const passed = (s.expected ?? 0) + (s.flaky ?? 0)
  const failed = s.unexpected ?? 0
  const total = passed + failed
  const failed_files = [...failedFiles(report.suites)]
  if (total === 0) return { pass: false, passed, failed, total, failed_files, reason: 'ran 0 tests' }
  return { pass: failed === 0, passed, failed, total, failed_files, reason: failed ? `${failed} failed` : null }
}
