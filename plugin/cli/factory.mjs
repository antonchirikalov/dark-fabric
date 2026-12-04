#!/usr/bin/env node
import { run } from '../lib/cli.mjs'

process.exitCode = await run(process.argv.slice(2), {
  cwd: process.cwd(),
  stdout: process.stdout,
  stderr: process.stderr,
})
