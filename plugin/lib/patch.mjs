import { git } from './git.mjs'

// Same patch id ⇒ same change, whatever base it sits on. Lets a grade survive a conflict-free rebase.
export function patchId(cwd, base, tip) {
  const diff = git(cwd, ['diff', '--full-index', base, tip])
  if (!diff) return ''
  return git(cwd, ['patch-id', '--stable'], { input: diff + '\n' }).split(' ')[0]
}
