import { execFileSync } from 'node:child_process'
import { readdirSync, existsSync, statfsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const SUPERPOWERS_MIN = '6.0.0'

const ok = (cmd, a) => {
  try { execFileSync(cmd, a, { stdio: 'ignore', timeout: 20000 }); return true } catch { return false }
}

const cmpVer = (a, b) => {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0)
  return 0
}

export function findSuperpowers(root = join(homedir(), '.claude', 'plugins', 'cache')) {
  if (!existsSync(root)) return null
  let best = null
  for (const market of readdirSync(root)) {
    const dir = join(root, market, 'superpowers')
    if (!existsSync(dir)) continue
    for (const v of readdirSync(dir)) {
      if (!/^\d+\.\d+\.\d+$/.test(v)) continue
      if (!existsSync(join(dir, v, 'skills', 'test-driven-development', 'SKILL.md'))) continue
      if (!best || cmpVer(v, best) > 0) best = v
    }
  }
  return best
}

export const PROBES = {
  git: () => ok('git', ['--version']),
  node: () => Number(process.versions.node.split('.')[0]) >= 22,
  docker: () => ok('docker', ['info']),
  browser: () => ok('npx', ['--no-install', 'playwright', '--version']) || ok('playwright', ['--version']),
  display: () => process.platform === 'darwin' || Boolean(process.env.DISPLAY),
  // MCP tools are invisible to a Node process; the intake command sets this after ToolSearch finds ss-gateway.
  ss_gateway: () => process.env.FACTORY_SS_GATEWAY === '1',
  superpowers: () => {
    const v = findSuperpowers()
    return v !== null && cmpVer(v, SUPERPOWERS_MIN) >= 0
  },
}

export function buildProfile(probes = PROBES, cwd = process.cwd()) {
  const caps = Object.entries(probes)
    .filter(([, probe]) => { try { return probe() === true } catch { return false } })
    .map(([name]) => name)
  let disk_free_gb = null
  try {
    const s = statfsSync(cwd)
    disk_free_gb = Math.floor((s.bavail * s.bsize) / 1e9)
  } catch { /* unsupported fs */ }
  return { caps, disk_free_gb }
}

export const missingCaps = (profile, required) => required.filter((r) => !profile.caps.includes(r))
