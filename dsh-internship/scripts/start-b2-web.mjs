import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const scratch = join(root, '.local')
const fixture = process.argv.includes('--fixture')
let home = join(scratch, 'dsh-home-b2-live')
let agents = join(scratch, 'dsh-agents-b2-live')
if (fixture) {
  await mkdir(scratch, { recursive: true })
  const work = await mkdtemp(join(scratch, 'b2-native-web-'))
  home = join(work, 'home')
  agents = join(work, 'agents')
} else {
  const environment = join(scratch, 'dsh-home-native', '.env')
  if (existsSync(environment)) process.loadEnvFile(environment)
}
const cli = ['--import', 'tsx/esm', 'apps/cli/src/bin.ts', '--profile', 'web']
const overlays = fixture ? ['fixture', 'b2-web'] : ['b2-web', 'b3-web']
for (const patch of ['internship', ...overlays]) {
  cli.push('--patch', join(root, 'config', patch + '.yml'))
}
cli.push('--host', '127.0.0.1', '--port', '0')
if (process.argv.includes('--no-open')) cli.push('--no-open')

const child = spawn(process.execPath, cli, {
  cwd: join(root, 'upstream', 'deepseek-harness'),
  env: {
    ...process.env,
    DSH_HOME: home,
    DSH_AGENTS_HOME: agents,
    DSH_INTERNSHIP_B2_FIXTURE: fixture ? '1' : '0',
  },
  stdio: 'inherit',
})
child.on('error', error => {
  console.error(error.message)
  process.exitCode = 1
})
child.on('exit', code => { process.exitCode = code ?? 1 })
