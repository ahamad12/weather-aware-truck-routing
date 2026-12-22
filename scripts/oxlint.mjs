// oxlint looks for its type-aware engine relative to the working directory, so run it in frontend/.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const frontend = fileURLToPath(new URL('../frontend/', import.meta.url))
const oxlint = `${frontend}node_modules/oxlint/bin/oxlint`
const result = spawnSync(process.execPath, [oxlint, ...process.argv.slice(2)], {
  cwd: frontend,
  stdio: 'inherit',
})
process.exit(result.status ?? 1)
