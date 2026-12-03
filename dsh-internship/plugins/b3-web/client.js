window.__ModuleLoader__.load({
  id: '@internship/b3-web',
  factory(require) {
    const { createElement: h, useEffect, useRef, useState } = require('react')
    const modes = { native: '原生单 Agent', single: '同额度单 Agent', parallel: '同额度三路并行' }
    const roles = { planner: 'Planner', researcher: '研究员', writer: 'Writer' }
    const tabs = [['compare', '三题对照'], ['timeline', '并行轨迹'], ['plan', '人工审纲'], ['review', '自动复核']]
    const number = value => Number.isFinite(value) ? value.toLocaleString('zh-CN') : '—'
    const seconds = value => Number.isFinite(value) ? (value / 1000).toFixed(1) + ' 秒' : '—'

    const styles = `
      .b3-panel {width:min(1020px,calc(100vw - 24px));max-height:92vh;overflow:auto;padding:18px;
        color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-module-platform);
        border:1px solid var(--dsw-alias-border-l2);border-radius:12px;font-size:13px;line-height:1.45}
      .b3-panel::backdrop {background:#0008}
      .b3-panel * {box-sizing:border-box}
      .b3-panel h2,.b3-panel h3,.b3-panel p {margin:0}
      .b3-panel h2 {font-size:20px}
      .b3-panel h3 {font-size:15px}
      .b3-panel header,.b3-actions {display:flex;gap:6px;align-items:center;flex-wrap:wrap}
      .b3-panel header {justify-content:space-between;margin-bottom:10px}
      .b3-panel button {color:inherit;background:transparent;border:1px solid var(--dsw-alias-border-l2);
        font:inherit;padding:4px 8px;border-radius:5px;cursor:pointer}
      .b3-panel button:hover,.b3-panel button[aria-pressed=true] {background:var(--dsw-alias-state-business-tertiary)}
      .b3-panel button[aria-pressed=true] {font-weight:650}
      .b3-caption {color:var(--dsw-alias-label-secondary);margin:7px 0!important}
      .b3-scroll {overflow:auto}
      .b3-panel table {border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
      .b3-panel th,.b3-panel td {padding:4px 7px;border-bottom:1px solid var(--dsw-alias-border-l2);text-align:left;vertical-align:top}
      .b3-panel thead th {background:var(--dsw-alias-state-business-tertiary);white-space:nowrap}
      .b3-panel .b3-number {text-align:right;white-space:nowrap}
      .b3-panel .b3-task {text-align:left;border:0;padding:0}
      .b3-panel .b3-case {width:26%;min-width:124px}
      .b3-panel .b3-pair {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}
      .b3-panel .b3-box {border:1px solid var(--dsw-alias-border-l2);border-radius:7px;padding:7px 10px}
      .b3-panel section {margin:12px 0}
      .b3-panel ol {list-style:decimal;margin:5px 0 0;padding-left:24px}
      .b3-panel pre {white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5}
      .b3-panel summary {cursor:pointer;color:var(--dsw-alias-state-business-primary)}
      .b3-panel a {color:var(--dsw-alias-state-business-primary);text-decoration:underline;overflow-wrap:anywhere}
      .b3-panel code {font-size:11px}
      .b3-track {height:15px;position:relative;background:var(--dsw-alias-state-business-tertiary);border-radius:2px}
      .b3-bar {position:absolute;height:100%;min-width:2px;border-radius:2px;
        background:var(--dsw-alias-state-business-primary)}
      .b3-bar[data-role=planner],.b3-bar[data-role=writer] {opacity:.52}
      .b3-bar[data-failed=true] {background:var(--dsw-alias-label-secondary)}
      .b3-state {font-weight:650}
      .b3-panel .b3-spaced {margin-top:10px}
    `

    function Table({ label, columns, children }) {
      return h('div', { className: 'b3-scroll' }, h('table', { 'aria-label': label },
        h('thead', null, h('tr', null, ...columns.map((column, index) =>
          h('th', { key: column, scope: 'col', className: index >= 2 ? 'b3-number' : undefined }, column)))),
        h('tbody', null, children)))
    }

    function Compare({ tasks, onSelect }) {
      return h('section', null,
        h('p', { className: 'b3-caption' }, '正式实测 · 同额度两组各最多 6 次搜索和 6 次阅读。点击题目可查看原始回答与引文抽查。'),
        h(Table, { label: '三题三组实测对照', columns: ['任务', '模式', '耗时', '总 token', '搜索／阅读', '链接数', '核心引文核验'] },
          tasks.flatMap(task => task.modes.map((row, index) => {
            const core = row.checks.filter(check => check.core !== false)
            return h('tr', { key: task.id + row.condition },
              index === 0 ? h('th', { rowSpan: task.modes.length, scope: 'rowgroup', className: 'b3-case' },
                h('button', { className: 'b3-task', type: 'button', onClick: () => onSelect(task.id) },
                  task.title, h('br'), h('code', null, task.id))) : null,
              h('td', null, modes[row.condition]),
              ...[seconds(row.elapsedMs), number(row.tokenTotal), row.searches + '／' + row.reads,
                row.citations.length, core.length ? core.filter(check => check.supported).length + '/' + core.length : '—']
                .map((value, idx) => h('td', { className: 'b3-number', key: idx }, value)))
          }))))
    }

    function Reports({ task, onBack, onTimeline }) {
      const [mode, setMode] = useState('parallel')
      const row = task.modes.find(item => item.condition === mode)
      return h('section', null,
        h('h3', null, task.title, ' ', h('code', null, task.id)),
        h('div', { className: 'b3-actions b3-spaced' },
          h('button', { type: 'button', onClick: onBack }, '返回三题对照'),
          ...task.modes.map(item => h('button', { key: item.condition, type: 'button',
            'aria-pressed': mode === item.condition, onClick: () => setMode(item.condition) }, modes[item.condition])),
          h('button', { type: 'button', onClick: onTimeline }, '看此题并行轨迹')),
        h('p', { className: 'b3-caption' }, seconds(row.elapsedMs) + ' · ' + number(row.tokenTotal) + ' token · ' + row.citations.length + ' 条去重链接'),
        h('h3', null, '原始回答'),
        h('pre', { 'aria-label': '原始 Markdown 回答' }, row.answer),
        h('h3', null, '引文抽查'),
        h(Table, { label: '逐条引文核验', columns: ['论点', '核验结果'] },
          row.checks.map(check => h('tr', { key: check.claim },
            h('td', null, check.claim, ' ', h('a', { href: check.url, target: '_blank', rel: 'noreferrer' }, '查看原文')),
            h('td', null, check.supported ? '原文支持' : '存在问题', check.note ? ' · ' + check.note : '')))))
    }

    function Timeline({ tasks, task, onSelect }) {
      const { stages, events, actualExecutions } = task.timeline
      const workers = stages.filter(item => item.role === 'researcher')
      const span = Math.max(1, ...stages.map(item => item.to ?? item.from))
      const overlap = Math.max(0, Math.min(...workers.map(item => item.to)) - Math.max(...workers.map(item => item.from)))
      const shortNames = task.id === 'cloud-finance' ? ['微软', 'Alphabet', '亚马逊'] : []
      function stageName(stage) {
        if (stage.role !== 'researcher') return roles[stage.role]
        const i = workers.indexOf(stage)
        return shortNames[i] ? shortNames[i] + '研究员' : '研究员 ' + (i + 1)
      }
      return h('section', null,
        h('div', { className: 'b3-actions', 'aria-label': '选择轨迹任务' }, ...tasks.map(item =>
          h('button', { key: item.id, type: 'button', onClick: () => onSelect(item.id), 'aria-pressed': item.id === task.id }, item.title))),
        h('p', { className: 'b3-caption' }, '正式实测 · 以 Planner 启动为零点 · 三路共同运行 ' + seconds(overlap)),
        h(Table, { label: '实际并行时间线', columns: ['角色', '时间线', '相对开始', '持续时间', '状态'] },
          stages.map(stage => h('tr', { key: stage.id },
            h('th', { scope: 'row', title: stage.label }, stageName(stage)),
            h('td', { style: { width: '43%' } }, h('div', { className: 'b3-track' },
              h('div', { className: 'b3-bar', title: stage.label, 'data-role': stage.role,
                'data-failed': stage.status !== 'completed',
                style: { left: 100 * stage.from / span + '%', width: 100 * ((stage.to ?? stage.from) - stage.from) / span + '%' } }))),
            h('td', { className: 'b3-number' }, seconds(stage.from)),
            h('td', { className: 'b3-number' }, seconds(stage.to === null ? null : stage.to - stage.from)),
            h('td', { className: 'b3-number' }, stage.status === 'completed' ? '完成' : '未完成')))),
        h('h3', { className: 'b3-spaced' }, actualExecutions ? '搜索与页面读取的 tools/execute 记录' : '搜索与页面读取的 research/quota-used 记录'),
        h(Table, { label: '各研究员的搜索和阅读记录', columns: ['研究员', '独立会话 ID', '搜索', '阅读'] },
          workers.map(worker => {
            const mine = events.filter(event => event.sessionId === worker.id)
            return h('tr', { key: worker.id },
              h('th', { scope: 'row', title: worker.label }, stageName(worker)),
              h('td', null, h('code', null, worker.id)),
              h('td', { className: 'b3-number' }, mine.filter(event => event.tool === 'custom_search_tool').length),
              h('td', { className: 'b3-number' }, mine.filter(event => event.tool === 'web_fetch').length))
          })),
        h('details', { className: 'b3-spaced' }, h('summary', null, '展开逐次搜索与阅读事件'),
          h(Table, { label: '逐次搜索与网页读取事件', columns: ['相对时间', '工具', '研究员'] },
            events.map((event, index) => h('tr', { key: index },
              h('td', null, seconds(event.ms)), h('td', null, h('code', null, event.tool)),
              h('td', { className: 'b3-number' }, stageName(workers.find(worker => worker.id === event.sessionId))))))))
    }

    function Plan({ events }) {
      const waiting = events.find(event => event.event === 'research/plan-awaiting')
      const approval = events.find(event => event.event === 'research/plan-approved')
      const workers = events.filter(event => event.event === 'research/start')
      const names = { 'research/plan-awaiting': '等待用户确认', 'research/plan-approved': '用户提交修改', 'research/start': '启动研究员' }
      const order = events.indexOf(waiting) < events.indexOf(approval) && workers.length === 3
        && workers.every(event => event.time >= approval.time)
      return h('section', null,
        h('p', { className: 'b3-caption' }, 'DSH Web 受控验证 · 大纲获用户确认后启动研究员。'),
        h('div', { className: 'b3-pair' }, ...[['Planner 大纲', waiting], ['用户确认的大纲', approval]].map(([title, event]) =>
          h('div', { className: 'b3-box', key: title }, h('h3', null, title),
            h('ol', null, ...event.topics.map(topic => h('li', { key: topic }, topic)))))),
        h('p', { className: 'b3-state' }, order ? '✓ 已确认顺序：提交大纲后才启动三路研究员' : '需要核对启动顺序'),
        h(Table, { label: '人工审纲事件顺序', columns: ['相对时间', '事件', '研究标题'] },
          events.map((event, index) => h('tr', { key: index },
            h('td', null, '+' + number(event.time - waiting.time) + ' ms'),
            h('td', null, names[event.event], ' ', h('code', null, event.event)),
            h('td', { className: 'b3-number' }, event.label || (event.edited ? '已编辑' : '—'))))))
    }

    function ReviewSteps({ events }) {
      const start = events[0].time
      return h(Table, { label: '自动复核与重写事件', columns: ['相对时间', '阶段', '结果'] },
        events.map((event, index) => {
          const review = event.event === 'research/review'
          return h('tr', { key: index },
            h('td', null, '+' + number(event.time - start) + ' ms'),
            h('td', null, review ? (event.attempt === 1 ? 'Reviewer 初审' : 'Reviewer 复审') : 'Writer 重写',
              event.issues ? h('details', null, h('summary', null, '查看复核意见'), h('pre', null, event.issues)) : null),
            h('td', { className: 'b3-number' }, review ? (event.accepted ? '✓ 通过' : '× 退回') : '开始重写'))
        }))
    }

    function Review({ review }) {
      const [source, setSource] = useState('controlled')
      const answer = review.answer.match(/([^\n]+)\s+\[([^\]]+)\]\((https?:\/\/[^)]+)\)/u)
      return h('section', null,
        h('div', { className: 'b3-actions' }, ...[['controlled', '受控验证'], ['live', '真实模型记录']].map(([id, label]) =>
          h('button', { key: id, type: 'button', 'aria-pressed': id === source, onClick: () => setSource(id) }, label))),
        source === 'controlled' ? h('div', null,
          h('p', { className: 'b3-caption' }, '与人工审纲同一轮的 Web 受控验证。'),
          h('div', { className: 'b3-pair' },
            h('div', { className: 'b3-box' }, h('h3', null, '首稿问题'), h('p', null, 'AWS 增长 99%，缺少引用。')),
            h('div', { className: 'b3-box' }, h('h3', null, '重写结果'),
              answer ? h('p', null, answer[1], ' · ', h('a', { href: answer[3], target: '_blank', rel: 'noreferrer' }, answer[2])) : h('p', null, review.answer))),
          h(ReviewSteps, { events: review.controlled })) :
          h('div', null, h('p', { className: 'b3-caption' }, '真实模型 · 按独立工具调用查看初审与复审。'),
            ...review.live.map((events, index) => h('section', { key: index },
              h('h3', null, '工具调用 ' + (index + 1)), h(ReviewSteps, { events })))))
    }

    function Dashboard({ onClose }) {
      const dialog = useRef()
      const [data, setData] = useState()
      const [error, setError] = useState('')
      const [view, setView] = useState('compare')
      const [taskId, setTask] = useState('cloud-finance')
      useEffect(() => {
        dialog.current.showModal()
        async function load() {
          try {
            const response = await fetch('./internship/b3/evidence')
            if (!response.ok) throw new Error('评测记录读取失败。')
            setData(await response.json())
          } catch (failure) {
            setError(failure.message)
          }
        }
        load()
      }, [])
      const task = data?.tasks.find(item => item.id === taskId)
      function navigate(next) {
        setView(next)
        dialog.current.scrollTop = 0
      }
      function select(id) {
        setTask(id)
        navigate('reports')
      }
      return h('dialog', { ref: dialog, className: 'b3-panel', onClose, 'aria-label': 'B3 研究实验' },
        h('style', null, styles),
        h('header', null, h('h2', null, 'B3 研究实验'),
          h('button', { type: 'button', onClick: () => dialog.current.close() }, '关闭 B3')),
        h('nav', { className: 'b3-actions', 'aria-label': 'B3 页面' }, ...tabs.map(([id, title]) =>
          h('button', { key: id, type: 'button', 'aria-pressed': id === view || (view === 'reports' && id === 'compare'),
            onClick: () => navigate(id) }, title))),
        !data ? h('p', { role: 'status', className: 'b3-caption' }, error || '正在读取评测记录…')
          : view === 'compare' ? h(Compare, { tasks: data.tasks, onSelect: select })
          : view === 'reports' ? h(Reports, { key: taskId, task, onBack: () => navigate('compare'), onTimeline: () => navigate('timeline') })
          : view === 'timeline' ? h(Timeline, { tasks: data.tasks, task, onSelect: setTask })
          : view === 'plan' ? h(Plan, { events: data.plan })
          : h(Review, { review: data.review }))
    }

    async function modeStatus(sessionId, enabled) {
      const query = new URLSearchParams({ session: sessionId })
      if (enabled !== undefined) query.set('enabled', enabled ? '1' : '0')
      const response = await fetch('./internship/b3/mode?' + query, { method: enabled === undefined ? 'GET' : 'POST' })
      if (!response.ok) throw new Error('并行研究开关暂时不可用')
      return response.json()
    }

    function Entry({ sessionId, useSession }) {
      const running = useSession(session => session.running) ?? false
      const [active, setActive] = useState()
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [open, setOpen] = useState(false)

      useEffect(() => {
        let current = true
        modeStatus(sessionId).then(
          value => { if (current) { setActive(Boolean(value.enabled)); setError('') } },
          failure => { if (current) setError(failure.message) },
        )
        return () => { current = false }
      }, [sessionId, running])

      async function toggle() {
        setBusy(true)
        setError('')
        try {
          const result = await modeStatus(sessionId, !active)
          setActive(Boolean(result.enabled))
        } catch (failure) {
          setError(failure.message)
        } finally {
          setBusy(false)
        }
      }

      return h('div', {
        'data-b3-controls': '', role: 'group', 'aria-label': 'B3 并行研究',
        style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '5px', fontSize: '12px' },
      },
        h('button', {
          type: 'button',
          onClick: toggle,
          disabled: busy || running || active === undefined,
          'aria-pressed': Boolean(active),
          title: '开启后自动走 B3 全流程：拆纲 → 人工审纲 → 三路并行研究 → 撰稿 → 自动复核',
          style: {
            font: 'inherit', fontSize: '12px', padding: '2px 7px', cursor: 'pointer',
            borderRadius: 'var(--dsw-radius-xs)',
            border: '1px solid ' + (active ? 'var(--dsw-alias-state-business-primary)' : 'var(--dsw-alias-border-l2)'),
            background: active ? 'var(--dsw-alias-state-business-tertiary)' : 'none',
            color: active ? 'var(--dsw-alias-state-business-primary)' : 'inherit',
            fontWeight: active ? 650 : 400,
          },
        }, active ? '并行研究 · 开' : '并行研究'),
        h('button', {
          type: 'button', onClick: () => setOpen(true), 'aria-haspopup': 'dialog',
          style: {
            font: 'inherit', fontSize: '12px', padding: '2px 7px', cursor: 'pointer',
            border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 'var(--dsw-radius-xs)',
          },
        }, 'B3 研究实验'),
        error ? h('span', { role: 'status', style: { color: 'var(--dsw-alias-label-secondary)' } }, error) : null,
        open ? h(Dashboard, { onClose: () => setOpen(false) }) : null)
    }

    const dock = 'conversation.input.left'
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject(dock, () => ctx.slots.register({ name: dock, id: 'internship-b3', order: 7 },
          props => h(Entry, { ...props, key: props.sessionId })))
      },
    }
  },
})
