import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const local = join(root, '.local')
const demo = join(root, 'demo')
const read = file => JSON.parse(readFileSync(file, 'utf8'))
mkdirSync(join(demo, 'public'), { recursive: true })

function capture(mode, duration) {
  const captures = readdirSync(local).filter(name => name.startsWith('capture-' + mode + '-'))
    .map(name => join(local, name, 'capture.json')).filter(existsSync)
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
  if (captures.length === 0) return null
  const info = read(captures[0])
  const trimStart = Math.max(0, (info.beforeInputAt - info.videoStartAt) / 1000 - .35)
  const full = (info.endAt - info.videoStartAt) / 1000 - trimStart
  const speed = Math.max(1, full / (duration - 2))
  const filter = 'setpts=PTS/' + speed.toFixed(6) + ',tpad=stop_mode=clone:stop_duration=' + duration + ',fps=30'
  const process = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', trimStart.toFixed(3),
    '-i', info.video, '-vf', filter, '-t', String(duration), '-an', '-c:v', 'libx264', '-threads', '4',
    '-pix_fmt', 'yuv420p', join(demo, 'public', mode + '.mp4')], { encoding: 'utf8' })
  assert.equal(process.status, 0, process.stderr)
  return { info, from: info.videoStartAt + trimStart * 1000, speed }
}

const search = capture('search', 20)
const research = capture('research', 25)
const review = capture('review', 17)
if (process.argv[2] === '--clips-only') process.exit(0)
const results = join(root, 'artifacts', 'experiment-results.json')
const evidence = read(existsSync(results) ? results : join(local, 'demo-results.json'))
if (search) {
  evidence.a.trace = search.info.trace.filter(row => row.sessionId === search.info.sessionId)
  evidence.a.sessionId = search.info.sessionId
}
if (research) {
  const starts = research.info.trace.filter(row => row.stage === 'researcher' && row.event === 'research/start')
  if (starts.length === 3) {
    evidence.b3.timeline = starts.map(start => ({
      label: start.label, start: start.time, end: research.info.trace.find(row => row.childId === start.childId
        && row.event === 'research/end').time,
    }))
  }
}
evidence.media = {
  search: !!search, research: !!research, review: !!review,
  searchFrom: search?.from ?? null, searchSpeed: search?.speed ?? null, researchSpeed: research?.speed ?? null,
  reviewFrom: review?.from ?? null, reviewSpeed: review?.speed ?? null,
  reviewSteps: review ? review.info.trace.filter(row =>
    ['research/plan-awaiting', 'research/plan-approved', 'research/review'].includes(row.event)
    || (row.event === 'research/start' && row.label === 'Research report revision')).map(row => ({
    label: row.event === 'research/plan-awaiting' ? '等待确认 · 尚未启动研究员' :
      row.event === 'research/plan-approved' ? '大纲已改 · Amazon AWS' :
        row.event === 'research/start' ? 'Writer 根据反馈重写' :
          row.accepted ? '第二次复核 · 通过' : '第一次复核 · 退回',
    time: row.time,
  })) : [],
}
writeFileSync(join(demo, 'src', 'evidence.json'), JSON.stringify(evidence, null, 2) + '\n')
console.log('Prepared the composition from recorded browser footage and live experiment data.')
