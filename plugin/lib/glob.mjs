export function globToRegExp(glob) {
  let re = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*') {
      if (glob[i + 1] === '*') {
        re += '.*'
        i++
        if (glob[i + 1] === '/') i++
      } else re += '[^/]*'
    } else if (c === '?') re += '[^/]'
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${re}$`)
}

export const matchesAny = (path, globs) => globs.some((g) => globToRegExp(g).test(path))

const staticPrefix = (glob) => glob.split(/[*?]/)[0]

export function globsOverlap(a, b) {
  const pa = staticPrefix(a), pb = staticPrefix(b)
  return pa.startsWith(pb) || pb.startsWith(pa)
}
