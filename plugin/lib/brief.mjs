import { parse } from 'yaml'
import { basename } from 'node:path'
import { git, tryGit } from './git.mjs'

const FM = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/
const REQUIRED = ['id', 'title', 'depends_on', 'files', 'decisions', 'requires']
const LISTS = ['depends_on', 'files', 'decisions', 'requires', 'reqs', 'screens']
const isStringList = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string')

export function parseBrief(text, path) {
  const m = FM.exec(text)
  if (!m) throw new Error(`${path}: missing frontmatter`)
  const fm = parse(m[1]) ?? {}
  if ('status' in fm) throw new Error(`${path}: status field is forbidden (state is derived from git)`)
  const missing = REQUIRED.filter((k) => !(k in fm))
  if (missing.length) throw new Error(`${path}: missing ${missing.join(', ')}`)
  if (!/^(T|A)-\d+$/.test(fm.id)) throw new Error(`${path}: id must match T-<n> or A-<n> (got ${fm.id})`)
  for (const k of LISTS) if (k in fm && !isStringList(fm[k])) throw new Error(`${path}: ${k} must be a list of strings`)
  return {
    ...fm,
    reqs: fm.reqs ?? [],
    screens: fm.screens ?? [],
    risk: fm.risk ?? 'normal',
    kind: fm.id.startsWith('A-') ? 'architect' : 'task',
    path,
    body: m[2],
  }
}

export function lsTree(cwd, ref, prefix) {
  const r = tryGit(cwd, ['ls-tree', '-z', '-r', '--name-only', ref, '--', prefix])
  return r.ok ? r.out.split('\0').filter(Boolean) : []
}

export function readBriefs(cwd, ref = 'origin/main') {
  const briefs = [], errors = []
  for (const path of lsTree(cwd, ref, 'tasks/')) {
    if (!/\/(T|A)-\d+[^/]*\.md$/.test(path)) continue
    try {
      briefs.push(parseBrief(git(cwd, ['show', `${ref}:${path}`]), path))
    } catch (e) {
      errors.push({ path, message: e.message })
    }
  }
  return { briefs, errors }
}

export const branchFor = (brief) => `task/${basename(brief.path, '.md')}`
