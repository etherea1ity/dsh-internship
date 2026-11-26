import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const prefix = 'DSH_TRACE '
const eventTypes = new Set(['turn/start', 'tool/call', 'tools/execute', 'compression/applied',
  'tool/result', 'model/usage', 'turn/end'])

export function readTraceEvents(directory, label) {
  return readFileSync(join(directory, label + '.stderr.log'), 'utf8').split(/\r?\n/u)
    .filter(line => line.startsWith(prefix)).map(line => JSON.parse(line.slice(prefix.length)))
}

export function readBenchmarkTrace(directory, { id, condition, first, answer }) {
  const label = id + '-' + condition
  function readTurn(suffix, sessionId) {
    if (!sessionId) return null
    const events = readTraceEvents(directory, label + suffix)
      .filter(event => event.sessionId === sessionId && eventTypes.has(event.event))
    const start = events[0]?.time
    return { sessionId, events: events.map(({ event, time, tool, strategy, beforeCharacters,
      afterCharacters, inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens, error }) => ({
      event, ms: time - start, tool, strategy, beforeCharacters, afterCharacters,
      inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens, error,
    })) }
  }
  return { seed: readTurn('-seed', first?.id), resume: readTurn('', answer?.id) }
}
