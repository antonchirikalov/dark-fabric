import { parseArgs } from 'node:util'

export function args(argv, options = {}) {
  return parseArgs({
    args: argv,
    options: { json: { type: 'boolean' }, ...options },
    allowPositionals: true,
    strict: true,
  })
}

export function emit(io, data) {
  io.stdout.write(JSON.stringify(data, null, 2) + '\n')
}
