import React, { type ReactNode } from 'react'
import { AbsoluteFill, Composition, OffthreadVideo, Sequence, interpolate, registerRoot, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion'
import { theme as t } from './theme'
import evidence from './evidence.json'

const fps = 30
const progress = (frame: number, a: number, b: number) => interpolate(frame, [a, b], [0, 1], {
  easing: t.ease.inOut, extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
})
const number = (value: number | null) => value === null ? '—' : Math.round(value).toLocaleString('en-US')
const rate = (value: number | null) => value === null ? '—' : (value * 100).toFixed(1) + '%'
const seconds = (value: number | null) => value === null ? '—' : (value / 1000).toFixed(1) + ' 秒'
const panel: React.CSSProperties = { background: t.panel, border: '1px solid ' + t.edge, borderRadius: 20, overflow: 'hidden' }

function Enter({ children, delay = 0 }: { children: ReactNode, delay?: number }) {
  const frame = useCurrentFrame()
  const { fps, durationInFrames } = useVideoConfig()
  const p = spring({ frame: frame - delay, fps, config: t.spring, durationInFrames: Math.round(fps * .55) })
  const out = progress(frame, durationInFrames - Math.round(fps * .29), durationInFrames - 1)
  return <div style={{ opacity: p * (1 - out), transform: 'translateY(' + ((1 - p) * 24 - out * 10) + 'px) scale(' + (.985 + .015 * p) + ')' }}>{children}</div>
}

function Shell({ section, title, cue, children }: { section: string, title: string, cue: string, children: ReactNode }) {
  const frame = useCurrentFrame()
  return <AbsoluteFill style={{ backgroundColor: t.bg, color: t.text, fontFamily: t.type, padding: '68px 83px 63px' }}>
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse at ' + (12 + Math.sin(frame / 105) * 3) + '% 0%, ' + t.lightPanel + ', transparent 59%)' }} />
    <div style={{ position: 'relative' }}>
      <div style={{ fontFamily: t.mono, fontSize: 23, color: t.blue, marginBottom: 18 }}>{section}</div>
      <div style={{ fontSize: 62, fontWeight: 750, letterSpacing: -2, lineHeight: 1.16 }}>{title}</div>
      <div style={{ marginTop: 35 }}>{children}</div>
    </div>
    <div style={{ position: 'absolute', left: 83, right: 83, bottom: 57, display: 'flex', justifyContent: 'space-between', borderTop: '1px solid ' + t.edge, paddingTop: 22, color: t.muted, fontSize: 24 }}>{cue}<span style={{ fontFamily: t.mono }}>DSH · d98f5d6</span></div>
    <AbsoluteFill style={{ pointerEvents: 'none', background: 'radial-gradient(ellipse at center, transparent 72%, rgba(0,0,0,.12))' }} />
  </AbsoluteFill>
}

function Intro() {
  return <Shell section="招商证券线上实习  /  第六题" title="DSH 插件" cue="实际模型与搜索 API · Windows 原生运行">
    <Enter delay={6}><div style={{ fontSize: 70, marginTop: 70, lineHeight: 1.3, fontWeight: 750 }}>自定义搜索<br/>上下文压缩<br/>三路并行研究</div></Enter>
  </Shell>
}

