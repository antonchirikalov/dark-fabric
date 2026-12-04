import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { git } from '../../lib/git.mjs'

export function makeRemote() {
  const root = mkdtempSync(join(tmpdir(), 'df-'))
  const remote = join(root, 'origin.git')
  git(root, ['init', '-q', '--bare', '-b', 'main', remote])
  return { root, remote, clone: (name) => cloneAs(root, remote, name) }
}

function cloneAs(root, remote, name) {
  const dir = join(root, name)
  git(root, ['clone', '-q', remote, dir])
  git(dir, ['config', 'user.email', `${name}@test.invalid`])
  git(dir, ['config', 'user.name', name])
  git(dir, ['config', 'commit.gpgsign', 'false'])
  git(dir, ['checkout', '-q', '-B', 'main'])
  return {
    dir,
    write(path, content) {
      const p = join(dir, path)
      mkdirSync(dirname(p), { recursive: true })
      writeFileSync(p, content)
    },
    commit(msg) {
      git(dir, ['add', '-A'])
      git(dir, ['commit', '-q', '--allow-empty', '-m', msg])
      return git(dir, ['rev-parse', 'HEAD'])
    },
    push(ref = 'main') { git(dir, ['push', '-q', 'origin', ref]) },
    git: (a, o) => git(dir, a, o),
  }
}
