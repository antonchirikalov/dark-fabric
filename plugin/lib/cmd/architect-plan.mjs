import { args, emit } from '../args.mjs'
import { architectPlan } from '../plan.mjs'

export async function main(argv, io) {
  const { values } = args(argv, { instance: { type: 'string' } })
  emit(io, architectPlan(io.cwd, { instance: values.instance }))
  return 0
}
