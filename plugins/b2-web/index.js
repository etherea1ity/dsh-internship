import { mountCompression } from '../compression.mjs'
import { mountBenchmarkRoute } from './benchmarks.js'

export const name = 'internship-b2-web'
export const inject = ['tools', 'webServer']

const modes = new Set(['off', 'deduplicate', 'truncate'])

export function apply(ctx) {
  const fixture = process.env.DSH_INTERNSHIP_B2_FIXTURE === '1'
  const selected = new Map()
  const recent = new Map()
  const modeOf = sessionId => selected.get(sessionId) ?? 'off'
  mountCompression(ctx, {}, modeOf, event => recent.set(event.sessionId, event))
  if (!fixture) mountBenchmarkRoute(ctx)

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/internship/b2',
    handler(request, response) {
      const params = new URL(request.url, 'http://localhost').searchParams
      const sessionId = params.get('session')
      const mode = params.get('mode')
      if (!sessionId || !['GET', 'POST'].includes(request.method) || (request.method === 'POST' && !modes.has(mode))) {
        response.writeHead(400).end()
        return
      }
      if (request.method === 'POST') selected.set(sessionId, mode)
      response.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      }).end(JSON.stringify({ mode: modeOf(sessionId), last: recent.get(sessionId), fixture }))
    },
  }))
}