const wantedEvents = ['turn/start', 'agent/pre-step', 'step/start', 'tool/call', 'tools/execute', 'tool/result', 'turn/end']
function Search() {
  const frame = useCurrentFrame()
  const trace = evidence.a.trace
  const start = trace[0].time
  let last = -1
  const selected = wantedEvents.map(kind => trace[last = trace.findIndex((item, index) => index > last && item.event === kind)])
  const clip = evidence.media.search
  return <Shell section="A  /  SEARCH" title="一条真实请求，跟完整事件链" cue="输入问题 → 自定义搜索 → 官方来源 → 回答">
    <div style={{ display: 'grid', gridTemplateColumns: '1098px 1fr', gap: 29 }}>
      <Enter>
        <div style={{ ...panel, height: 697 }}>
          {clip ? <OffthreadVideo muted src={staticFile('search.mp4')} style={{ width: '100%', height: '100%', objectFit: 'contain' }}/> :
            <div style={{ padding: 37 }}>
              <div style={{ color: t.blue, fontSize: 28, marginBottom: 16 }}>用户问题</div>
              <div style={{ fontSize: 38, lineHeight: 1.35 }}>{evidence.a.question}</div>
              <div style={{ color: t.blue, fontSize: 28, margin: '30px 0 15px' }}>DSH 实际输出</div>
              <div style={{ fontSize: 32, lineHeight: 1.5 }}>{evidence.a.answer.replaceAll('**', '').split('\n').slice(0, 6).join('\n')}</div>
            </div>}
        </div>
      </Enter>
      <Enter delay={6}><div style={{ ...panel, height: 697, padding: '34px 30px' }}>
        <div style={{ color: t.blue, fontSize: 25, marginBottom: 23 }}>终端事件 · 原始时间戳</div>
        {selected.map((item, index) => {
          const when = evidence.media.searchFrom === null ? index * 14 + 5
            : Math.max(0, Math.round((item.time - evidence.media.searchFrom) / 1000 / (evidence.media.searchSpeed ?? 1) * fps))
          const visible = progress(frame, when, when + 18)
          return <div key={item.event} style={{ opacity: visible, transform: 'translateX(' + ((1 - visible) * 9) + 'px)', borderBottom: '1px solid ' + t.edge, display: 'flex', justifyContent: 'space-between', gap: 14, alignItems: 'center', fontFamily: t.mono, padding: '15px 0', fontSize: 24 }}>
            <span>{item.event}</span><span style={{ color: t.muted }}>{((item.time - start) / 1000).toFixed(2)}s</span>
          </div>
        })}
        <div style={{ fontSize: 23, color: t.blue, marginTop: 27 }}>custom_search_tool → {evidence.a.sources.length} 条来源</div>
        <div style={{ fontFamily: t.mono, color: t.muted, marginTop: 18, fontSize: 18 }}>{evidence.a.sessionId.slice(0, 21)}…</div>
      </div></Enter>
    </div>
  </Shell>
}

function Compression() {
  const { b2 } = evidence
  const revised = b2.revision!
  const saving = 1 - (revised.on.averagePromptTokens ?? 0) / (revised.off.averagePromptTokens ?? 1)
  const facts = (condition: string) => revised.rows.filter(item => item.condition === condition && item.factCorrect).length
  return <Shell section="B2  /  CONTEXT" title="合并重复行，保留中段证据" cue="同一模型与文档 · 12 题配对 · 独立进程恢复会话">
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28 }}>
      {([['关闭压缩', 'off', revised.off, t.gray], ['开启去重', 'on', revised.on, t.blue]] as const).map(([label, condition, values, color], i) =>
        <Enter key={label} delay={i * 6}><div style={{ ...panel, padding: '29px 36px', borderTop: '4px solid ' + color }}>
          <div style={{ fontSize: 27, color }}>{label}</div>
          <div style={{ marginTop: 8, fontSize: 87, fontWeight: 750, fontVariantNumeric: 'tabular-nums' }}>{number(values.averagePromptTokens)}</div>
          <div style={{ fontSize: 24, color: t.muted }}>恢复轮平均输入 token</div>
          <div style={{ display: 'flex', gap: 40, marginTop: 21, fontSize: 27 }}>事实正确 {facts(condition)}/{values.cases}<span>缓存命中 {rate(values.cacheHitRate)}</span></div>
        </div></Enter>)}
    </div>
    <Enter delay={16}><div style={{ ...panel, padding: '24px 36px', marginTop: 25 }}>
      <div style={{ color: t.gold, fontSize: 27, marginBottom: 15 }}>输入减少 {rate(saving)} · {revised.documents.filter(doc => doc.exactRoundTrip).length} 份文档全部逐字还原</div>
      <div style={{ fontSize: 24, color: t.muted, marginBottom: 15 }}>相同正文 ×17 → 保留原文 1 行，记录额外重复 16 次</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, borderTop: '1px solid ' + t.edge, paddingTop: 17 }}>
        {b2.losses.map(item => <div key={item.id} style={{ fontSize: 23, lineHeight: 1.5 }}>
          <div>{item.question}</div>
          <div style={{ color: t.muted }}>首尾截断答「{item.on.split('：')[0]}」</div>
          <div style={{ color: t.blue }}>去重后答「{revised.rows.find(row => row.id === item.id && row.condition === 'on')?.answer}」</div>
        </div>)}
      </div>
    </div></Enter>
  </Shell>
}

