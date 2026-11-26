import { spawn } from 'node:child_process'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const scratch = join(root, '.local')
await mkdir(scratch, { recursive: true })
const work = await mkdtemp(join(scratch, 'b2-native-web-'))
const cli = ['--import', 'tsx/esm', 'apps/cli/src/bin.ts', '--profile', 'web']
for (const patch of ['internship', 'fixture', 'b2-web']) {
  cli.push('--patch', join(root, 'config', patch + '.yml'))
}
cli.push('--host', '127.0.0.1', '--port', '0')
if (process.argv.includes('--no-open')) cli.push('--no-open')

const child = spawn(process.execPath, cli, {
  cwd: join(root, 'upstream', 'deepseek-harness'),
  env: {
    ...process.env,
    DSH_HOME: join(work, 'home'),
    DSH_AGENTS_HOME: join(work, 'agents'),
  },
  stdio: 'inherit',
})
child.on('error', error => {
  console.error(error.message)
  process.exitCode = 1
})
child.on('exit', code => { process.exitCode = code ?? 1 })
