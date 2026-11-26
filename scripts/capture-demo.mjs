import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const upstream = join(root, 'upstream', 'deepseek-harness')
const mode = process.argv[2] ?? 'search'
if (!['search', 'research', 'review'].includes(mode)) throw new Error('Use search, research or review.')
const review = mode === 'review'
const pw = join(upstream, 'node_modules', '.pnpm', 'playwright-core@1.61.1', 'node_modules', 'playwright-core', 'index.mjs')
const { chromium } = await import(pathToFileURL(pw).href)
const work = mkdtempSync(join(root, '.local', 'capture-' + mode + '-'))
const workspace = join(work, 'Demo')
mkdirSync(workspace)
const key = review ? undefined : readFileSync(join(root, '.local', 'dsh-home-native', '.env'), 'utf8')
  .match(/^DEEPSEEK_API_KEY=(.+)$/m)?.[1].trim()

const port = await new Promise((resolvePort, reject) => {
  const probe = createServer().once('error', reject)
  probe.listen(0, '127.0.0.1', () => {
    const address = probe.address()
    probe.close(() => resolvePort(address.port))
  })
})
const args = ['--import', 'tsx/esm', 'apps/cli/src/bin.ts', '--profile', 'web',
  '--patch', join(root, 'config', 'internship.yml'),
  '--patch', join(upstream, 'apps', 'web', 'tests', 'pin-browse-picker.overlay.yml')]
if (mode !== 'search') args.push('--patch', join(root, 'config', 'research.yml'))
if (review) {
  for (const overlay of ['research-reviewed', 'fixture']) args.push('--patch', join(root, 'config', overlay + '.yml'))
}
args.push('--host', '127.0.0.1', '--port', String(port), '--no-open')
const server = spawn(process.execPath, args, {
  cwd: upstream, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, ...(key ? { DEEPSEEK_API_KEY: key } : {}), DSH_HOME: join(work, 'home'), DSH_AGENTS_HOME: join(work, 'agents') },
})
const origin = 'http://127.0.0.1:' + port
let stdout = ''
let stderr = ''
server.stdout.setEncoding('utf8').on('data', text => { stdout += text })
server.stderr.setEncoding('utf8').on('data', text => { stderr += text })

const logs = () => stderr.split(/\r?\n/).filter(line => line.startsWith('DSH_TRACE '))
  .map(line => JSON.parse(line.slice('DSH_TRACE '.length)))
let browser
let context
let page
try {
  const deadline = Date.now() + 90000
  let url
  while (!url && Date.now() < deadline && server.exitCode === null) {
    url = stdout.split(/\r?\n/).find(line => line.startsWith('dsh web: ' + origin))?.slice('dsh web: '.length)
    if (!url) await delay(300)
  }
  if (!url) throw new Error('Web launcher did not announce its local URL.')
  browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
  context = await browser.newContext({ locale: 'en-US', viewport: { width: 1220, height: 790 },
    recordVideo: { dir: work, size: { width: 1220, height: 790 } } })
  const videoStartAt = Date.now()
  page = await context.newPage()
  await page.goto(url)
  await page.getByRole('button', { name: 'Continue', exact: true }).click({ timeout: 20000 })
  const composer = page.locator('[data-composer-input][contenteditable="true"]').last()
  await composer.waitFor({ timeout: 25000 })

  const prompt = review ? 'fixture research [fixture-review]' : mode === 'search'
    ? '截至2026年11月25日，微软最近一次已发布的季度财报是哪一财季、哪天发布？请只用 custom_search_tool 搜索，然后给出官方链接和简明回答。'
    : '请调用 parallel_research 一次，比较微软、Alphabet 和亚马逊截至 2025 年 9 月 30 日季度的云业务披露，按公司列出指标和同比，附官方来源。'
  const beforeInputAt = Date.now()
  await composer.click()
  await page.keyboard.type(prompt, { delay: 9 })
  await delay(800)
  const sendAt = Date.now()
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  if (review) {
    await page.getByText('按此大纲继续', { exact: true }).waitFor({ timeout: 20000 })
    assert.equal(logs().filter(row => row.event === 'research/start' && row.stage === 'researcher').length, 0)
    await page.screenshot({ path: join(work, 'outline.png') })
    await delay(1300)
    const answer = page.getByPlaceholder('Type your answer')
    await answer.fill('Microsoft\nAlphabet\nAmazon AWS')
    await delay(1600)
    await page.getByRole('button', { name: /^(Submit|Send answers)$/i }).click()
  }
  const wanted = mode === 'search' ? 'custom_search_tool' : 'parallel_research'
  const until = Date.now() + 480000
  let toolSession
  while (Date.now() < until) {
    const observed = logs()
    toolSession = observed.find(entry => entry.time >= sendAt && entry.event === 'tools/execute' && entry.tool === wanted)?.sessionId
    if (toolSession && observed.some(entry => entry.sessionId === toolSession && entry.event === 'turn/end')) break
    await delay(500)
  }
  const records = logs()
  if (!toolSession || !records.some(entry => entry.sessionId === toolSession && entry.event === 'turn/end')) {
    throw new Error('The expected real Web turn did not finish.')
  }
  if (review) {
    const approved = records.find(row => row.event === 'research/plan-approved')
    const firstWorker = records.find(row => row.event === 'research/start' && row.stage === 'researcher')
    assert.equal(approved?.edited, true)
    assert.equal(approved.topics[2], 'Amazon AWS')
    assert.ok(approved.time <= firstWorker.time)
    assert.deepEqual(records.filter(row => row.event === 'research/review').map(row => row.accepted), [false, true])
    await page.getByText(/AWS grew 20%/i).last().waitFor({ timeout: 15000 })
  }
  await delay(1300)
  await page.screenshot({ path: join(work, 'result.png') })
  const endAt = Date.now()
  const originalPath = await page.video().path()
  await context.close()
  context = undefined
  writeFileSync(join(work, 'capture.json'), JSON.stringify({
    mode, videoStartAt, beforeInputAt, sendAt, endAt, sessionId: toolSession, video: originalPath, trace: records,
  }, null, 2) + '\n')
  console.log('Captured ' + mode + ' Web turn: ' + work)
} finally {
  if (context) await context.close()
  if (browser) await browser.close()
  writeFileSync(join(work, 'server.trace.log'), stderr)
  if (server.exitCode === null) {
    spawnSync('taskkill.exe', ['/PID', String(server.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
  }
}
