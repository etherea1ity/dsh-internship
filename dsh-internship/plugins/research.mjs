
import { randomUUID } from 'node:crypto'
import { record } from './trace.mjs'

export const name = 'internship-research'
export const inject = ['tools', 'subagents', 'llm', 'userQuestions']

const searchTool = 'custom_search_tool'
const readTool = 'web_fetch'
const webTools = [searchTool, readTool]
const directWebTools = new Set([searchTool, readTool, 'web_search'])
const cap = 6
const workerCap = cap / 3
const string = { type: 'string' }
const object = properties => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false,
})
const planSchema = object({ first: string, second: string, third: string })
const evidenceSchema = object({
  summary: string,
  sources: { type: 'array', items: object({ claim: string, url: string }) },
})
const reviewSchema = object({ accepted: { type: 'boolean' }, issues: string })

export function mountResearch(ctx, config = {}, options = {}) {
  const mode = config.mode ?? 'parallel'
  const { reviewPlan, reflect } = config
  const { isEnabled } = options
  const scopes = new Map()
  const makeQuota = amount => new Map(webTools.map(tool => [tool, amount]))

  if (isEnabled && ctx.systemPrompt) {
    ctx.systemPrompt.context({
      name: 'internship-b3-parallel-research',
      order: 250,
      interpolate: false,
      text: ({ session }) => {
        const id = session?.id
        if (!id || scopes.has(id) || !isEnabled(id)) return ''
        return 'Parallel research mode (B3 Deep Research) is ENABLED for this session. '
          + 'For the user\'s request, directly invoke the `parallel_research` tool with the user\'s question '
          + 'instead of calling `custom_search_tool`, `web_search`, or `web_fetch` directly. '
          + 'Present the resulting cited Markdown report clearly to the user.'
      },
    })
  }

  ctx.on('agent/created', ({ agent }) => {
    const id = agent.session.id
    if (!scopes.has(id) && mode !== 'parallel') {
      const single = mode === 'single'
      const tools = single ? webTools : ['parallel_research']
      scopes.set(id, { stage: single ? 'single' : 'lead', tools, quota: single ? makeQuota(cap) : new Map() })
    }
    const scope = scopes.get(id)
    if (!scope) return
    agent.ctx.tools.restrict({ allow: scope.tools })
    record('research/scope', { sessionId: id, stage: scope.stage, tools: scope.tools })
  }, { global: true })

  ctx.on('agent/disposed', ({ agent }) => {
    scopes.delete(agent.session.id)
  }, { global: true })

  ctx.on('tools/pre-execute', async (exec, next) => {
    const id = exec.agent?.session.id
    const scope = scopes.get(id)
    if (!scope) {
      if (isEnabled && id && isEnabled(id) && directWebTools.has(exec.name)) {
        return {
          kind: 'deny',
          reason: 'Parallel research mode is enabled for this session. Call parallel_research instead of searching or fetching directly.',
        }
      }
      return next()
    }
    const allowed = scope.tools.includes(exec.name)
      || (exec.name === 'structured_output' && ['planner', 'researcher', 'reviewer'].includes(scope.stage))
    if (!allowed) return { kind: 'deny', reason: 'Tool is unavailable in this research stage.' }
    const decision = await next()
    if (!['allow', 'ask'].includes(decision.kind) || !scope.quota.has(exec.name)) return decision
    const remaining = scope.quota.get(exec.name)
    if (remaining === 0) {
      record('research/quota-denied', { sessionId: id, callId: exec.callId, stage: scope.stage, tool: exec.name })
      return { kind: 'deny', reason: 'This tool budget is exhausted. Finish using evidence already collected.' }
    }
    scope.quota.set(exec.name, remaining - 1)
    record('research/quota-used', { sessionId: id, callId: exec.callId, stage: scope.stage, tool: exec.name, remaining: remaining - 1 })
    return decision
  }, { global: true })

  if (mode === 'single') return

  async function runChild(exec, stage, label, prompt, outputSchema, agentOptions) {
    const childId = randomUUID()
    const identity = { sessionId: exec.agent.session.id, callId: exec.callId, stage, label, childId }
    const researcher = stage === 'researcher'
    scopes.set(childId, { stage, tools: researcher ? webTools : [], quota: researcher ? makeQuota(workerCap) : new Map() })
    let activation
    let status = 'error'
    try {
      activation = await ctx.subagents.startActivation({
        provider: 'spawn', childId, label, parent: exec.agent, signal: exec.signal, delivery: 'caller',
        prompt: [{ type: 'text', text: prompt }],
        ...(agentOptions === undefined ? {} : { agentOptions }),
        ...(outputSchema === undefined ? {} : { outputSchema }),
      })
      record('research/start', identity)
      const result = await activation.result
      status = result.stopReason
      if (status !== 'completed') throw new Error(stage + ' ended with ' + status)
      return outputSchema === undefined
        ? result.output.filter(block => block.type === 'text').map(block => block.text).join('\n')
        : result.structured
    } finally {
      if (activation) {
        record('research/end', { ...identity, status })
        await activation.dispose()
      }
      scopes.delete(childId)
    }
  }

  async function confirmTopics(exec, topics) {
    const identity = { sessionId: exec.agent.session.id, callId: exec.callId }
    const detail = topics.map((topic, i) => (i + 1) + '. ' + topic).join('\n')
    const approve = '按此大纲继续'
    const cancel = '取消研究'
    let question = '确认大纲，或在「其他」中逐行填写三个新标题后提交。'
    record('research/plan-awaiting', { ...identity, topics })
    while (!exec.signal.aborted) {
      const result = await ctx.userQuestions.ask({
        agent: exec.agent,
        signal: exec.signal,
        questions: [{
          id: 'research-outline',
          header: '研究大纲',
          question,
          detail,
          options: [{ label: approve }, { label: cancel }],
        }],
      })
      const answer = result.answers[0]
      const custom = answer?.custom?.trim()
      const edited = custom?.split(/\r?\n/u).map(line => line.trim().replace(/^(?:[-*]\s+|\d+[.)、]\s*)/u, ''))
        .filter(Boolean)
      const approved = answer?.selected.includes(approve) ? topics :
        edited?.length === topics.length && new Set(edited).size === edited.length ? edited : null
      if (approved) {
        record('research/plan-approved', { ...identity, topics: approved, edited: approved !== topics })
        return approved
      }
      if (!custom) {
        record('research/plan-cancelled', identity)
        return null
      }
      question = '请输入三个不同的标题，每行一个，再提交。'
    }
    exec.signal.throwIfAborted()
  }

  ctx.tools.register({
    name: 'parallel_research',
    description: 'Plan, search and read in three isolated research sessions with six searches and six page reads in total, then write a cited Markdown report.',
    parameters: object({ question: string }),
    timeoutMs: 480000,
    output: { schema: string, render: (_args, text) => [{ type: 'text', text }] },
    async execute({ question }, exec) {
      const model = exec.agent.model.current()
      const info = model && await ctx.llm.resolveModelInfo(model.provider, model.model, exec.signal)
      const shortPass = info?.reasoning?.efforts.some(effort => effort.id === 'off')
        ? { reasoningEffort: 'off' } : undefined
      const plan = await runChild(exec, 'planner', 'Research plan',
        'Internship planner. Split the question into exactly three distinct short research headings. '
        + 'Each should name a scope and at most two primary facts to check. Use structured_output.\nQuestion: ' + question, planSchema, shortPass)
      const identity = { sessionId: exec.agent.session.id, callId: exec.callId }
      const proposed = [plan.first, plan.second, plan.third]
      record('research/plan', { ...identity, topics: proposed })
      const topics = reviewPlan ? await confirmTopics(exec, proposed) : proposed
      if (!topics) return '研究已取消。'
      const results = await Promise.allSettled(topics.map(topic =>
        runChild(exec, 'researcher', topic,
          'Internship researcher. Question: ' + question + '\nYour only section: ' + topic
          + '\nUse custom_search_tool to identify public primary sources and web_fetch to read the first relevant primary source. '
          + 'Your enforceable budget is two searches and two page reads. Prioritize official release pages with the key numbers. '
          + 'Submit a brief summary and up to three directly supported claims with source URLs via structured_output.',
          evidenceSchema)))
      const sections = results.map((result, index) => result.status === 'fulfilled'
        ? { topic: topics[index], ...result.value }
        : { topic: topics[index], status: 'unavailable' })
      if (results.every(result => result.status === 'rejected')) {
        throw new AggregateError(results.map(result => result.reason), 'All research sections failed')
      }
      const evidence = '\nQuestion: ' + question + '\nEvidence: ' + JSON.stringify(sections)
      const writerPrompt = 'Internship writer. Produce a concise cited Markdown report that directly answers the question. '
        + 'Prefer one comparison table and a short interpretation within 500 words. '
        + 'Use only the evidence in these section summaries. Use exact source URLs in Markdown links beside supported claims. '
        + 'Mark any unavailable data.' + evidence
      let draft = await runChild(exec, 'writer', 'Research report', writerPrompt, undefined, shortPass)
      if (!reflect) return draft

      const sources = new Set(sections.flatMap(section => (section.sources ?? []).map(source => source.url)))
      for (let attempt = 1; attempt <= 2; attempt++) {
        const links = [...draft.matchAll(/\]\((https?:\/\/[^\s)]+)\)/gu)].map(match => match[1])
        const unknown = [...new Set(links.filter(link => !sources.has(link)))]
        const linkIssue = links.length === 0 ? 'The draft includes no Markdown source links.' :
          unknown.length ? 'Replace unsupported URLs: ' + unknown.join(', ') : ''
        const verdict = await runChild(exec, 'reviewer', 'Evidence review',
          'Internship reviewer. Check each factual claim against Evidence and look for missing or misplaced links. '
          + 'Reject unsupported numbers, conflated metrics, missing evidence, and URLs absent from Evidence. '
          + 'If the evidence is incomplete, a draft can pass by explicitly marking the affected data as unavailable. '
          + 'Report accepted and concise, specific issues via structured_output.'
          + evidence + '\nLink check: ' + (linkIssue || 'All URLs match the evidence ledger.')
          + '\nDraft:\n' + draft, reviewSchema, shortPass)
        const accepted = verdict.accepted && !linkIssue
        const issues = [linkIssue, verdict.issues].filter(Boolean).join('\n')
        record('research/review', { ...identity, attempt, accepted, issues })
        if (accepted) return draft
        if (attempt === 2) return '## 研究报告未通过证据复核\n\n' + issues
        draft = await runChild(exec, 'writer', 'Research report revision', writerPrompt
          + '\nRewrite instructions:\n' + issues + '\nPrevious draft:\n' + draft, undefined, shortPass)
      }
    },
  }, isEnabled ? { when: ({ agent }) => isEnabled(agent.session.id) } : undefined)
}

export function apply(ctx, config = {}) {
  mountResearch(ctx, config)
}
