import { args, emit } from '../args.mjs'
import { fetchAll } from '../git.mjs'
import { deriveState } from '../state.mjs'
import { loadBands } from '../bands.mjs'

export async function main(argv, io) {
  const { values } = args(argv, { 'no-fetch': { type: 'boolean' }, 'with-bands': { type: 'boolean' } })
  if (!values['no-fetch']) fetchAll(io.cwd)
  const bands = loadBands({ cwd: io.cwd })
  const state = deriveState({ cwd: io.cwd, staleAfterHours: bands.claims?.stale_after_hours ?? 4 })
  emit(io, values['with-bands'] ? { ...state, bands } : state)
  return 0
}
