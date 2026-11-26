import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { performance } from 'node:perf_hooks'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const home = join(root, '.local', 'dsh-home-native')
const corpus = join(root, '.local', 'benchmark-inputs.json')
const input = JSON.parse(readFileSync(corpus, 'utf8'))
const suite = process.argv[2]
if (suite === '--list') {
  for (const key of ['compression', 'research']) console.log(key + ': ' + input[key].map(item => item.id).join(', '))
  process.exit(0)
}
if (!['compression', 'compression-dedup', 'compression-three', 'research-budget', 'research-native'].includes(suite)) {
  throw new Error('Run with compression-dedup, compression, compression-three, research-budget, research-native [case IDs], or --list.')
}

const output = join(root, '.local', 'benchmark-' + new Date().toISOString().replaceAll(':', '-'))
mkdirSync(output, { recursive: true })
const rows = []
const isCompression = suite.startsWith('compression')
const cases = input[isCompression ? 'compression' : 'research']
const selected = process.argv.slice(3)
if (selected.some(id => !cases.some(item => item.id === id))) throw new Error('Unknown case ID.')
const write = (file, data) => writeFileSync(join(output, file), JSON.stringify(data, null, 2) + '\n')

function run(label, patches, prompt, sessionId) {
  const args = ['--import', 'tsx/esm', 'apps/cli/src/bin.ts', '--profile', 'headless']
  for (const patch of patches) {
    args.push('--patch', join(root, 'config', patch + '.yml'))
  }
  args.push('--json')
  if (sessionId) args.push('--session-id', sessionId)
  args.push(prompt)
  const start = performance.now()
  const result = spawnSync(process.execPath, args, {
    cwd: join(root, 'upstream', 'deepseek-harness'),
    env: {
      ...process.env, DSH_HOME: home, DSH_AGENTS_HOME: join(root, '.local', 'dsh-agents-native'),
      DSH_INTERNSHIP_CORPUS: corpus,
    },
    encoding: 'utf8', timeout: 600000, maxBuffer: 8 * 1024 * 1024,
  })
  const startupIncludedMs = Math.round(performance.now() - start)
  const stdout = result.stdout ?? ''
  const stderr = result.stderr ?? ''
  writeFileSync(join(output, label + '.stdout.jsonl'), stdout)
  writeFileSync(join(output, label + '.stderr.log'), stderr)
  const trace = stderr.split(/\r?\n/).filter(line => line.startsWith('DSH_TRACE '))
    .map(line => JSON.parse(line.slice('DSH_TRACE '.length)))
  const events = stdout.split(/\r?\n/).filter(line => line.startsWith('{')).map(JSON.parse)
  const final = events.findLast(event => event.type === 'final')
  const id = final?.sessionId
  const startEvent = trace.find(event => event.sessionId === id && event.event === 'turn/start')
  const endEvent = trace.findLast(event => event.sessionId === id && event.event === 'turn/end')
  const usage = trace.filter(event => event.event === 'model/usage')
  const sum = key => usage.length && usage.every(event => typeof event[key] === 'number')
    ? usage.reduce((count, event) => count + event[key], 0) : null
  const cacheRead = sum('cacheReadTokens')
  const cacheWrite = sum('cacheWriteTokens')
  const uncachedInput = sum('inputTokens')
  const outputTokens = sum('outputTokens')
  const promptTokens = uncachedInput === null ? null
    : cacheRead === null || cacheWrite === null
      ? (sum('totalTokens') !== null && outputTokens !== null ? sum('totalTokens') - outputTokens : null)
      : uncachedInput + cacheRead + cacheWrite
  const success = result.status === 0 && final?.reason.kind === 'completed'
  return {
    id, success, text: final?.text ?? '', code: result.status,
    failure: result.error?.message ?? (success ? undefined : final?.reason.kind ?? 'no final event'),
    elapsedMs: startEvent && endEvent ? endEvent.time - startEvent.time : null,
    startupIncludedMs, promptTokens, cacheRead, cacheWrite, uncachedInput, outputTokens,
    totalTokens: sum('totalTokens'), calls: trace.filter(row => row.event === 'tools/execute')
      .map(row => ({ sessionId: row.sessionId, tool: row.tool })),
    compression: trace.filter(row => row.event === 'compression/applied'),
    research: trace.filter(row => row.event.startsWith('research/')),
    completedRead: events.some(event => event.type === 'tool_call' && event.tool === 'replay_document')
      && events.some(event => event.type === 'tool_result' && event.status === 'completed'),
    completedResearch: trace.some(event => event.event === 'research/end' && event.stage === 'writer' && event.status === 'completed'),
  }
}

