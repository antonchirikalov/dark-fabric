import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { args, emit } from '../args.mjs'
import { initRepo } from '../init.mjs'

export async function main(argv, io) {
  const { values, positionals: [target] } = args(argv, { force: { type: 'boolean' } })
  if (!target) { io.stderr.write('usage: factory init <target-dir> [--force]\n'); return 64 }
  const pluginRoot = fileURLToPath(new URL('../../', import.meta.url))
  emit(io, initRepo(resolve(io.cwd, target), { pluginRoot, force: values.force }))
  return 0
}
