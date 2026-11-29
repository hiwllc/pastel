import { spawn } from 'node:child_process'
import { join } from 'node:path'
import electron from 'electron'

const drizzleKit = join(process.cwd(), 'node_modules', 'drizzle-kit', 'bin.cjs')

const studio = spawn(electron, [drizzleKit, 'studio'], {
  env: {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
  },
  stdio: 'inherit',
})

studio.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
    return
  }

  process.exitCode = code ?? 1
})