function normalized(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu, '')
}

function scoreAnswer(text, item) {
  if (item.category === 'longbench-adapted') {
    const chars = Array.from(normalized(text))
    const scores = item.answers.map(truth => {
      const expected = Array.from(normalized(truth))
      const counts = new Map()
      for (const char of expected) counts.set(char, (counts.get(char) ?? 0) + 1)
      let overlap = 0
      for (const char of chars) {
        const count = counts.get(char) ?? 0
        if (count > 0) { counts.set(char, count - 1); overlap++ }
      }
      return chars.length + expected.length ? 2 * overlap / (chars.length + expected.length) : 0
    })
    return Math.max(...scores)
  }
  const answer = item.answers[0]
  if (/^\d+(\.\d+)?%?$/.test(answer)) {
    const numeric = text.normalize('NFKC').match(/-?\d+(?:\.\d+)?\s*%?/g) ?? []
    return numeric.length === 1 && Number.parseFloat(numeric[0]) === Number.parseFloat(answer)
      && numeric[0].trim().endsWith('%') === answer.endsWith('%') ? 1 : 0
  }
  return normalized(text) === normalized(answer) ? 1 : 0
}

for (const [index, item] of cases.entries()) {
  if (selected.length && !selected.includes(item.id)) continue
  const three = suite === 'compression-three'
  const conditions = three ? ['off', 'deduplicate', 'truncate']
    : isCompression ? ['off', 'on'] : suite === 'research-native' ? ['native'] : ['single', 'parallel']
  if (three) conditions.push(...conditions.splice(0, index % conditions.length))
  else if (index % 2 === 1) conditions.reverse()
  for (const condition of conditions) {
    const label = item.id + '-' + condition
    if (isCompression) {
      const truncate = three ? condition === 'truncate' : suite === 'compression'
      const overlay = truncate ? 'compression-truncation' : 'compression-evaluation'
      const patches = ['internship', 'evaluation', ...(condition === 'off' ? [] : ['compression', overlay])]
      const first = run(label + '-seed', patches,
        'Call replay_document once with ID ' + item.id + '. Reply READY only after the tool returns.')
      const answer = first.success && first.completedRead ? run(label, patches,
        'Answer only from the earlier replay_document result in this session. Do not call tools. Give only the answer. Question: '
          + item.question, first.id) : null
      const score = answer?.success ? scoreAnswer(answer.text, item) : null
      rows.push({ id: item.id, category: item.category, condition, first, answer, score,
        passed: score !== null && score >= (item.category === 'longbench-adapted' ? 0.8 : 1) })
    } else {
      const parallel = condition === 'parallel'
      const native = condition === 'native'
      const patches = native ? ['research-native'] :
        ['internship', 'evaluation', ...(parallel ? ['research', 'research-evaluation'] : ['research-single'])]
      const result = run(label, patches,
        (native ? 'Research this question directly using native web_search and web_fetch. Work as one agent without delegation. Return a cited Markdown report within 500 words.' :
          parallel ? 'Call parallel_research exactly once and display its Markdown report with its citation links.' :
          'Research this question yourself with custom_search_tool and web_fetch. Return a concise cited Markdown report within 500 words.')
          + (native ? '' : '\nThe enforced budget is six searches and six page reads.')
          + '\nPrioritize relevant official sources. Question:\n' + item.question)
      const citations = [...new Set((result.text.match(/https?:\/\/[^\s\])>,，]+/g) ?? []))]
      rows.push({ id: item.id, condition, result, citations, referenceAudit: 'pending-manual-claim-check' })
    }
    write('results.json', { suite, provenance: input.sources, rows })
    console.log(label, rows.at(-1).answer?.success ?? rows.at(-1).result?.success ?? 'failed')
  }
}
console.log(output)
