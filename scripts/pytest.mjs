import { backend, runInVenv } from './venv.mjs'

runInVenv('pytest', process.argv.slice(2), { cwd: backend })
