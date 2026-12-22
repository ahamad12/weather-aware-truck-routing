// Runs a tool from the backend virtualenv on Windows and POSIX, falling back to PATH (CI).
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const backend = fileURLToPath(new URL('../backend/', import.meta.url))

export function runInVenv(tool, args, options = {}) {
  const candidates = [`${backend}.venv/Scripts/${tool}.exe`, `${backend}.venv/bin/${tool}`]
  const command = candidates.find((path) => existsSync(path)) ?? tool
  const result = spawnSync(command, args, { stdio: 'inherit', ...options })
  if (result.error) console.error(`Could not run ${tool}: ${result.error.message}`)
  process.exit(result.status ?? 1)
}

export { backend }
