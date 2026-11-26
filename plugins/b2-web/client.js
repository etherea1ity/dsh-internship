window.__ModuleLoader__.load({
  id: '@internship/b2-web',
  factory(require) {
    const { createElement: h, useEffect, useState } = require('react')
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

    function Controls({ sessionId, useSession, useInput, inputActions }) {
      const running = useSession(session => session.running) ?? false
      const draftInUse = useInput(input => input.draft.trim() !== '' || input.attachmentIds.length > 0 || input.phase !== 'plain')
      const [data, setData] = useState()
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')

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
        button('运行样例', () => {
          inputActions.setDraft('fixture web evidence')
          inputActions.submit(undefined, 'click')
        }, undefined, draftInUse),
        h('span', { role: 'status' }, error || (result ? '最近一次 · ' + result : '')),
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
