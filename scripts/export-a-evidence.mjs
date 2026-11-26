import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const local = join(project, '.local')
const artifacts = join(project, 'artifacts')
const read = (file, prefix) => readFileSync(join(local, file), 'utf8').split(/\r?\n/)
  .filter(line => line.startsWith(prefix)).map(line => JSON.parse(line.slice(prefix === '{' ? 0 : prefix.length)))
const events = read('a-live.stdout.jsonl', '{')
const trace = read('a-live.stderr.log', 'DSH_TRACE ')
const final = events.findLast(event => event.type === 'final')
assert.equal(final.reason.kind, 'completed')
const search = events.find(event => event.type === 'tool_call' && event.tool === 'custom_search_tool')
const toolResult = events.find(event => event.type === 'tool_result' && event.callId === search.callId)
assert.equal(toolResult.status, 'completed')
const sources = JSON.parse(toolResult.result.split('\n').slice(1).join('\n'))
assert.equal(sources.length, 3)
const selected = trace.filter(entry => entry.sessionId === final.sessionId)
const wanted = ['turn/start', 'agent/pre-step', 'step/start', 'tool/call', 'tools/execute', 'tool/result', 'turn/end']
let index = 0
for (const event of selected) if (event.event === wanted[index]) index++
assert.equal(index, wanted.length)
writeFileSync(join(artifacts, 'a-live.json'), JSON.stringify({
  mode: 'live', date: '2026-11-25',
  question: '截至2026年11月25日，微软最近一次已发布的季度财报是哪一财季、哪天发布？',
  sessionId: final.sessionId, answer: final.text, query: search.input.query, sources, trace: selected,
}, null, 2) + '\n')
writeFileSync(join(artifacts, 'a-live.trace.jsonl'), selected.map(event => JSON.stringify(event)).join('\n') + '\n')
console.log('Exported a live model answer, 3 real search results and a complete turn trace.')
