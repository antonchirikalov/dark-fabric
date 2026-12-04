import { args, emit } from '../args.mjs'
import { fetchAll } from '../git.mjs'
import { loadBands } from '../bands.mjs'
import { scoreTask, summarize } from '../score/run.mjs'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { signRecord } from '../score/sign.mjs'
import { writeRecordRef, findScore, signersFileFromMain } from '../records.mjs'

export async function main(argv, io) {
  const { values, positionals: [action, id] } = args(argv, {
    sha: { type: 'string' }, out: { type: 'string' }, record: { type: 'string' }, task: { type: 'string' }, screens: { type: 'string' }, 'write-ref': { type: 'boolean' }, wait: { type: 'string' },
  })
  if (action === 'sign') {
    if (!values.record || !values.sha || !values.task) {
      io.stderr.write('usage: factory score sign --record FILE --sha S --task ID [--screens DIR]\n')
      return 64
    }
    const bands = loadBands({ cwd: io.cwd })
    let rec
    try {
      const record = JSON.parse(readFileSync(resolve(io.cwd, values.record), 'utf8'))
      rec = signRecord(io.cwd, { record, sha: values.sha, task: values.task, screensDir: values.screens ? resolve(io.cwd, values.screens) : undefined, bands })
    } catch (e) {
      emit(io, { signed: false, reason: e.message })
      return 1
    }
    rec.summary = summarize(rec)
    writeRecordRef(io.cwd, `refs/scores/${rec.task}/${rec.sha}`, 'score-record.json', rec, { sign: bands.scoring.mode === 'ci' })
    emit(io, rec)
    return rec.pass ? 0 : 1
  }
  if (!['run', 'status'].includes(action) || !id || !values.sha) {
    io.stderr.write('usage: factory score run|status <ID|main> --sha S [--write-ref] [--out FILE] [--wait SECONDS]\n')
    return 64
  }
  const bands = loadBands({ cwd: io.cwd })
  const ci = bands.scoring.mode === 'ci'

  if (action === 'run') {
    const rec = scoreTask(io.cwd, { id, sha: values.sha, bands })
    rec.summary = summarize(rec)
    if (values.out) {
      const f = resolve(io.cwd, values.out)
      mkdirSync(dirname(f), { recursive: true })
      writeFileSync(f, JSON.stringify(rec, null, 2) + '\n')
    }
    if (values['write-ref']) writeRecordRef(io.cwd, `refs/scores/${id}/${values.sha}`, 'score-record.json', rec, { sign: ci })
    emit(io, rec)
    return rec.pass ? 0 : 1
  }

  const deadline = Number(values.wait ?? 0)
  for (let waited = 0; ; waited += 15) {
    fetchAll(io.cwd)
    const rec = findScore(io.cwd, id, values.sha, { requireCi: ci, signersFile: ci ? signersFileFromMain(io.cwd) : null })
    if (rec) {
      emit(io, { found: true, pass: rec.pass, summary: rec.summary ?? summarize(rec) })
      return rec.pass ? 0 : 1
    }
    if (waited >= deadline) {
      emit(io, { found: false, pass: false, summary: `no ${ci ? 'CI-signed ' : ''}score for ${values.sha.slice(0, 8)} after ${waited}s` })
      return 1
    }
    await new Promise((r) => setTimeout(r, 15000))
  }
}
