import { args, emit } from '../args.mjs'
import { buildTag } from '../land.mjs'

export async function main(argv, io) {
  const { values, positionals: [action] } = args(argv, { version: { type: 'string' } })
  if (action !== 'tag' || !/^v\d+\.\d+\.\d+$/.test(values.version ?? '')) {
    io.stderr.write('usage: factory build tag --version vX.Y.Z\n')
    return 64
  }
  const res = buildTag(io.cwd, values.version)
  emit(io, res)
  return res.result === 'tagged' ? 0 : 1
}
