import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { ssim } from '../lib/score/ssim.mjs'
import { compareScreen, normalizeColor } from '../lib/score/visual.mjs'
import { captureScreen } from '../lib/visual-capture.mjs'
import { run } from '../lib/cli.mjs'
import { captureIO } from './helpers/io.mjs'

function img(w, h, fill) {
  const p = new PNG({ width: w, height: h })
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4
    const [r, g, b] = fill(x, y)
    p.data[i] = r; p.data[i + 1] = g; p.data[i + 2] = b; p.data[i + 3] = 255
  }
  return p
}
const stripes = (x) => (x % 16 < 8 ? [30, 64, 175] : [255, 255, 255])
const T = { pixel_ssim_min: 0.97, landmark_px: 4 }

function dirs() {
  const root = mkdtempSync(join(tmpdir(), 'df-vis-'))
  return { actual: join(root, 'actual'), oracle: join(root, 'oracle'), root }
}
function put(dir, screen, png, json) {
  mkdirSync(dir, { recursive: true })
  if (png) writeFileSync(join(dir, `${screen}.png`), PNG.sync.write(png))
  if (json) writeFileSync(join(dir, `${screen}.json`), JSON.stringify(json))
}

const EXPECTED = { screen: 'login', viewport: { width: 64, height: 32 }, landmarks: { button: { selector: '#login', box: { x: 10, y: 10, w: 40, h: 12 }, tokens: { 'background-color': '#1e40af' } } } }
const ACTUAL = { screen: 'login', landmarks: { button: { box: { x: 12, y: 9, w: 40, h: 12 }, tokens: { 'background-color': 'rgb(30, 64, 175)' } } } }

test('ssim: identical is 1, inverted is low', () => {
  const a = img(64, 32, stripes)
  assert.equal(ssim(a, img(64, 32, stripes)), 1)
  assert.ok(ssim(a, img(64, 32, (x) => stripes(x + 8))) < 0.5)
})

test('normalizeColor', () => {
  assert.equal(normalizeColor('rgb(30, 64, 175)'), '#1e40af')
  assert.equal(normalizeColor('#ABC'), '#aabbcc')
  assert.equal(normalizeColor('rgba(0, 0, 0, 0)'), 'transparent')
  assert.notEqual(normalizeColor('rgba(30, 64, 175, 0.5)'), '#1e40af')
  assert.equal(normalizeColor('rgba(30, 64, 175, 0.5)'), '#1e40af80')
  assert.equal(normalizeColor('rgba(30, 64, 175, 1)'), '#1e40af')
})

test('compareScreen passes within tolerances', () => {
  const d = dirs()
  put(d.oracle, 'login', img(64, 32, stripes), EXPECTED)
  put(d.actual, 'login', img(64, 32, stripes), ACTUAL)
  const r = compareScreen({ screen: 'login', actualDir: d.actual, oracleDir: d.oracle, thresholds: T })
  assert.deepEqual([r.pass, r.tokens_ok, r.landmarks_ok, r.reasons], [true, true, true, []])
})

test('compareScreen reports token, landmark, size and missing-file failures without throwing', () => {
  const d = dirs()
  put(d.oracle, 'login', img(64, 32, stripes), EXPECTED)
  put(d.actual, 'login', img(64, 30, stripes), { landmarks: { button: { box: { x: 30, y: 10, w: 40, h: 12 }, tokens: { 'background-color': '#1e3166' } } } })
  const r = compareScreen({ screen: 'login', actualDir: d.actual, oracleDir: d.oracle, thresholds: T })
  assert.equal(r.pass, false)
  assert.ok(r.reasons.some((x) => /size 64x30 != mockup 64x32/.test(x)))
  assert.ok(r.reasons.some((x) => /button.background-color/.test(x)))
  assert.ok(r.reasons.some((x) => /button.x: 30 vs 10/.test(x)))
  const m = compareScreen({ screen: 'register', actualDir: d.actual, oracleDir: d.oracle, thresholds: T })
  assert.equal(m.pass, false)
  assert.ok(m.reasons[0].startsWith('missing '))
})

test('compareScreen: corrupt PNG or JSON is an unreadable reason, not a throw', () => {
  const d = dirs()
  put(d.oracle, 'login', img(64, 32, stripes), EXPECTED)
  mkdirSync(d.actual, { recursive: true })
  writeFileSync(join(d.actual, 'login.png'), 'not a png')
  writeFileSync(join(d.actual, 'login.json'), JSON.stringify(ACTUAL))
  const r = compareScreen({ screen: 'login', actualDir: d.actual, oracleDir: d.oracle, thresholds: T })
  assert.equal(r.pass, false)
  assert.match(r.reasons[0], new RegExp(`^unreadable ${join(d.actual, 'login.png').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: `))
  put(d.actual, 'login', img(64, 32, stripes))
  writeFileSync(join(d.actual, 'login.json'), '{broken')
  const j = compareScreen({ screen: 'login', actualDir: d.actual, oracleDir: d.oracle, thresholds: T })
  assert.equal(j.pass, false)
  assert.match(j.reasons[0], /^unreadable .*login\.json: /)
})

