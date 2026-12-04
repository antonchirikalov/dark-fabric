import { readFileSync, existsSync } from 'node:fs'
import { join, isAbsolute } from 'node:path'
import { PNG } from 'pngjs'
import { args, emit } from '../args.mjs'

export async function main(argv, io) {
  const { values, positionals: [action, target] } = args(argv, { at: { type: 'string' }, dir: { type: 'string' } })
  const abs = (p) => (isAbsolute(p) ? p : join(io.cwd, p))
  if (action === 'sample' && target && values.at) {
    const png = PNG.sync.read(readFileSync(abs(target)))
    const [x, y] = values.at.split(',').map(Number)
    const i = (y * png.width + x) * 4
    const hex = '#' + [0, 1, 2].map((k) => png.data[i + k].toString(16).padStart(2, '0')).join('')
    emit(io, { x, y, hex })
    return 0
  }
  if (action === 'check' && target) {
    const dir = abs(values.dir ?? 'oracle/mockups')
    const problems = []
    const pngPath = join(dir, `${target}.png`), jsonPath = join(dir, `${target}.json`)
    if (!existsSync(pngPath)) problems.push(`missing ${pngPath}`)
    if (!existsSync(jsonPath)) problems.push(`missing ${jsonPath}`)
    if (!problems.length) {
      const png = PNG.sync.read(readFileSync(pngPath))
      const ann = JSON.parse(readFileSync(jsonPath, 'utf8'))
      if (ann.viewport?.width !== png.width || ann.viewport?.height !== png.height)
        problems.push(`viewport ${ann.viewport?.width}x${ann.viewport?.height} != png ${png.width}x${png.height}`)
      const lm = Object.entries(ann.landmarks ?? {})
      if (!lm.length) problems.push('no landmarks')
      for (const [name, l] of lm) {
        if (!l.selector) problems.push(`${name}: selector required`)
        if (!l.box && !l.tokens) problems.push(`${name}: needs box or tokens`)
      }
    }
    emit(io, { ok: problems.length === 0, problems })
    return problems.length ? 1 : 0
  }
  io.stderr.write('usage: factory mockup sample <png> --at x,y | factory mockup check <screen> [--dir D]\n')
  return 64
}
