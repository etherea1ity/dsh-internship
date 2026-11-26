import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expandRepeatedLines } from '../plugins/compression.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const cwd = join(root, 'upstream', 'deepseek-harness')
const scratch = join(root, '.local')
mkdirSync(scratch, { recursive: true })
const work = mkdtempSync(join(scratch, 'fixture-'))
const artifacts = join(root, 'artifacts', 'offline-fixture')
mkdirSync(artifacts, { recursive: true })

function run(label, home, patches, prompt, sessionId) {
  const args = ['--import', 'tsx/esm', 'apps/cli/src/bin.ts', '--profile', 'headless']
  for (const patch of ['internship', 'fixture', ...patches]) {
    args.push('--patch', join(root, 'config', patch + '.yml'))
  }
  args.push('--json')
  if (sessionId) args.push('--session-id', sessionId)
  args.push(prompt)
  const result = spawnSync(process.execPath, args, {
    cwd, encoding: 'utf8', timeout: 180000,
    env: { ...process.env, DSH_HOME: join(work, home), DSH_AGENTS_HOME: join(work, home + '-agents') },
  })
  const out = result.stdout ?? ''
  const err = result.stderr ?? ''
  writeFileSync(join(work, label + '.stdout.log'), out)
  writeFileSync(join(work, label + '.stderr.log'), err)
  if (result.error) throw result.error
  assert.equal(result.status, 0, err)
  const trace = err.split(/\r?\n/).filter(line => line.startsWith('DSH_TRACE '))
    .map(line => JSON.parse(line.slice('DSH_TRACE '.length)))
  const events = out.split(/\r?\n/).filter(line => line.startsWith('{')).map(JSON.parse)
  const final = events.findLast(event => event.type === 'final')
  assert.equal(final?.reason.kind, 'completed')
  assert.ok(final.text, label + ' must produce a final answer')
  return { trace, events, final }
}

const save = (name, result) => {
  const trace = result.trace.map(row => JSON.stringify(row)).join('\n') + '\n'
  writeFileSync(join(artifacts, name + '.trace.jsonl'), trace)
  const markdown = result.final.text.split('\n').map(line => line.trimEnd()).join('\n')
  writeFileSync(join(artifacts, name + '.answer.md'), markdown + '\n')
}

const search = run('search', 'search', [], 'fixture search')
const expected = ['turn/start', 'agent/pre-step', 'step/start', 'tool/call', 'tools/execute', 'tool/result', 'turn/end']
let index = 0
for (const entry of search.trace) if (entry.event === expected[index]) index++
assert.equal(index, expected.length, 'Complete trace sequence')
const searchResult = search.events.find(event => event.type === 'tool_result')
assert.equal(JSON.parse(searchResult.result.split('\n').slice(1).join('\n')).length, 3)
save('a-search', search)
console.log('A passed: three fixture sources, final answer and full trace.')

const off = run('compression-off', 'off', [], 'fixture evidence')
const onPatches = ['compression', 'compression-fixture']
const on = run('compression-on', 'on', onPatches, 'fixture evidence')
assert.match(off.final.text, /MID_FACT_42/)
assert.doesNotMatch(on.final.text, /MID_FACT_42/)
assert.ok(on.trace.some(entry => entry.event === 'compression/applied'))
const resumedOff = run('resume-off', 'off', [], 'Read the saved evidence', off.final.sessionId)
const resumedOn = run('resume-on', 'on', onPatches, 'Read the saved evidence', on.final.sessionId)
assert.equal(resumedOff.final.text, 'MID_FACT_42')
assert.equal(resumedOn.final.text, 'MID_FACT_MISSING')
for (const [name, result] of Object.entries({ off, on, resumedOff, resumedOn })) save('b2-' + name, result)
console.log('B2 truncation passed: intentional middle loss and separate-process resume.')

