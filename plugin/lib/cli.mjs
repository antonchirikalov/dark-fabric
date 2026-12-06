const COMMANDS = {
  version: () => import('./cmd/version.mjs'),
  doctor: () => import('./cmd/doctor.mjs'),
  state: () => import('./cmd/state.mjs'),
  board: () => import('./cmd/board.mjs'),
  claim: () => import('./cmd/claim.mjs'),
  'ship-plan': () => import('./cmd/ship-plan.mjs'),
  'land-plan': () => import('./cmd/land-plan.mjs'),
  'architect-plan': () => import('./cmd/architect-plan.mjs'),
  score: () => import('./cmd/score.mjs'),
  mockup: () => import('./cmd/mockup.mjs'),
  grade: () => import('./cmd/grade.mjs'),
  close: () => import('./cmd/close.mjs'),
  usage: () => import('./cmd/usage.mjs'),
  reward: () => import('./cmd/reward.mjs'),
  land: () => import('./cmd/land.mjs'),
  build: () => import('./cmd/build.mjs'),
  protect: () => import('./cmd/protect.mjs'),
  init: () => import('./cmd/init.mjs'),
}

export async function run(argv, io) {
  const [cmd, ...rest] = argv
  const load = COMMANDS[cmd]
  if (!load) {
    io.stderr.write(`usage: factory <${Object.keys(COMMANDS).join('|')}> [args]\n`)
    return 64
  }
  try {
    const mod = await load()
    return (await mod.main(rest, io)) ?? 0
  } catch (e) {
    io.stderr.write(`factory ${cmd}: ${e.message}\n`)
    return 1
  }
}
