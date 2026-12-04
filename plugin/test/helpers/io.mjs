export function captureIO(cwd = process.cwd()) {
  const out = [], err = []
  return {
    cwd,
    stdout: { write: (s) => out.push(String(s)) },
    stderr: { write: (s) => err.push(String(s)) },
    get out() { return out.join('') },
    get err() { return err.join('') },
    json() { return JSON.parse(out.join('')) },
  }
}
