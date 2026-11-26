window.__ModuleLoader__.load({
  id: '@internship/b2-web',
  factory(require) {
    const { createElement: h, useEffect, useRef, useState } = require('react')
    const buttons = [['off', '关闭'], ['deduplicate', '去重'], ['truncate', '截断']]
    const names = Object.fromEntries(buttons)
    const counts = new Intl.NumberFormat('zh-CN')
    const group = {
      display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '5px',
      fontSize: '12px', color: 'var(--dsw-alias-label-secondary)',
    }

    async function status(sessionId, mode) {
      const query = new URLSearchParams({ session: sessionId })
      if (mode) query.set('mode', mode)
      const response = await fetch('./internship/b2?' + query, { method: mode ? 'POST' : 'GET' })
      if (!response.ok) throw new Error('压缩设置暂时不可用')
      return response.json()
    }

    async function benchmark(caseId) {
      const query = caseId ? '?' + new URLSearchParams({ case: caseId }) : ''
      const response = await fetch('./internship/b2/benchmark' + query, { method: caseId ? 'POST' : 'GET' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error)
      return result
    }

    const benchmarkModes = [['off', '关闭压缩'], ['deduplicate', '连续行去重'], ['truncate', '首尾截断']]
    const benchmarkNames = Object.fromEntries(benchmarkModes)
    const format = value => Number.isFinite(value) ? counts.format(Math.round(value)) : '—'
    const percent = (value, digits = 2) => Number.isFinite(value) ? (value * 100).toFixed(digits) + '%' : '—'
    const traceNames = {
      'turn/start': '会话轮开始', 'tool/call': '模型请求工具', 'tools/execute': '执行工具',
      'compression/applied': '应用压缩', 'tool/result': '保存工具结果',
      'model/usage': '模型用量', 'turn/end': '会话轮结束',
    }
    const panelStyles = `
      .b2-panel {width:min(1020px,calc(100vw - 24px));max-height:90vh;overflow:auto;padding:20px;
        color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-module-platform);
        border:1px solid var(--dsw-alias-border-l2);border-radius:12px;font-size:13px;line-height:1.4}
      .b2-panel::backdrop {background:#0008}
      .b2-panel * {box-sizing:border-box}
      .b2-panel h2,.b2-panel h3,.b2-panel p {margin:0}
      .b2-panel h2 {font-size:20px}
      .b2-panel h3 {font-size:15px}
      .b2-panel header,.b2-panel .b2-actions {display:flex;gap:9px;align-items:center;flex-wrap:wrap}
      .b2-panel header {justify-content:space-between;margin-bottom:12px}
      .b2-panel button {font:inherit;color:inherit;cursor:pointer;background:transparent;padding:5px 9px;
        border:1px solid var(--dsw-alias-border-l2);border-radius:6px}
      .b2-panel button:hover,.b2-panel button[aria-pressed=true] {background:var(--dsw-alias-state-business-tertiary)}
      .b2-panel button:disabled {opacity:.5;cursor:default}
      .b2-panel .b2-caption {color:var(--dsw-alias-label-secondary);margin:5px 0 9px}
      .b2-panel .b2-cards {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:8px}
      .b2-panel .b2-card {border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:8px 11px}
      .b2-panel .b2-total {display:flex;align-items:baseline;gap:7px;flex-wrap:wrap;margin:3px 0;font-variant-numeric:tabular-nums}
      .b2-panel .b2-total strong {font-size:23px;letter-spacing:-.02em}
      .b2-panel .b2-scroll {overflow:auto}
      .b2-panel table {width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
      .b2-panel th,.b2-panel td {padding:4px 8px;text-align:left;vertical-align:top;border-bottom:1px solid var(--dsw-alias-border-l2)}
      .b2-panel thead th {font-weight:650;white-space:nowrap;background:var(--dsw-alias-state-business-tertiary)}
      .b2-panel .b2-grid td,.b2-panel .b2-grid th {padding-block:2px;vertical-align:middle}
      .b2-panel .b2-grid .b2-question {text-align:left;padding:1px 0;border:0;width:100%;line-height:1.35}
      .b2-panel .b2-grid th:first-child,.b2-panel .b2-grid td:first-child {white-space:nowrap}
      .b2-panel .b2-grid tr:hover td {background:var(--dsw-alias-state-business-tertiary)}
      .b2-panel code {font-size:12px}
      .b2-panel .b2-verdict {white-space:nowrap;font-weight:650;color:var(--dsw-alias-label-primary)}
      .b2-panel .b2-miss {color:var(--dsw-alias-label-secondary)}
      .b2-panel .b2-detail {table-layout:fixed}
      .b2-panel .b2-detail th:first-child {width:110px}
      .b2-panel .b2-answer {white-space:pre-wrap;overflow-wrap:anywhere;max-height:110px;overflow:auto}
      .b2-panel .b2-section {margin:12px 0}
      .b2-panel .b2-trace-head {margin:8px 0 2px;overflow-wrap:anywhere}
      .b2-panel details {margin-top:8px}
      .b2-panel summary {cursor:pointer}
      @media (max-width:680px) {
        .b2-panel {padding:12px}
        .b2-panel th,.b2-panel td {padding:4px}
        .b2-panel .b2-card {padding:6px}
        .b2-panel .b2-detail {min-width:495px}
      }
    `

    function verdict(row) {
      if (!row) return '—'
      return h('span', { className: row.passed ? 'b2-verdict' : 'b2-miss' }, row.passed ? '✓ 通过' : '× 未通过')
    }

    function Overview({ data, onSelect }) {
      const earlier = data.summary.truncateBaseline
      return h('div', null,
        h('div', { className: 'b2-cards' }, ...benchmarkModes.map(([mode, name]) => {
          const stats = data.summary[mode]
          return h('section', { className: 'b2-card', key: mode },
            h('h3', null, name),
            h('p', { className: 'b2-total' },
              h('strong', null, stats.passed + '/' + stats.cases),
              percent(stats.passed / stats.cases, 0) + ' 严格通过'),
            h('p', null, '平均输入 ' + format(stats.averagePromptTokens) + ' token'),
            h('p', null, '缓存命中率 ' + percent(stats.cacheHitRate)))
        })),
        h('p', { className: 'b2-caption' }, '关闭列取自去重复验。截断原配对的关闭组为 '
          + earlier.passed + '/' + earlier.cases + ' 通过，平均输入 ' + format(earlier.averagePromptTokens)
          + ' token，缓存命中率 ' + percent(earlier.cacheHitRate) + '。指标取会话恢复后的答题轮。'),
        h('div', { className: 'b2-scroll' },
          h('table', { className: 'b2-grid', 'aria-label': '12 题逐题判分' },
            h('thead', null, h('tr', null, ...['编号', '问题', ...benchmarkModes.map(([, name]) => name)]
              .map(label => h('th', { key: label, scope: 'col' }, label)))),
            h('tbody', null, ...data.cases.map(item => h('tr', { key: item.id },
              h('td', null, h('code', null, item.id)),
              h('td', null, h('button', { className: 'b2-question', type: 'button', onClick: () => onSelect(item.id) }, item.question)),
              ...benchmarkModes.map(([mode]) => h('td', { key: mode }, verdict(item.modes[mode])))))))))
    }

    function Trace({ trace, name }) {
      const phases = [['seed', '第 1 轮 · 读取并保存文档'], ['resume', '第 2 轮 · 恢复同一会话并答题']]
      if (!trace?.seed?.events.length) return h('p', { className: 'b2-caption' }, '这条记录暂无可展示的轨迹。')
      const detail = event => {
        if (event.event === 'compression/applied') return format(event.beforeCharacters) + ' → '
          + format(event.afterCharacters) + ' 字符'
        if (event.event === 'model/usage') {
          const input = [event.inputTokens, event.cacheReadTokens, event.cacheWriteTokens]
          return input.every(Number.isFinite) ? '输入 ' + format(input.reduce((sum, value) => sum + value, 0))
            + ' · 缓存命中 ' + format(event.cacheReadTokens) + ' token' : '用量字段不完整'
        }
        if (event.event === 'tool/result') return event.error ? '工具返回错误' : '工具结果写入会话'
        return event.tool ?? ''
      }
      return h('div', { 'aria-label': name + '运行轨迹' }, ...phases.map(([key, label]) => {
        const turn = trace[key]
        if (!turn) return null
        return h('section', { key },
          h('p', { className: 'b2-trace-head' }, h('strong', null, label), ' ',
            h('code', { title: turn.sessionId }, turn.sessionId)),
          h('div', { className: 'b2-scroll' },
            h('table', { 'aria-label': label },
              h('thead', null, h('tr', null, ...['相对时间', 'DSH 事件', '记录']
                .map(column => h('th', { key: column, scope: 'col' }, column)))),
              h('tbody', null, ...turn.events.map((event, index) =>
                h('tr', { key: index },
                  h('td', null, '+' + format(event.ms) + ' ms'),
                  h('td', null, traceNames[event.event], ' ', h('code', null, event.event)),
                  h('td', null, detail(event))))))))
      }))
    }

    function CaseDetails({ item, fresh, onRerun, running, error }) {
      const [traceMode, setTraceMode] = useState('truncate')
      const modes = fresh ?? item.modes
      const rows = [
        ['严格判分', verdict],
        ['本题得分', row => row ? percent(row.score, 0) : '—'],
        ['实际回答', row => h('div', { className: 'b2-answer' }, row?.answer || '—')],
        ['输入 token', row => format(row?.promptTokens)],
        ['缓存命中 token', row => format(row?.cacheRead)],
        ['缓存命中率', row => percent(row?.promptTokens > 0 && Number.isFinite(row.cacheRead) ? row.cacheRead / row.promptTokens : null)],
        ['工具输出字符', row => {
          const event = row?.trace?.seed?.events.find(item => item.event === 'compression/applied')
          return event ? format(event.beforeCharacters) + ' → ' + format(event.afterCharacters) : row ? '原文保留' : '—'
        }],
      ]
      const paired = item.truncateBaseline
      const traceOptions = fresh ? benchmarkModes : [...benchmarkModes, ['truncateBaseline', '截断原关闭组']]
      const trace = traceMode === 'truncateBaseline' ? paired?.trace : modes[traceMode]?.trace
      return h('article', null,
        h('h3', null, h('code', null, item.id), ' · ', item.question),
        h('p', { className: 'b2-caption' }, '参考答案　' + item.answers.join(' / ')),
        h('div', { className: 'b2-actions b2-section' },
          h('button', { type: 'button', disabled: running, onClick: onRerun }, running ? '复跑中…' : '重跑此题的三种策略'),
          h('span', { role: 'status' }, error || (running ? '正在用 DeepSeek 运行三种策略。'
            : fresh ? '本次三组复跑结果' : '已保存的正式实验结果'))),
        h('div', { className: 'b2-scroll' },
          h('table', { className: 'b2-detail', 'aria-label': '本题三种策略对比' },
            h('thead', null, h('tr', null, ...['指标', ...benchmarkModes.map(([, name]) => name)]
              .map(label => h('th', { key: label, scope: 'col' }, label)))),
            h('tbody', null, ...rows.map(([label, value]) => h('tr', { key: label },
              h('th', { scope: 'row' }, label),
              ...benchmarkModes.map(([mode]) => h('td', { key: mode }, value(modes[mode])))))))),
        !fresh && paired ? h('p', { className: 'b2-caption' }, '截断原配对的关闭组 · ', verdict(paired),
          ' · 输入 ' + format(paired.promptTokens) + ' token · 命中 ' + format(paired.cacheRead) + ' token') : null,
        item.loss ? h('details', null, h('summary', null, '查看截断丢失的原文证据'),
          h('p', { className: 'b2-caption' }, '已保存实验中，截断省略了字符 '
            + format(item.loss.omittedStart) + '–' + format(item.loss.omittedEnd) + '，包含第 '
            + item.loss.lineNumber + ' 行'),
          h('p', null, item.loss.originalLine)) : null,
        h('section', { className: 'b2-section', 'aria-label': '运行轨迹' },
          h('h3', null, '运行轨迹'),
          h('p', { className: 'b2-caption' }, '来自评测时的 DSH_TRACE。两轮的会话编号可核对恢复过程。'),
          h('div', { className: 'b2-actions' }, ...traceOptions.map(([mode, name]) =>
            h('button', { type: 'button', key: mode, 'aria-pressed': mode === traceMode, onClick: () => setTraceMode(mode) }, name))),
          h(Trace, { trace, name: traceOptions.find(([mode]) => mode === traceMode)?.[1] ?? '' })))
    }

    function BenchmarkDialog({ onClose }) {
      const dialog = useRef()
      const [data, setData] = useState()
      const [caseId, setCase] = useState()
      const [runs, setRuns] = useState({})
      const [error, setError] = useState('')
      const [running, setRunning] = useState(false)
      useEffect(() => {
        dialog.current.showModal()
        benchmark().then(setData, failure => setError(failure.message))
      }, [])
      const item = data?.cases.find(entry => entry.id === caseId)

      function navigate(id) {
        setCase(id)
        setError('')
        dialog.current.scrollTop = 0
      }

      async function rerun() {
        setRunning(true)
        setError('')
        try {
          const result = await benchmark(caseId)
          setRuns(previous => ({ ...previous, [caseId]: result }))
        } catch (failure) {
          setError(failure.message)
        } finally {
          setRunning(false)
        }
      }

      return h('dialog', { ref: dialog, onClose, className: 'b2-panel', 'aria-label': 'B2 固定任务评测' },
        h('style', null, panelStyles),
        h('header', null, h('h2', null, item ? '逐题对照' : 'B2 评测总览'),
          h('div', { className: 'b2-actions' },
            item ? h('button', { type: 'button', disabled: running, onClick: () => navigate(undefined) }, '返回 12 题总览') : null,
            h('button', { type: 'button', onClick: () => dialog.current.close() }, '关闭题库'))),
        item ? h(CaseDetails, { key: caseId + Boolean(runs[caseId]), item, fresh: runs[caseId],
          onRerun: rerun, running, error }) :
          data ? h(Overview, { data, onSelect: navigate }) : h('p', { role: 'status' }, error || '正在读取 12 道固定题…'))
    }

    function Controls({ sessionId, useSession, useInput, inputActions }) {
      const running = useSession(session => session.running) ?? false
      const draftInUse = useInput(input => input.draft.trim() !== '' || input.attachmentIds.length > 0 || input.phase !== 'plain')
      const [data, setData] = useState()
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [benchmarkOpen, setBenchmarkOpen] = useState(false)

      useEffect(() => {
        let current = true
        status(sessionId).then(value => { if (current) setData(value) },
          failure => { if (current) setError(failure.message) })
        return () => { current = false }
      }, [sessionId, running])

      async function choose(mode) {
        setBusy(true)
        setError('')
        try {
          setData(await status(sessionId, mode))
        } catch (failure) {
          setError(failure.message)
        } finally {
          setBusy(false)
        }
      }

      function button(label, action, selected, unavailable = false) {
        return h('button', {
          key: label, type: 'button', onClick: action, disabled: busy || running || !data || unavailable,
          'aria-pressed': selected,
          style: {
            font: 'inherit', padding: '2px 7px', cursor: 'pointer',
            borderRadius: 'var(--dsw-radius-xs)', border: '1px solid var(--dsw-alias-border-l2)',
            background: selected ? 'var(--dsw-alias-state-business-tertiary)' : 'none',
            color: selected ? 'var(--dsw-alias-state-business-primary)' : 'inherit',
            fontWeight: selected ? 650 : 400,
          },
        }, label)
      }
      const last = data?.last
      const result = last && (names[last.strategy] + ' · ' + counts.format(last.beforeCharacters) + ' → '
        + counts.format(last.afterCharacters) + ' 字符'
        + (last.middleFact === null ? '' : ' · MID_FACT_42 ' + (last.middleFact ? '保留' : '已裁掉')))
      return h('div', { 'data-b2-controls': '', role: 'group', 'aria-label': 'B2 上下文压缩', style: group },
        h('strong', null, 'B2 压缩'),
        ...buttons.map(([mode, label]) => button(label, () => choose(mode), data?.mode === mode)),
        data?.fixture ? button('运行离线样例', () => {
          inputActions.setDraft('fixture web evidence')
          inputActions.submit(undefined, 'click')
        }, undefined, draftInUse) : button('固定任务（12）', () => setBenchmarkOpen(true)),
        h('span', { role: 'status' }, error || (result ? '最近一次 · ' + result : '')),
        benchmarkOpen ? h(BenchmarkDialog, { onClose: () => setBenchmarkOpen(false) }) : null,
      )
    }

    const dock = 'conversation.input.left'
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject(dock, () => ctx.slots.register({ name: dock, id: 'internship-b2', order: 6 },
          props => h(Controls, { ...props, key: props.sessionId })))
      },
    }
  },
})
