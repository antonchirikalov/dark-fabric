import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { ssim, applyMasks } from './ssim.mjs'

export function normalizeColor(v) {
  const s = String(v).trim().toLowerCase()
  const m = s.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/)
  if (m) {
    const a = m[4] === undefined ? 1 : Number(m[4])
    if (a === 0) return 'transparent'
    const hex = [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')
    return '#' + hex + (a === 1 ? '' : Math.round(a * 255).toString(16).padStart(2, '0'))
  }
  if (/^#[0-9a-f]{3}$/.test(s)) return '#' + [...s.slice(1)].map((c) => c + c).join('')
  return s
}

const crop = (img, x0, y0, w, h) => {
  const data = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) data.set(img.data.subarray(((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + w) * 4), y * w * 4)
  return { width: w, height: h, data }
}

// Best SSIM over integer offsets (dx, dy) in [-r, r]^2, where actual(x+dx, y+dy) is compared with mockup(x, y)
// over their overlap. Offset (0,0) is evaluated first, so it wins ties.
export function bestShiftSsim(actual, mockup, r) {
  const W = mockup.width, H = mockup.height
  let best = { score: -Infinity, offset: { dx: 0, dy: 0 } }
  const offsets = [[0, 0]]
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx || dy) offsets.push([dx, dy])
  for (const [dx, dy] of offsets) {
    const w = W - Math.abs(dx), h = H - Math.abs(dy)
    if (w <= 0 || h <= 0) continue
    const s = ssim(crop(actual, Math.max(0, dx), Math.max(0, dy), w, h), crop(mockup, Math.max(0, -dx), Math.max(0, -dy), w, h))
    if (s > best.score) best = { score: s, offset: { dx, dy } }
  }
  return best
}

const norm = (prop, v) => (/color/.test(prop) ? normalizeColor(v) : String(v).trim().replace(/\s+/g, ' ').replace(/"/g, ''))

export function compareScreen({ screen, actualDir, oracleDir, thresholds }) {
  const files = {
    actualPng: join(actualDir, `${screen}.png`), actualJson: join(actualDir, `${screen}.json`),
    mockupPng: join(oracleDir, `${screen}.png`), mockupJson: join(oracleDir, `${screen}.json`),
  }
  const missing = Object.values(files).filter((p) => !existsSync(p)).map((p) => `missing ${p}`)
  if (missing.length) return { screen, pass: false, ssim: null, tokens_ok: false, landmarks_ok: false, reasons: missing }

  // Screenshots come from the sandbox and may be corrupt: report, never throw.
  const unreadable = []
  const load = (path, parse) => { try { return parse(readFileSync(path)) } catch (e) { unreadable.push(`unreadable ${path}: ${e.message}`); return null } }
  const actual = load(files.actualPng, (b) => PNG.sync.read(b))
  const mockup = load(files.mockupPng, (b) => PNG.sync.read(b))
  const got = load(files.actualJson, (b) => JSON.parse(b.toString('utf8')))
  const want = load(files.mockupJson, (b) => JSON.parse(b.toString('utf8')))
  if (unreadable.length) return { screen, pass: false, ssim: null, tokens_ok: false, landmarks_ok: false, reasons: unreadable }

  const reasons = []

  // SSIM at the best whole-pixel offset within ±landmark_px (the tolerance the box check already grants),
  // and a per-screen floor from the mockup annotation (`ssim_min`) over thresholds.pixel_ssim_min.
  let score = null, offset = null
  const ssimMin = typeof want.ssim_min === 'number' ? want.ssim_min : thresholds.pixel_ssim_min
  if (actual.width !== mockup.width || actual.height !== mockup.height) {
    reasons.push(`size ${actual.width}x${actual.height} != mockup ${mockup.width}x${mockup.height}`)
  } else {
    applyMasks(actual, want.masks ?? [])
    applyMasks(mockup, want.masks ?? [])
    ;({ score, offset } = bestShiftSsim(actual, mockup, thresholds.landmark_px ?? 0))
    if (score < ssimMin) reasons.push(`ssim ${score.toFixed(4)} < ${ssimMin} (best offset ${offset.dx},${offset.dy})`)
  }

  let tokens_ok = true, landmarks_ok = true
  for (const [name, exp] of Object.entries(want.landmarks ?? {})) {
    const act = got.landmarks?.[name]
    if (!act) { tokens_ok = false; landmarks_ok = false; reasons.push(`landmark ${name} not captured`); continue }
    for (const [prop, val] of Object.entries(exp.tokens ?? {})) {
      const v = act.tokens?.[prop]
      if (norm(prop, v ?? '') !== norm(prop, val)) { tokens_ok = false; reasons.push(`${name}.${prop}: ${v} != ${val}`) }
    }
    if (!exp.box) continue
    if (!act.box) { landmarks_ok = false; reasons.push(`${name}: not visible`); continue }
    for (const k of ['x', 'y', 'w', 'h']) {
      if (Math.abs(act.box[k] - exp.box[k]) > thresholds.landmark_px) {
        landmarks_ok = false
        reasons.push(`${name}.${k}: ${act.box[k]} vs ${exp.box[k]} (±${thresholds.landmark_px})`)
      }
    }
  }
  return { screen, pass: reasons.length === 0, ssim: score, ssim_min: ssimMin, offset, tokens_ok, landmarks_ok, reasons }
}
