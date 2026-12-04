import { args, emit } from '../args.mjs'
import { landMerge } from '../land.mjs'

export async function main(argv, io) {
  const { positionals: [action, id] } = args(argv)
  if (action !== 'merge' || !id) { io.stderr.write('usage: factory land merge <ID>\n'); return 64 }
  const res = landMerge(io.cwd, id)
  emit(io, res)
  return res.result === 'merged' ? 0 : 1
}
