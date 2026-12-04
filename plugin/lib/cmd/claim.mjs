import { args, emit } from '../args.mjs'
import { takeClaim, releaseClaim, takeoverClaim, mintInstance } from '../claim.mjs'

export async function main(argv, io) {
  const { values, positionals: [action, id] } = args(argv, { instance: { type: 'string' }, 'stale-sha': { type: 'string' } })
  if (!['take', 'release', 'takeover'].includes(action) || !id) {
    io.stderr.write('usage: factory claim take|release|takeover <ID> [--instance X] [--stale-sha S]\n')
    return 64
  }
  const instance = values.instance ?? mintInstance()
  const res = action === 'take' ? takeClaim(io.cwd, id, instance)
    : action === 'release' ? releaseClaim(io.cwd, id)
    : takeoverClaim(io.cwd, id, values['stale-sha'], instance)
  emit(io, { id, instance, ...res })
  return res.result === 'lost' ? 1 : 0
}
