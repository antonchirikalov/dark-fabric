import { execFileSync } from 'node:child_process'

export function git(cwd, args, opts = {}) {
  return execFileSync('git', args, {
    cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, ...opts,
  }).trimEnd()
}

// NUL-separated output (-z) split into a list; names are never C-quoted.
export function gitZ(cwd, args, opts = {}) {
  const out = execFileSync('git', args, {
    cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, ...opts,
  })
  return out.split('\0').filter(Boolean)
}

export function tryGit(cwd, args, opts = {}) {
  try {
    return { ok: true, out: git(cwd, args, opts) }
  } catch (e) {
    return { ok: false, out: `${e.stdout ?? ''}${e.stderr ?? ''}` }
  }
}

// --prune is load-bearing: without it a released claim keeps answering from the local copy.
export function fetchAll(cwd) {
  git(cwd, ['fetch', '--prune', '--quiet', 'origin',
    '+refs/heads/*:refs/remotes/origin/*',
    '+refs/scores/*:refs/scores/*',
    '+refs/grades/*:refs/grades/*',
    '+refs/outcomes/*:refs/outcomes/*',
    '+refs/archive/*:refs/archive/*',
    '+refs/usage/*:refs/usage/*',
    '+refs/tags/*:refs/tags/*',
  ])
}
