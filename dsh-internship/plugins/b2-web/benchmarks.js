import { execFile } from 'node:child_process'
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { readBenchmarkTrace } from './trace.js'

const exec = promisify(execFile)
const project = fileURLToPath(new URL('../../', import.meta.url))
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const cases = await readJson(join(project, 'artifacts', 'b2-questions.json'))
const { b2 } = await readJson(join(project, 'artifacts', 'experiment-results.json'))
const modes = ['off', 'deduplicate', 'truncate']
const comparison = {
  summary: { off: b2.revision.off, deduplicate: b2.revision.on, truncate: b2.on, truncateBaseline: b2.off },
  cases: cases.map(item => {
    const dedup = b2.revision.rows.filter(row => row.id === item.id)
    const truncation = b2.rows.filter(row => row.id === item.id)
    return {
      ...item,
      modes: {
        off: dedup.find(row => row.condition === 'off'),
        deduplicate: dedup.find(row => row.condition === 'on'),
        truncate: truncation.find(row => row.condition === 'on'),
      },
      truncateBaseline: truncation.find(row => row.condition === 'off'),
      loss: b2.losses.find(loss => loss.id === item.id),
    }
  }),
}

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
      if (request.method !== 'POST' || !cases.some(item => item.id === id)) {
        send(response, 400, { error: '请选择一道固定题。' })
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
        const { stdout } = await exec(process.execPath, ['scripts/run-evaluation.mjs', 'compression-three', id], {
          cwd: project, timeout: 360_000, windowsHide: true, maxBuffer: 2 * 1024 * 1024,
        })
        const directory = stdout.trim().split(/\r?\n/u).at(-1)
        const run = await readJson(join(directory, 'results.json'))
        if (run.rows.length !== modes.length || !modes.every(mode =>
          run.rows.some(row => row.condition === mode && row.id === id && row.answer?.success))) {
          throw new Error('The benchmark did not complete all three strategies.')
        }
        send(response, 200, Object.fromEntries(run.rows.map(row => [row.condition, {
          promptTokens: row.answer.promptTokens,
          cacheRead: row.answer.cacheRead,
          score: row.score,
          passed: row.passed,
          answer: row.answer.text,
          trace: readBenchmarkTrace(directory, row),
        }])))
      } catch (error) {
        console.error('B2 benchmark:', error.message)
        send(response, 500, { error: '复跑未完成。可以先查看已保存的结果，或在终端查看这一题的运行记录。' })
      } finally {
        running = false
      }
    },
  }))
}
