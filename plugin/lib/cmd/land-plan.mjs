import { args, emit } from '../args.mjs'
import { landPlan } from '../plan.mjs'

export async function main(argv, io) {
  args(argv)
  emit(io, landPlan(io.cwd))
  return 0
}
