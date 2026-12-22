import { runInVenv } from './venv.mjs'

runInVenv('ruff', process.argv.slice(2))
