import { execFile } from 'node:child_process'
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const project = fileURLToPath(new URL('../../', import.meta.url))
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const cases = await readJson(join(project, 'artifacts', 'b2-questions.json'))
const { b2 } = await readJson(join(project, 'artifacts', 'experiment-results.json'))
const suites = new Map([['deduplicate', 'compression-dedup'], ['truncate', 'compression']])
const records = { deduplicate: b2.revision.rows, truncate: b2.rows }
const comparison = cases.map(item => ({
  ...item,
  deduplicate: records.deduplicate.filter(row => row.id === item.id),
  truncate: records.truncate.filter(row => row.id === item.id),
}))

function send(response, code, data) {
  response.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  }).end(JSON.stringify(data))
}

export function mountBenchmarkRoute(ctx) {
  let running = false
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/internship/b2/benchmark',
    async handler(request, response) {
      if (request.method === 'GET') {
        send(response, 200, comparison)
        return
      }
      const params = new URL(request.url, 'http://localhost').searchParams
      const id = params.get('case')
      const strategy = params.get('strategy')
      if (request.method !== 'POST' || !cases.some(item => item.id === id) || !suites.has(strategy)) {
        send(response, 400, { error: '请选择一个固定题和压缩策略。' })
        return
      }
      if (running) {
        send(response, 409, { error: '已有固定题正在复跑，请等待本轮完成。' })
        return
      }
      running = true
      try {
        try {
          await access(join(project, '.local', 'benchmark-inputs.json'))
        } catch {
          send(response, 409, { error: '复跑前请在项目目录执行 python experiments/prepare.py，准备固定输入。' })
          return
        }
        const { stdout } = await exec(process.execPath, ['scripts/run-evaluation.mjs', suites.get(strategy), id], {
          cwd: project, timeout: 240_000, windowsHide: true, maxBuffer: 2 * 1024 * 1024,
        })
        const directory = stdout.trim().split(/\r?\n/u).at(-1)
        const run = await readJson(join(directory, 'results.json'))
        if (run.rows.length !== 2 || !run.rows.every(row => row.answer?.success)) {
          throw new Error('The benchmark did not complete both answer turns.')
        }
        send(response, 200, run.rows.map(row => ({
          condition: row.condition,
          promptTokens: row.answer.promptTokens,
          cacheRead: row.answer.cacheRead,
          passed: row.passed,
          answer: row.answer.text,
        })))
      } catch (error) {
        console.error('B2 benchmark:', error.message)
        send(response, 500, { error: '复跑未完成。可以先查看已保存的结果，或在终端查看这一题的运行记录。' })
      } finally {
        running = false
      }
    },
  }))
}
