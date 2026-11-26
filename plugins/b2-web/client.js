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

    async function benchmark(caseId, strategy) {
      const query = caseId ? '?' + new URLSearchParams({ case: caseId, strategy }) : ''
      const response = await fetch('./internship/b2/benchmark' + query, { method: caseId ? 'POST' : 'GET' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error)
      return result
    }

    function BenchmarkDialog({ onClose }) {
      const dialog = useRef()
      const [cases, setCases] = useState([])
      const [caseId, setCase] = useState('stress-number')
      const [strategy, setStrategy] = useState('deduplicate')
      const [recentRun, setRecentRun] = useState()
      const [error, setError] = useState('')
      const [running, setRunning] = useState(false)
      useEffect(() => {
        dialog.current.showModal()
        benchmark().then(setCases, failure => setError(failure.message))
      }, [])

      const selected = cases.find(item => item.id === caseId)
      const fresh = recentRun?.caseId === caseId && recentRun?.strategy === strategy
      const rows = fresh ? recentRun.rows : selected?.[strategy]
      const tableCell = { padding: '7px 8px', textAlign: 'left', borderBottom: '1px solid var(--dsw-alias-border-l2)' }
      const control = { padding: '5px 7px', font: 'inherit', color: 'inherit', background: 'var(--dsw-alias-bg-module-platform)', border: '1px solid var(--dsw-alias-border-l2)' }
      const format = value => Number.isFinite(value) ? counts.format(value) : '—'

      async function rerun() {
        setRunning(true)
        setError('')
        try {
          setRecentRun({ caseId, strategy, rows: await benchmark(caseId, strategy) })
        } catch (failure) {
          setError(failure.message)
        } finally {
          setRunning(false)
        }
      }

      return h('dialog', {
        ref: dialog, onClose, 'aria-label': 'B2 正式固定任务',
        style: {
          width: 'min(740px, calc(100vw - 32px))', maxHeight: '80vh', overflow: 'auto',
          color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-module-platform)',
          border: '1px solid var(--dsw-alias-border-l2)', borderRadius: '10px', padding: '18px', fontSize: '14px',
        },
      },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' } },
        h('h2', { style: { margin: '0', fontSize: '18px' } }, 'B2 正式固定任务'),
        h('button', { type: 'button', style: control, onClick: () => dialog.current.close() }, '关闭题库')),
      h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
        h('select', { 'aria-label': '固定任务', value: caseId, disabled: running, style: { ...control, maxWidth: '100%' },
          onChange: event => { setCase(event.target.value); setError('') } },
        ...cases.map(item => h('option', { key: item.id, value: item.id }, item.id + ' · ' + item.question))),
        h('select', { 'aria-label': '对比策略', value: strategy, disabled: running, style: control,
          onChange: event => { setStrategy(event.target.value); setError('') } },
        h('option', { value: 'deduplicate' }, '关闭 / 连续行去重'),
        h('option', { value: 'truncate' }, '关闭 / 首尾截断'))),
      selected ? h('p', { style: { margin: '12px 0 3px' } }, selected.question) : null,
      selected ? h('p', { style: { margin: '0 0 12px' } }, '参考答案：' + selected.answers.join(' / ')) : null,
      h('div', { role: 'status', style: { minHeight: '24px', marginTop: '8px' } },
        error || (running ? '正在用 DeepSeek 复跑两组，完成后显示本次结果。' :
          rows ? (fresh ? '本次复跑结果' : '已保存的正式实验结果') : '正在读取 12 道固定题…')),
      rows ? h('table', { style: { width: '100%', borderCollapse: 'collapse', marginBottom: '12px' } },
        h('thead', null, h('tr', null, ...['模式', '实际回答', '输入 token', '缓存命中 token', '严格通过']
          .map(label => h('th', { key: label, scope: 'col', style: tableCell }, label)))),
        h('tbody', null, ...['off', 'on'].map(condition => {
          const row = rows.find(item => item.condition === condition)
          if (!row) return null
          const values = [condition === 'off' ? '关闭' : names[strategy], row.answer || '—',
            format(row.promptTokens), format(row.cacheRead), row.passed ? '通过' : '未通过']
          return h('tr', { key: condition }, ...values.map((value, index) => h('td', { key: index, style: tableCell }, value)))
        }))) : null,
      h('button', { type: 'button', style: control, disabled: running || !selected, onClick: rerun },
        running ? '复跑中…' : '重跑这一题'))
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