function Research() {
  const frame = useCurrentFrame()
  const budget = evidence.b3.budget!
  const rows = budget.timeline
  const first = Math.min(...rows.map(row => row.start))
  const last = Math.max(...rows.map(row => row.end))
  const span = Math.max(1, last - first)
  const clip = evidence.media.research
  const topics = [
    { label: '微软 · Azure', focus: '云业务增速、Microsoft Cloud 收入与汇率口径' },
    { label: 'Alphabet · Google Cloud', focus: '分部收入、利润与 Workspace 的统计范围' },
    { label: '亚马逊 · AWS', focus: '分部销售额、利润与三家指标的可比性' },
  ]
  return <Shell section="B3  /  RESEARCH" title="三个独立研究任务，汇成一份报告" cue="规划 → 并行搜索与阅读 → Markdown 汇总">
    <div style={{ display: 'grid', gridTemplateColumns: '1040px 1fr', gap: 31 }}>
      <Enter><div style={{ ...panel, height: 670 }}>
        {clip ? <OffthreadVideo muted src={staticFile('research.mp4')} style={{ width: '100%', height: '100%', objectFit: 'contain' }}/> :
          <div style={{ padding: 37 }}>
            {frame < fps * 13 ? <>
              <div style={{ color: t.blue, fontSize: 26, marginBottom: 16 }}>题目与规划 · 根据原始日志整理</div>
              <div style={{ fontSize: 36, lineHeight: 1.45, marginBottom: 32 }}>比较微软、Alphabet 和亚马逊截至 2025 年 9 月 30 日季度的云业务披露，并附官方出处。</div>
              {topics.map(topic => <div key={topic.label} style={{ borderTop: '1px solid ' + t.edge, padding: '18px 0', fontSize: 27, lineHeight: 1.44 }}>
                <div>{topic.label}</div><div style={{ fontSize: 24, color: t.muted }}>{topic.focus}</div>
              </div>)}
            </> : <>
              <div style={{ color: t.blue, fontSize: 26, marginBottom: 17 }}>实际 Markdown 报告 · 核心事实摘录</div>
              {budget.audits.find(item => item.id === 'cloud-finance' && item.condition === 'parallel')?.checks
                .filter(check => check.core).map((check, index) => (
                  <div key={check.claim} style={{ borderTop: '1px solid ' + t.edge, padding: '22px 0' }}>
                    <div style={{ fontSize: 30, lineHeight: 1.45 }}>{check.claim}</div>
                    <div style={{ color: t.muted, fontSize: 22, marginTop: 6 }}>{['Microsoft Investor Relations', 'Alphabet SEC Exhibit 99.1', 'About Amazon 财报原文'][index]}</div>
                  </div>
                ))}
              <div style={{ color: t.blue, fontSize: 24, marginTop: 24 }}>三家公司披露口径不同，报告逐项注明</div>
            </>}
          </div>}
      </div></Enter>
      <Enter delay={6}><div style={{ ...panel, height: 670, padding: '36px 31px' }}>
        <div style={{ fontSize: 26, color: t.blue, marginBottom: 24 }}>三条子会话 · 实测时间轴</div>
        {rows.map((item, index) => <div key={item.label} style={{ margin: '31px 0 35px' }}>
          <div style={{ fontSize: 23, lineHeight: 1.3, marginBottom: 12 }}>{item.label.split(/[:：]/u)[0].replace(/^Scope \d+ — /u, '').replace(/\s+\(.+\)$/u, '')}</div>
          <div style={{ height: 14, borderRadius: 8, background: t.lightPanel, position: 'relative' }}>
            <div style={{ position: 'absolute', height: '100%', borderRadius: 8, background: t.blue,
              left: ((item.start - first) / span * 100) + '%',
              width: ((item.end - item.start) / span * 100 * progress(frame, 20 + index * 6, 97 + index * 6)) + '%' }}/>
          </div>
          <div style={{ marginTop: 9, fontFamily: t.mono, fontSize: 20, color: t.muted }}>{((item.end - item.start) / 1000).toFixed(1)}s</div>
        </div>)}
      </div></Enter>
    </div>
  </Shell>
}

