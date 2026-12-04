import { readFileSync } from 'node:fs'
import { args, emit } from '../args.mjs'
import { validateGradeRecord } from '../grade.mjs'
import { writeRecordRef } from '../records.mjs'
import { git } from '../git.mjs'
import { patchId } from '../patch.mjs'

export async function main(argv, io) {
  const { values, positionals: [action, id] } = args(argv, { sha: { type: 'string' }, file: { type: 'string' } })
  if (action !== 'write' || !id || !values.sha || !values.file) {
    io.stderr.write('usage: factory grade write <ID> --sha S --file F\n')
    return 64
  }
  const rec = JSON.parse(readFileSync(values.file, 'utf8'))
  const errors = validateGradeRecord(rec)
  if (rec.task !== id) errors.push(`task ${rec.task} != ${id}`)
  if (rec.sha !== values.sha) errors.push(`sha ${rec.sha} != ${values.sha}`)
  if (errors.length) { emit(io, { ok: false, errors }); return 1 }
  rec.patch_id = patchId(io.cwd, git(io.cwd, ['merge-base', values.sha, 'origin/main']), values.sha)
  const ref = `refs/grades/${id}/${values.sha}/${rec.slot}`
  writeRecordRef(io.cwd, ref, 'grade-record.json', rec)
  emit(io, { ok: true, ref, patch_id: rec.patch_id })
  return 0
}