test('captureScreen writes png and json from a page', async () => {
  const out = join(mkdtempSync(join(tmpdir(), 'df-cap-')), 'screens')
  const page = {
    locator: () => ({ first: () => ({
      boundingBox: async () => ({ x: 10.4, y: 9.6, width: 40, height: 12 }),
      evaluate: async () => ({ 'background-color': 'rgb(30, 64, 175)' }),
    }) }),
    screenshot: async ({ path }) => writeFileSync(path, PNG.sync.write(img(8, 8, stripes))),
  }
  await captureScreen(page, 'login', { button: '#login' }, { outDir: out })
  assert.ok(existsSync(join(out, 'login.png')))
  assert.deepEqual(JSON.parse(readFileSync(join(out, 'login.json'), 'utf8')).landmarks.button.box, { x: 10, y: 10, w: 40, h: 12 })
})

test('mockup sample returns the pixel colour', async () => {
  const d = dirs()
  put(d.oracle, 'login', img(64, 32, stripes), EXPECTED)
  const io = captureIO(d.root)
  assert.equal(await run(['mockup', 'sample', join(d.oracle, 'login.png'), '--at', '2,2'], io), 0)
  assert.equal(io.json().hex, '#1e40af')
  const io2 = captureIO(d.root)
  assert.equal(await run(['mockup', 'check', 'login', '--dir', d.oracle], io2), 0)
})

const diffBlock = (x, y) => (x >= 8 && x < 24 && y >= 8 && y < 24 ? [0, 0, 0] : stripes(x))

test('compareScreen: masked region difference passes, unmasked fails on ssim', () => {
  const d = dirs()
  put(d.oracle, 'login', img(64, 32, stripes), { ...EXPECTED, masks: [{ x: 8, y: 8, w: 16, h: 16 }] })
  put(d.actual, 'login', img(64, 32, diffBlock), ACTUAL)
  const masked = compareScreen({ screen: 'login', actualDir: d.actual, oracleDir: d.oracle, thresholds: T })
  assert.deepEqual([masked.pass, masked.reasons], [true, []])

  const d2 = dirs()
  put(d2.oracle, 'login', img(64, 32, stripes), EXPECTED)
  put(d2.actual, 'login', img(64, 32, diffBlock), ACTUAL)
  const r = compareScreen({ screen: 'login', actualDir: d2.actual, oracleDir: d2.oracle, thresholds: T })
  assert.equal(r.pass, false)
  assert.ok(r.reasons.some((x) => /^ssim \d\.\d{4} < 0\.97 \(best offset -?\d+,-?\d+\)$/.test(x)), r.reasons.join('|'))
})

test('compareScreen: a render shifted by a few pixels passes at its best offset', () => {
  const d = dirs()
  const checks = (x, y) => ((x % 16 < 8) !== (y % 16 < 8) ? [30, 64, 175] : [255, 255, 255])
  const mock = img(64, 32, checks)
  const shifted = img(64, 32, (x, y) => checks(x + 2, y))
  assert.ok(ssim(shifted, mock) < T.pixel_ssim_min, 'the unshifted comparison alone would fail')
  put(d.oracle, 'login', mock, EXPECTED)
  put(d.actual, 'login', shifted, ACTUAL)
  const r = compareScreen({ screen: 'login', actualDir: d.actual, oracleDir: d.oracle, thresholds: T })
  assert.deepEqual([r.pass, r.reasons, r.offset], [true, [], { dx: -2, dy: 0 }])
  assert.equal(r.ssim, 1)
})

test('compareScreen: no offset search beyond landmark_px', () => {
  const d = dirs()
  put(d.oracle, 'login', img(64, 32, stripes), EXPECTED)
  put(d.actual, 'login', img(64, 32, (x) => stripes(x + 2)), ACTUAL)
  const r = compareScreen({ screen: 'login', actualDir: d.actual, oracleDir: d.oracle, thresholds: { ...T, landmark_px: 0 } })
  assert.equal(r.pass, false)
  assert.deepEqual(r.offset, { dx: 0, dy: 0 })
})

test('compareScreen: a per-screen ssim_min in the mockup annotation overrides the band', () => {
  const d = dirs()
  put(d.oracle, 'login', img(64, 32, stripes), { ...EXPECTED, ssim_min: 0.1 })
  put(d.actual, 'login', img(64, 32, diffBlock), ACTUAL)
  const r = compareScreen({ screen: 'login', actualDir: d.actual, oracleDir: d.oracle, thresholds: T })
  assert.equal(r.ssim_min, 0.1)
  assert.deepEqual([r.pass, r.reasons], [true, []])
})