const pageOff = run('page-off', 'page-off', [], 'fixture web evidence')
const pageOn = run('page-on', 'page-on', ['compression'], 'fixture web evidence')
const applied = pageOn.trace.find(event => event.event === 'compression/applied')
assert.equal(applied.tool, 'web_fetch')
assert.equal(applied.strategy, 'deduplicate')
assert.ok(applied.afterCharacters < applied.beforeCharacters)
assert.equal(expandRepeatedLines(pageOn.final.text), pageOff.final.text)
const pageResume = run('page-resume', 'page-on', ['compression'], 'Read the saved evidence', pageOn.final.sessionId)
assert.equal(pageResume.final.text, 'MID_FACT_42')
console.log('B2 deduplication passed: web_fetch, exact reconstruction and new-process resume.')

const research = run('research', 'research', ['research'], 'fixture research')
const starts = research.trace.filter(row => row.event === 'research/start' && row.stage === 'researcher')
const ends = research.trace.filter(row => row.event === 'research/end' && row.stage === 'researcher')
assert.equal(starts.length, 3)
assert.equal(ends.length, 3)
assert.ok(Math.max(...starts.map(row => row.time)) <= Math.min(...ends.map(row => row.time)),
  'All three research workers must overlap.')
const childIds = new Set(starts.map(row => row.childId))
for (const tool of ['custom_search_tool', 'web_fetch']) {
  const sessions = new Set(research.trace.filter(row => childIds.has(row.sessionId) && row.event === 'tools/execute'
    && row.tool === tool).map(row => row.sessionId))
  assert.equal(sessions.size, 3, tool + ' must run in all three research sessions.')
}
assert.equal(research.trace.filter(row => row.event === 'research/end' && row.stage === 'writer').length, 1)
for (const childId of childIds) {
  assert.equal(research.trace.filter(row => row.sessionId === childId && row.event === 'tools/execute' && row.tool === 'web_fetch').length, 2)
  assert.equal(research.trace.filter(row => row.sessionId === childId && row.event === 'research/quota-denied' && row.tool === 'web_fetch').length, 1)
}
const writer = research.trace.find(row => row.event === 'research/start' && row.stage === 'writer')
assert.deepEqual(research.trace.find(row => row.event === 'research/scope' && row.sessionId === writer.childId).tools, [])
assert.ok(!research.trace.some(row => row.event === 'tools/execute' && row.sessionId === writer.childId))
assert.match(research.final.text, /# Fixture report/)
assert.equal((research.final.text.match(/\]\(https:/g) ?? []).length, 3)
save('b3-research', research)
console.log('B3 passed: 3 overlapping workers, read caps enforced, tool-free writer and three citations.')

const reviewed = run('research-reviewed', 'research-reviewed', [
  'research', 'research-reviewed', 'fixture-plan-answer',
], 'fixture research [fixture-review]')
const waiting = reviewed.trace.findIndex(row => row.event === 'research/plan-awaiting')
const approved = reviewed.trace.findIndex(row => row.event === 'research/plan-approved')
const firstWorker = reviewed.trace.findIndex(row => row.event === 'research/start' && row.stage === 'researcher')
assert.ok(waiting >= 0 && waiting < approved && approved < firstWorker)
assert.deepEqual(reviewed.trace[approved].topics, ['Microsoft', 'Alphabet', 'Amazon AWS'])
assert.equal(reviewed.trace[approved].edited, true)
assert.ok(reviewed.trace.some(row => row.event === 'research/start' && row.label === 'Amazon AWS'))
const verdicts = reviewed.trace.filter(row => row.event === 'research/review')
assert.deepEqual(verdicts.map(row => row.accepted), [false, true])
assert.match(verdicts[0].issues, /no Markdown source links/)
assert.match(verdicts[0].issues, /20%/)
assert.match(reviewed.final.text, /AWS grew 20%/)
assert.doesNotMatch(reviewed.final.text, /99%/)
save('b3-reviewed', reviewed)
console.log('B3 options passed: edited outline gated the fan-out, and a faulty draft was rejected, revised and accepted.')
