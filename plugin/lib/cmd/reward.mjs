import { args, emit } from '../args.mjs'
import { fetchAll } from '../git.mjs'
import { loadBands } from '../bands.mjs'
import { mergedIds } from '../state.mjs'
import { assembleEpisode, computeReward } from '../reward.mjs'

export async function main(argv, io) {
  const { positionals: [action, id] } = args(argv)
  fetchAll(io.cwd)
  const w = loadBands({ cwd: io.cwd }).reward
  if (action === 'episode' && id) {
    const ep = assembleEpisode(io.cwd, id)
    emit(io, { ...ep, ...computeReward(ep, w) })
    return 0
  }
  if (action === 'report') {
    const ids = [...mergedIds(io.cwd, 'origin/main')].filter((x) => x.startsWith('T-'))
    const episodes = ids.map((x) => { const ep = assembleEpisode(io.cwd, x); return { ...ep, ...computeReward(ep, w) } })
    const mean = episodes.length ? episodes.reduce((s, e) => s + e.r, 0) / episodes.length : null
    emit(io, { n: episodes.length, mean_r: mean, episodes })
    return 0
  }
  io.stderr.write('usage: factory reward episode <ID> | factory reward report\n')
  return 64
}
