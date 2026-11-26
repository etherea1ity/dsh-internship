export const name = 'internship-trace'
export const inject = ['agents', 'sessions', 'tools']

const boundaries = new Set(['turn/start', 'step/start', 'tool/call', 'tool/result', 'turn/end'])

export function record(event, fields) {
  console.error('DSH_TRACE ' + JSON.stringify({ time: Date.now(), event, ...fields }))
}

export function apply(ctx) {
  console.error('DSH_INTERNSHIP trace loaded')
  ctx.on('session/event', (session, event) => {
    const { type, data, seq } = event
    if (type === 'assistant/message' && data.usage !== undefined) {
      record('model/usage', { sessionId: session.id, seq, turn: data.turn, step: data.step, ...data.usage })
    }
    if (!boundaries.has(type)) return
    const fields = { sessionId: session.id, seq, turn: data.turn, step: data.step }
    if (type === 'tool/call') Object.assign(fields, { callId: data.callId, tool: data.name })
    if (type === 'tool/result') Object.assign(fields, { callId: data.message.toolCallId, tool: data.message.name, error: data.message.isError })
    record(type, fields)
  }, { global: true })
  ctx.on('agent/pre-step', ({ agent, turn, step }, next) => {
    record('agent/pre-step', { sessionId: agent.session.id, turn, step })
    return next()
  }, { global: true })
  ctx.on('tools/execute', (execution, next) => {
    record('tools/execute', { sessionId: execution.agent?.session.id, callId: execution.callId, tool: execution.name })
    return next()
  }, { global: true })
}
