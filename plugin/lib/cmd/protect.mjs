import { args, emit } from '../args.mjs'
import { checkRange, checkLanded, signersFileAt } from '../protect.mjs'

export async function main(argv, io) {
  const { values, positionals: [action] } = args(argv, { base: { type: 'string' }, head: { type: 'string' }, signers: { type: 'string' } })
  if (!['check', 'landed'].includes(action) || !values.head) {
    io.stderr.write('usage: factory protect check|landed --base B --head H [--signers F]\n')
    return 64
  }
  const base = values.base && !/^0+$/.test(values.base) ? values.base : null
  if (!values.signers && !base) {
    io.stderr.write('usage: --signers is required when --base is absent (trust anchor is allowed_signers at base)\n')
    return 64
  }
  const signers = values.signers ?? signersFileAt(io.cwd, base)
  if (!signers) throw new Error(`factory/allowed_signers missing at ${base}`)
  const res = (action === 'landed' ? checkLanded : checkRange)(io.cwd, base, values.head, signers)
  emit(io, res)
  return res.ok ? 0 : 1
}
