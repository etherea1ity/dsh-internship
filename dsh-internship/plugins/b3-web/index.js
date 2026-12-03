import { readFile } from 'node:fs/promises'
import { mountResearch } from '../research.mjs'

export const name = 'internship-b3-web'
export const inject = ['webServer', 'tools', 'subagents', 'llm', 'userQuestions', 'systemPrompt']

const artifacts = new URL('../../artifacts/', import.meta.url)
const read = file => readFile(new URL(file, artifacts), 'utf8')
async function trace(file) {
  return (await read(file + '.trace.jsonl')).trim().split(/\r?\n/u).map(line => JSON.parse(line))
}

const titles = {
  'cloud-finance': '微软、Alphabet 和亚马逊的云财报',
  'drb-17': '低代码平台的开发效率与维护成本',
  'drb-70': '从 Java Servlet 到 Spring Boot 的演进',
}
const [archive, cloudTrace, webTrace, liveReview, reviewedAnswer] = await Promise.all([
  read('experiment-results.json').then(JSON.parse),
  trace('b3-cloud-budget'),
  trace('b3-reviewed-web'),
  trace('b3-reflection-live'),
  read('offline-fixture/b3-reviewed.answer.md'),
])
const { native, budget } = archive.b3
const groups = ['native', 'single', 'parallel']
const records = [...native.rows, ...budget.rows]
const audits = [...native.audits, ...budget.audits]

function timeline(row) {
  const events = row.timeline
  const starts = events.filter(event => event.event === 'research/start')
  const workers = starts.filter(event => event.stage === 'researcher')
  const origin = starts[0].time
  const executions = (row.id === 'cloud-finance' ? cloudTrace : events)
    .filter(event => (row.id === 'cloud-finance' ? event.event === 'tools/execute' : event.event === 'research/quota-used')
      && workers.some(worker => worker.childId === event.sessionId))
  const stages = starts.map(start => {
    const end = events.find(event => event.event === 'research/end' && event.childId === start.childId)
    return {
      role: start.stage, label: start.label, id: start.childId,
      from: start.time - origin, to: end ? end.time - origin : null, status: end?.status,
    }
  })
  return {
    stages,
    events: executions.map(({ time, tool, sessionId }) => ({ ms: time - origin, tool, sessionId })),
    actualExecutions: row.id === 'cloud-finance',
  }
}

const reviewEvents = events => events.filter(event => event.event === 'research/review'
  || (event.event === 'research/start' && event.label === 'Research report revision'))
const payload = JSON.stringify({
  tasks: Object.entries(titles).map(([id, title]) => ({
    id, title,
    modes: groups.map(condition => {
      const { elapsedMs, tokenTotal, searches, reads, citations, answer } =
        records.find(row => row.id === id && row.condition === condition)
      const checks = audits.find(row => row.id === id && row.condition === condition)?.checks ?? []
      return { condition, elapsedMs, tokenTotal, searches, reads, citations, answer, checks }
    }),
    timeline: timeline(records.find(row => row.id === id && row.condition === 'parallel')),
  })),
  plan: webTrace.filter(event => ['research/plan-awaiting', 'research/plan-approved'].includes(event.event)
    || (event.event === 'research/start' && event.stage === 'researcher')),
  review: {
    controlled: reviewEvents(webTrace),
    live: Object.values(Object.groupBy(reviewEvents(liveReview), event => event.callId)),
    answer: reviewedAnswer.trim().replace(/^Fixture answer:\r?\n/u, ''),
  },
})

export function apply(ctx) {
  const enabled = new Set()
  mountResearch(ctx, { reviewPlan: true, reflect: true }, { isEnabled: sessionId => enabled.has(sessionId) })

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/internship/b3/mode',
    handler(request, response) {
      const params = new URL(request.url, 'http://localhost').searchParams
      const sessionId = params.get('session')
      const state = params.get('enabled')
      if (!sessionId || !['GET', 'POST'].includes(request.method)
        || (request.method === 'POST' && !['0', '1', 'true', 'false'].includes(state))) {
        response.writeHead(400).end()
        return
      }
      if (request.method === 'POST') {
        if (state === '1' || state === 'true') enabled.add(sessionId)
        else enabled.delete(sessionId)
      }
      response.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      }).end(JSON.stringify({ enabled: enabled.has(sessionId) }))
    },
  }))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/internship/b3/evidence',
    handler(request, response) {
      if (request.method !== 'GET') return response.writeHead(405, { Allow: 'GET' }).end()
      response.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      }).end(payload)
    },
  }))
}
