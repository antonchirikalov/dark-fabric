import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderBoardTUI } from '../lib/board-tui.mjs'

const BOARD = {
  asOf: '2026-12-05T10:00:00.000Z', head: 'd14deecabc0000',
  columns: [
    { key: 'queue', name: 'Queue', count: 1 }, { key: 'prep', name: 'Prep', count: 0 },
    { key: 'dev', name: 'Dev', count: 1 }, { key: 'review', name: 'Review', count: 0 },
    { key: 'main', name: 'In main', count: 1 }, { key: 'stand', name: 'On stand', count: 0 },
    { key: 'accept', name: 'Accepted', count: 0 }, { key: 'deferred', name: 'Deferred', count: 1 },
  ],
  cards: [
    { id: 'T-7', title: 'q', column: 'queue', priority: 2, blocker: null },
    { id: 'T-3', title: 'd', column: 'dev', priority: 1, blocker: null },
    { id: 'T-1', title: 'm', column: 'main', priority: 1, blocker: null },
    { id: 'T-9', title: 'x', column: 'deferred', priority: 4, blocker: 'dep T-1 not merged' },
  ],
  errors: [],
}

const STAGE_BY_KEY = {
  queue: 'backlog', prep: 'ship', dev: 'ship', review: 'ship',
  main: 'land', stand: 'build', accept: 'accept', deferred: 'parked',
}
const BOARD_WITH_STAGES = {
  ...BOARD,
  columns: BOARD.columns.map((c) => ({ ...c, stage: STAGE_BY_KEY[c.key] })),
}

test('renderBoardTUI shows a factory stage band (SHIP over prep/dev/review, LAND, BUILD)', () => {
  const out = renderBoardTUI(BOARD_WITH_STAGES, { color: false })
  const band = out.split('\n')[1] // header line is [0], band is [1]
  assert.match(band, /SHIP/)
  assert.match(band, /LAND/)
  assert.ok(band.indexOf('SHIP') < band.indexOf('LAND'), 'SHIP band segment precedes LAND')
  assert.match(band, /backlog/, 'backlog stage label is lowercase')
  assert.match(band, /parked/, 'parked stage label is lowercase')
  assert.ok(!band.includes('BACKLOG'), 'backlog is not uppercased')
  assert.ok(!band.includes('PARKED'), 'parked is not uppercased')
})

test('renderBoardTUI shows a per-column caption row with the factory action', () => {
  const out = renderBoardTUI(BOARD_WITH_STAGES, { color: false })
  const caption = out.split('\n')[3] // header[0], band[1], column names[2], caption[3]
  assert.match(caption, /claim/)
  assert.match(caption, /implement/)
  assert.match(caption, /score\+grade/)
  assert.match(caption, /merge/)
})

test('renderBoardTUI is deterministic, no ANSI when color:false, shows headers/counts/cards', () => {
  const out = renderBoardTUI(BOARD, { color: false })
  assert.equal(renderBoardTUI(BOARD, { color: false }), out, 'pure/deterministic')
  assert.ok(!out.includes('\x1b['), 'no ANSI escapes when color:false')
  assert.match(out, /Queue \(1\)/)
  assert.match(out, /In main \(1\)/)
  assert.match(out, /T-7 ·p2/)
  assert.match(out, /T-9 ·p4 ⚠/, 'a blocked card is marked with ⚠')
  assert.match(out, /d14deec/, 'header carries the short head sha')
})

test('renderBoardTUI emits ANSI when color:true', () => {
  assert.ok(renderBoardTUI(BOARD, { color: true }).includes('\x1b['))
})

test('renderBoardTUI truncates an over-wide cell with an ellipsis', () => {
  const b = {
    asOf: '2026-12-05T10:00:00.000Z', head: 'abcdef0',
    columns: [{ key: 'dev', name: 'Dev', count: 1 }],
    cards: [{ id: 'T-123456789012345', title: 'x', column: 'dev', priority: 1, blocker: null }],
    errors: [],
  }
  assert.ok(renderBoardTUI(b, { color: false }).includes('…'), 'a cell wider than width is truncated with …')
})
