import { args, emit } from '../args.mjs'
import { buildProfile, missingCaps } from '../doctor.mjs'

const list = (s) => (s ? s.split(',').map((x) => x.trim()).filter(Boolean) : [])

export async function main(argv, io) {
  const { values } = args(argv, { require: { type: 'string' }, caps: { type: 'string' }, 'min-disk': { type: 'string' } })
  const profile = values.caps ? { caps: list(values.caps), disk_free_gb: buildProfile({}, io.cwd).disk_free_gb } : buildProfile(undefined, io.cwd)
  const missing = missingCaps(profile, list(values.require))
  const minDisk = values['min-disk'] ? Number(values['min-disk']) : null
  if (minDisk !== null && (profile.disk_free_gb ?? 0) < minDisk) missing.push(`disk<${minDisk}GB`)
  emit(io, { ...profile, missing, ok: missing.length === 0 })
  return missing.length ? 2 : 0
}
