import { args, emit } from '../args.mjs'
import { closeLane } from '../close.mjs'

export async function main(argv, io) {
  const { values, positionals: [id] } = args(argv, {
    outcome: { type: 'string' }, instance: { type: 'string' }, cause: { type: 'string' }, note: { type: 'string' },
  })
  if (!id || !values.outcome || !values.instance) {
    io.stderr.write('usage: factory close <ID> --outcome O --instance X [--cause C] [--note N]\n')
    return 64
  }
  emit(io, closeLane(io.cwd, { id, outcome: values.outcome, instance: values.instance, cause: values.cause, note: values.note }))
  return 0
}
