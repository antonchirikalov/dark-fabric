import { args, emit } from '../args.mjs'
import { writeRecordRef } from '../records.mjs'

export async function main(argv, io) {
  const { values, positionals: [action] } = args(argv, {
    instance: { type: 'string' }, 'output-tokens': { type: 'string' }, tasks: { type: 'string' },
  })
  if (action !== 'record' || !values.instance || !values['output-tokens']) {
    io.stderr.write('usage: factory usage record --instance X --output-tokens N --tasks a,b\n')
    return 64
  }
  const ref = `refs/usage/${values.instance}`
  writeRecordRef(io.cwd, ref, 'usage.json', {
    instance: values.instance,
    output_tokens: Number(values['output-tokens']),
    tasks: values.tasks ? values.tasks.split(',') : [],
  })
  emit(io, { ok: true, ref })
  return 0
}
