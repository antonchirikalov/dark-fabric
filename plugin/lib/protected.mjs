import { matchesAny } from './glob.mjs'

export const PROTECTED = [
  'oracle/**', 'factory/**',
  'bench/**', '.claude/workflows/**', '.claude/settings.json', '.github/workflows/**',
]

export const isProtected = (path) => matchesAny(path.replace(/^\.\//, ''), PROTECTED)
