import { record } from './trace.mjs'

export const name = 'internship-compression'
export const inject = ['tools']

/** Project long tool text to a fixed prefix, omission marker and suffix. */
export function compressToolText(text, maxCharacters) {
  const chars = Array.from(text)
  if (chars.length <= maxCharacters) return text
  const separator = '\n[… middle of tool output omitted …]\n'
  const remaining = maxCharacters - Array.from(separator).length
  if (remaining < 2) return chars.slice(0, maxCharacters).join('')
  const head = Math.min(remaining - 1, Math.ceil(remaining * 0.65))
  const tail = remaining - head
  return chars.slice(0, head).join('') + separator + chars.slice(-tail).join('')
}

const repeatPrefix = '[DSH: previous line repeated '
const repeatMarker = /^\[DSH: previous line repeated (\d+) additional times\]\n$/

/** Keep identical adjacent lines as one original line plus their exact repetition count. */
export function compactRepeatedLines(text) {
  if (text.includes(repeatPrefix)) return text
  const lines = text.split(/(?<=\n)/u)
  const result = []
  for (let start = 0; start < lines.length;) {
    const line = lines[start]
    let end = start + 1
    while (lines[end] === line) end++
    const copies = end - start - 1
    const marker = repeatPrefix + copies + ' additional times]\n'
    result.push(line)
    if (copies > 0 && line.trim() && copies * Array.from(line).length > marker.length) result.push(marker)
    else for (let i = 0; i < copies; i++) result.push(line)
    start = end
  }
  return result.join('')
}

/** Expand text that was encoded by compactRepeatedLines. */
export function expandRepeatedLines(text) {
  const original = []
  for (const line of text.split(/(?<=\n)/u)) {
    const marker = line.match(repeatMarker)
    original.push(marker ? original.at(-1).repeat(Number(marker[1])) : line)
  }
  return original.join('')
}

export function apply(ctx, config = {}) {
  if (config.enabled !== true) return
  const strategy = config.strategy ?? 'deduplicate'
  const project = strategy === 'truncate'
    ? text => compressToolText(text, config.maxCharacters ?? 1800)
    : compactRepeatedLines
  const tools = new Set(config.tools ?? ['web_fetch'])
  ctx.on('tools/post-execute', async (execution, result, next) => {
    const decision = await next()
    if (!tools.has(execution.name) || decision.kind !== 'accept' || decision.value !== undefined || result.isError) return decision
    const original = decision.content ?? result.content
    const content = original.map(block => block.type !== 'text' ? block : {
      ...block, text: project(block.text),
    })
    const count = blocks => blocks.reduce((sum, block) => sum + (block.type === 'text' ? Array.from(block.text).length : 0), 0)
    const before = count(original)
    const after = count(content)
    if (after === before) return decision
    record('compression/applied', { sessionId: execution.agent?.session.id, callId: execution.callId, tool: execution.name, strategy, beforeCharacters: before, afterCharacters: after })
    return { ...decision, content }
  }, { global: true })
}
