import { args } from '../args.mjs'
import { fetchAll } from '../git.mjs'
import { boardModel, emitBoardJSON, emitBoardNDJSON } from '../board.mjs'
import { renderBoardTUI } from '../board-tui.mjs'

function frame(io, values) {
  if (!values['no-fetch']) fetchAll(io.cwd)
  const board = boardModel(io.cwd)
  if (values.json) return emitBoardJSON(board)
  if (values.ndjson) return emitBoardNDJSON(board)
  return renderBoardTUI(board, { color: values['no-color'] ? false : (values.color ?? Boolean(io.stdout.isTTY)) })
}

export async function main(argv, io) {
  const { values } = args(argv, {
    'no-fetch': { type: 'boolean' }, ndjson: { type: 'boolean' },
    watch: { type: 'boolean' }, interval: { type: 'string' }, color: { type: 'boolean' },
    'no-color': { type: 'boolean' },
  })
  if (!values.watch) { io.stdout.write(frame(io, values)); return 0 }
  // --watch: re-render on an interval into the alternate screen; q or Ctrl-C exits and restores the terminal.
  const ms = Math.max(1, Number(values.interval ?? 3)) * 1000
  const enter = '\x1b[?1049h\x1b[?25l', leave = '\x1b[?1049l\x1b[?25h\x1b[0m'
  io.stdout.write(enter)
  await new Promise((resolve) => {
    let timer = null, stopped = false
    const onData = (d) => { if (d.toString() === 'q' || d[0] === 3) stop() }
    const stop = () => {
      if (stopped) return
      stopped = true
      if (timer) clearInterval(timer)
      if (process.stdin.isTTY) { process.stdin.off('data', onData); process.stdin.setRawMode(false); process.stdin.pause() }
      process.off('SIGINT', stop)
      io.stdout.write(leave)
      resolve()
    }
    const draw = () => {
      try { io.stdout.write('\x1b[H\x1b[2J' + frame(io, values)) }
      catch (e) { io.stderr.write(`board --watch: ${e.message}\n`); stop() }
    }
    process.once('SIGINT', stop)
    if (process.stdin.isTTY) { process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.on('data', onData) }
    timer = setInterval(draw, ms)
    draw()
  })
  return 0
}