function Results() {
  const budget = evidence.b3.budget!
  const native = evidence.b3.native
  const count = (mode: string) => (mode === 'native' ? native?.audits : budget.audits)
    ?.find(item => item.id === 'cloud-finance' && item.condition === mode)?.checks.filter(check => check.core !== false)
  const rows = [...(native?.rows ?? []), ...budget.rows].filter(row => row.id === 'cloud-finance')
    .sort((a, b) => ['native', 'single', 'parallel'].indexOf(a.condition) - ['native', 'single', 'parallel'].indexOf(b.condition))
  const labels: Record<string, string> = { native: '原生单 Agent', single: '同额度单 Agent', parallel: '同额度三路并行' }
  return <Shell section="B3  /  SAME QUESTION" title="同一道财报题，实测对照" cue="同额度两组各上限 6 次搜索和 6 次阅读 · 图内为实际调用数">
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(' + rows.length + ', 1fr)', gap: 24 }}>
      {rows.map((item, index) => <Enter key={item.condition} delay={index * 6}>
        <div style={{ ...panel, padding: '37px 31px 46px', borderTop: '4px solid ' + (item.condition === 'parallel' ? t.blue : t.gray) }}>
          <div style={{ fontSize: 30, color: item.condition === 'parallel' ? t.blue : t.muted }}>{labels[item.condition]}</div>
          <div style={{ fontSize: 69, fontWeight: 750, margin: '12px 0 26px' }}>{seconds(item.elapsedMs)}</div>
          <div style={{ display: 'grid', gap: 19, fontSize: 29 }}>
            <div>{number(item.tokenTotal)} 总 token</div>
            <div>{item.citations.length} 条去重引用链接</div>
            <div>核心引文抽查 {count(item.condition)?.filter(check => check.supported).length}/{count(item.condition)?.length}</div>
            <div style={{ color: t.muted }}>{item.searches} 次搜索 · {item.reads} 次阅读</div>
          </div>
        </div>
      </Enter>)}
    </div>
  </Shell>
}

function Review() {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const { reviewFrom, reviewSpeed, reviewSteps } = evidence.media
  return <Shell section="B3  /  REVIEW" title="确认大纲，再审核证据" cue="DSH Web 受控验证 · 固定错误草稿用于复现退回">
    <div style={{ display: 'grid', gridTemplateColumns: '1098px 1fr', gap: 29 }}>
      <Enter><div style={{ ...panel, height: 697 }}>
        <OffthreadVideo muted src={staticFile('review.mp4')} style={{ width: '100%', height: '100%', objectFit: 'contain' }}/>
      </div></Enter>
      <Enter delay={6}><div style={{ ...panel, height: 697, padding: '37px 30px' }}>
        <div style={{ color: t.blue, marginBottom: 22, fontSize: 26 }}>终端事件 · 同一轮记录</div>
        {reviewSteps.map(({ label, time }) => {
          const offset = (time - (reviewFrom ?? time)) / 1000 / (reviewSpeed ?? 1)
          const at = Math.round(offset * fps)
          const visible = progress(frame, at, at + Math.round(.48 * fps))
          return <div key={label} style={{
            fontSize: 23, lineHeight: 1.35, padding: '21px 0', display: 'flex', gap: 15, alignItems: 'center',
            opacity: visible, transform: 'translateY(' + ((1 - visible) * 9) + 'px) scale(' + (.99 + .01 * visible) + ')',
            borderBottom: '1px solid ' + t.edge,
          }}>
            <span style={{ fontFamily: t.mono, color: t.muted }}>{offset.toFixed(1)}s</span>
            <span>{label}</span>
          </div>
        })}
      </div></Enter>
    </div>
  </Shell>
}

const components = [
  { Scene: Intro, seconds: 5 }, { Scene: Search, seconds: 20 }, { Scene: Compression, seconds: 18 },
  { Scene: Research, seconds: 25 }, { Scene: Results, seconds: 10 },
  ...(evidence.media.review ? [{ Scene: Review, seconds: 17 }] : []),
]
function Demo() {
  let frame = 0
  return <AbsoluteFill>{components.map(({ Scene, seconds }) => {
    const from = frame
    const duration = seconds * fps
    frame += duration
    return <Sequence key={Scene.name} from={from} durationInFrames={duration}><Scene/></Sequence>
  })}</AbsoluteFill>
}

function Root() {
  return <Composition id="InternshipDemo" component={Demo}
    durationInFrames={components.reduce((sum, scene) => sum + scene.seconds, 0) * fps}
    fps={fps} width={1920} height={1080}/>
}
registerRoot(Root)
