// Pure, deterministic terminal render of a boardModel — columns side by side, one compact line per card
// (id ·pN + a state/blocker mark). Full card detail lives in the JSON/NDJSON export, not here: the TUI is
// the glanceable view. color:false ⇒ zero ANSI (byte-stable for snapshot tests and non-TTY pipes).
const MARK = { queue: '·', prep: '◦', dev: '⚙', review: '⟳', main: '✓', stand: '▲', accept: '★', deferred: '⊘' }
const COLOR = { queue: 90, prep: 34, dev: 33, review: 35, main: 32, stand: 36, accept: 32, deferred: 90 }
const STAGE_LABEL = { backlog: 'backlog', ship: 'SHIP', land: 'LAND', build: 'BUILD', accept: 'ACCEPT', parked: 'parked' }
const CAPTION = { queue: '', prep: 'claim', dev: 'implement', review: 'score+grade', main: 'merge', stand: 'vtag', accept: 'sign-off', deferred: 'out-of-wave' }

export function renderBoardTUI(board, { color = false, width = 16 } = {}) {
  const paint = (code, s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s)
  const pad = (s) => {
    const t = [...s]
    const body = t.length > width ? t.slice(0, width - 1).join('') + '…' : t.join('')
    return body.padEnd(width)
  }
  const cols = board.columns
  const byCol = Object.fromEntries(cols.map((c) => [c.key, board.cards.filter((cd) => cd.column === c.key)]))
  const rows = Math.max(0, ...cols.map((c) => byCol[c.key].length))
  const lines = []
  lines.push(paint(90, `dark-fabric · pipeline · ${board.head ? board.head.slice(0, 7) : '—'} · ${board.asOf}`))
  // Factory stage band: contiguous same-stage columns are grouped under their stage label. The active
  // pipeline stages (SHIP/LAND/BUILD/ACCEPT) get a centred label with ─ fill and a │ right border; the
  // quiet ends (backlog/parked) stay left-aligned and plain, so the eye lands on where work is moving.
  const ACTIVE_STAGE = new Set(['ship', 'land', 'build', 'accept'])
  const bandCells = []
  let i = 0
  while (i < cols.length) {
    let j = i
    while (j + 1 < cols.length && cols[j + 1].stage === cols[i].stage) j++
    const span = (j - i + 1) * width + (j - i) // k cells + (k-1) single-space gaps
    const label = STAGE_LABEL[cols[i].stage] ?? (cols[i].stage || '').toUpperCase()
    const last = j + 1 >= cols.length
    const inner = span - (last ? 0 : 1) // reserve one char for the │ right border unless this is the last run
    let body
    if (ACTIVE_STAGE.has(cols[i].stage)) {
      const text = ` ${label} `
      const fill = Math.max(0, inner - text.length)
      const l = Math.floor(fill / 2)
      body = '─'.repeat(l) + text + '─'.repeat(fill - l)
    } else {
      body = (' ' + label).padEnd(inner)
    }
    bandCells.push(paint(90, body + (last ? '' : '│')))
    i = j + 1
  }
  lines.push(bandCells.join(' '))
  lines.push(cols.map((c) => paint(COLOR[c.key], pad(`${c.name} (${c.count})`))).join(' '))
  lines.push(cols.map((c) => paint(COLOR[c.key], pad(CAPTION[c.key] ?? ''))).join(' '))
  lines.push(cols.map(() => '─'.repeat(width)).join(' '))
  for (let i = 0; i < rows; i++) {
    lines.push(cols.map((c) => {
      const cd = byCol[c.key][i]
      if (!cd) return ' '.repeat(width)
      const mark = cd.blocker ? '⚠' : (MARK[c.key] ?? '·')
      return paint(COLOR[c.key], pad(`${cd.id} ·p${cd.priority ?? '?'} ${mark}`))
    }).join(' '))
  }
  if (board.errors && board.errors.length) lines.push(paint(31, `⚠ ${board.errors.length} model error(s)`))
  return lines.join('\n') + '\n'
}
