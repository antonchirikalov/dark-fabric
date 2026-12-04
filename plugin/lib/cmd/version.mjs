import { readFileSync } from 'node:fs'

export async function main(_argv, io) {
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))
  io.stdout.write(`${pkg.version}\n`)
  return 0
}
