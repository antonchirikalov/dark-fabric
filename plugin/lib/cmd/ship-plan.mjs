import { args, emit } from '../args.mjs'
import { shipPlan } from '../plan.mjs'
import { buildProfile } from '../doctor.mjs'

export async function main(argv, io) {
  const { values } = args(argv, { caps: { type: 'string' }, instance: { type: 'string' } })
  const caps = values.caps ? values.caps.split(',') : buildProfile(undefined, io.cwd).caps
  emit(io, shipPlan(io.cwd, { caps, instance: values.instance }))
  return 0
}
