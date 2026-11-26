import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compactRepeatedLines, compressToolText, expandRepeatedLines } from '../plugins/compression.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = file => JSON.parse(readFileSync(file, 'utf8'))
const local = join(root, '.local')
const artifacts = join(root, 'artifacts')
const runs = readdirSync(local).filter(name => name.startsWith('benchmark-'))
  .sort().reverse().map(name => join(local, name, 'results.json')).filter(existsSync)
  .map(file => ({ ...read(file), directory: dirname(file) }))
const latest = (suite, count) => runs.find(value => value.suite === suite && value.rows.length === count)
const compression = latest('compression', 24)
const dedup = latest('compression-dedup', 24)
const demoOnly = process.argv.includes('--demo-input')
const research = latest('research', 6) ?? (demoOnly
  ? [5, 4, 3, 2].map(count => latest('research', count)).find(result =>
    result?.rows.filter(row => row.id === 'cloud-finance').length === 2)
  : undefined)
const archivedResults = join(artifacts, 'experiment-results.json')
assert.ok(compression, 'A complete truncation run is required for export.')
const corpus = read(join(local, 'benchmark-inputs.json'))
const tasks = new Map(corpus.compression.map(item => [item.id, item]))
const a = read(join(artifacts, 'a-live.json'))
const mean = values => {
  const observed = values.filter(value => Number.isFinite(value))
  return observed.length === 0 ? null : observed.reduce((sum, value) => sum + value, 0) / observed.length
}
const conditions = (rows, condition) => {
  const cases = rows.filter(row => row.condition === condition)
  const turns = cases.map(row => row.answer).filter(value => value?.success)
  const finite = turns.every(item => Number.isFinite(item.cacheRead) && Number.isFinite(item.promptTokens))
  const prompt = turns.reduce((total, item) => total + (item.promptTokens ?? 0), 0)
  const cache = turns.reduce((total, item) => total + (item.cacheRead ?? 0), 0)
  return {
    cases: cases.length, passed: cases.filter(row => row.passed).length, measured: turns.length,
    averagePromptTokens: mean(turns.map(item => item.promptTokens)),
    averageCacheReadTokens: mean(turns.map(item => item.cacheRead)),
    averageUncachedInputTokens: mean(turns.map(item => item.uncachedInput)),
    cacheHitRate: finite && prompt > 0 ? cache / prompt : null,
    averageSeedPromptTokens: mean(cases.map(row => row.first.promptTokens)),
    averageSeedCacheReadTokens: mean(cases.map(row => row.first.cacheRead)),
  }
}
const cells = {
  off: conditions(compression.rows, 'off'), on: conditions(compression.rows, 'on'),
}
function toolResult(run, label, tool) {
  const events = readFileSync(join(run.directory, label + '.stdout.jsonl'), 'utf8')
    .split(/\r?\n/u).filter(line => line.startsWith('{')).map(JSON.parse)
  const call = events.find(event => event.type === 'tool_call' && event.tool === tool)
  const result = events.find(event => event.type === 'tool_result' && event.callId === call?.callId)
  assert.equal(result?.status, 'completed', label)
  return result.result
}

const losses = ['stress-number', 'stress-footnote'].map(id => {
  const off = compression.rows.find(row => row.id === id && row.condition === 'off')
  const on = compression.rows.find(row => row.id === id && row.condition === 'on')
  const task = tasks.get(id)
  const expected = task.answers[0]
  const original = 'Source: ' + task.source + '\n\n' + task.context
  const projected = toolResult(compression, id + '-on-seed', 'replay_document')
  const originalLine = original.split('\n').find(line => line.includes(expected))
  const position = original.indexOf(originalLine)
  const marker = '\n[… middle of tool output omitted …]\n'
  const prefix = projected.indexOf(marker)
  const suffixStart = original.length - (projected.length - prefix - marker.length)
  assert.equal(on.first.compression[0]?.beforeCharacters, Array.from(original).length)
  assert.equal(projected, compressToolText(original, 1800))
  assert.ok(prefix >= 0 && position >= prefix && position + originalLine.length <= suffixStart)
  assert.ok(!projected.includes(expected))
  const deduplicated = dedup ? toolResult(dedup, id + '-on-seed', 'replay_document') : null
  return { id, question: tasks.get(id).question, expected: tasks.get(id).answers[0],
    off: off.answer?.text ?? '', on: on.answer?.text ?? '', reproduced: off.passed && !on.passed,
    originalCharacters: Array.from(original).length, projectedCharacters: Array.from(projected).length,
    originalLine, lineNumber: original.slice(0, position).split('\n').length,
    factStart: Array.from(original.slice(0, position)).length + 1,
    factEnd: Array.from(original.slice(0, position + originalLine.length)).length,
    omittedStart: Array.from(original.slice(0, prefix)).length + 1,
    omittedEnd: Array.from(original.slice(0, suffixStart)).length,
    projectedExcerpt: projected.slice(prefix - 20, prefix + marker.length + 20),
    dedupRetained: deduplicated === null ? null : deduplicated.includes(originalLine),
  }
})
const compressionRows = rows => rows.map(row => ({
  id: row.id, category: row.category, condition: row.condition, passed: row.passed, score: row.score,
  promptTokens: row.answer?.promptTokens ?? null, cacheRead: row.answer?.cacheRead ?? null,
  uncachedInput: row.answer?.uncachedInput ?? null,
  compression: row.first.compression, answer: row.answer?.text ?? '',
}))
const reviewFile = join(artifacts, 'b2-fact-audit.json')
const review = existsSync(reviewFile) ? read(reviewFile) : []
const revision = dedup ? {
  off: conditions(dedup.rows, 'off'), on: conditions(dedup.rows, 'on'),
  rows: compressionRows(dedup.rows).map(row => {
    const hash = createHash('sha256').update(row.answer).digest('hex')
    const rating = review.find(item => item.id === row.id && item.condition === row.condition && item.answerSha256 === hash)
    return { ...row, factCorrect: rating?.correct ?? null }
  }),
  documents: corpus.compression.map(({ id, context, source }) => {
    const original = 'Source: ' + source + '\n\n' + context
    const compact = compactRepeatedLines(original)
    const changed = original !== compact
    const restored = changed ? expandRepeatedLines(compact) : compact
    const event = dedup.rows.find(row => row.id === id && row.condition === 'on').first.compression[0]
    return { id, originalCharacters: Array.from(original).length, projectedCharacters: Array.from(compact).length,
      exactRoundTrip: restored === original,
      expectedProjection: changed ? event?.strategy === 'deduplicate'
        && event.beforeCharacters === Array.from(original).length && event.afterCharacters === Array.from(compact).length : !event }
  }),
} : null
const exportResearch = row => ({
  id: row.id, condition: row.condition, completed: row.result.success,
  usedWorkflow: row.result.completedResearch, elapsedMs: row.result.elapsedMs,
  tokenTotal: row.result.totalTokens, citations: row.citations, answer: row.result.text,
  timeline: row.result.research,
  searches: row.result.calls.filter(event => ['custom_search_tool', 'web_search'].includes(event.tool)).length,
  reads: row.result.calls.filter(event => event.tool === 'web_fetch').length,
})
const researchRows = research ? research.rows.map(exportResearch) : read(archivedResults).b3.rows
const b3 = researchRows.find(row => row.id === 'cloud-finance' && row.condition === 'parallel')
const workerTimeline = row => row.timeline.filter(event => event.stage === 'researcher' && event.event === 'research/start').map(event => ({
  label: event.label, start: event.time,
  end: row.timeline.find(end => end.childId === event.childId && end.event === 'research/end')?.time ?? event.time,
}))
const timeline = workerTimeline(b3)
const budgetPairs = corpus.research.flatMap(({ id }) => {
  const run = runs.find(entry => entry.suite === 'research-budget' && entry.rows.filter(row => row.id === id).length === 2)
  return run ? run.rows.filter(row => row.id === id).map(row => ({ ...exportResearch(row),
    directory: run.directory, scopeEvents: row.result.research.filter(event => event.event === 'research/scope'),
    quotaDenials: row.result.research.filter(event => event.event === 'research/quota-denied').length,
  })) : []
})
const budgetCloud = budgetPairs.find(row => row.id === 'cloud-finance' && row.condition === 'parallel')
const budgetAuditPath = join(artifacts, 'b3-budget-citation-audit.json')
const budget = budgetCloud ? {
  limit: { searches: 6, reads: 6 },
  rows: budgetPairs.map(({ directory, ...row }) => row),
  timeline: workerTimeline(budgetCloud),
  audits: existsSync(budgetAuditPath) ? read(budgetAuditPath) : [],
} : null
const nativeRun = latest('research-native', corpus.research.length)
const nativeAuditPath = join(artifacts, 'b3-native-citation-audit.json')
const native = nativeRun ? {
  rows: nativeRun.rows.map(exportResearch),
  audits: (existsSync(nativeAuditPath) ? read(nativeAuditPath) : []).filter(item =>
    nativeRun.rows.some(row => row.id === item.id
      && createHash('sha256').update(row.result.text).digest('hex') === item.answerSha256)),
} : (existsSync(archivedResults) ? read(archivedResults).b3.native : null)
const authPath = join(artifacts, 'citation-audit.json')
const audits = existsSync(authPath) ? read(authPath) : []
const result = { a, b2: { ...cells, losses, rows: compressionRows(compression.rows), revision },
  b3: { rows: researchRows, timeline, audits, budget, native }, provenance: compression.provenance }
if (demoOnly) {
  writeFileSync(join(local, 'demo-results.json'), JSON.stringify(result, null, 2) + '\n')
  console.log('Exported data for the filmed cloud-finance comparison.')
  process.exit(0)
}
writeFileSync(join(artifacts, 'experiment-results.json'), JSON.stringify(result, null, 2) + '\n')
const tableNumber = value => Number.isFinite(value) ? Math.round(value).toLocaleString('en-US') : '—'
const rate = (value, places = 1) => Number.isFinite(value) ? (value * 100).toFixed(places) + '%' : '—'
const tracePrefix = 'DSH_TRACE '
function traceEvents(directory, label) {
  return readFileSync(join(directory, label + '.stderr.log'), 'utf8').split(/\r?\n/u)
    .filter(line => line.startsWith(tracePrefix)).map(line => JSON.parse(line.slice(tracePrefix.length)))
}
function writeTrace(name, events) {
  writeFileSync(join(artifacts, name + '.trace.jsonl'), events.map(event => JSON.stringify(event)).join('\n') + '\n')
}
if (research) writeTrace('b3-cloud', traceEvents(research.directory, 'cloud-finance-parallel')
  .filter(event => event.event.startsWith('research/') || ['tools/execute', 'turn/start', 'turn/end'].includes(event.event)))
if (nativeRun) writeTrace('b3-native', nativeRun.rows.flatMap(({ id }) =>
  traceEvents(nativeRun.directory, id + '-native')
    .filter(event => ['turn/start', 'tools/execute', 'tool/result', 'model/usage', 'turn/end'].includes(event.event))
    .map(event => ({ case: id, ...event }))))
const row = (label, stats) => '| ' + [label, tableNumber(stats.averagePromptTokens), tableNumber(stats.averageCacheReadTokens),
  tableNumber(stats.averageUncachedInputTokens), rate(stats.cacheHitRate, 2), stats.passed + '/' + stats.cases].join(' | ') + ' |'
const reduction = 1 - cells.on.averagePromptTokens / cells.off.averagePromptTokens
const followup = []
if (revision) {
  const { off, on, rows, documents } = revision
  const factCounts = condition => {
    const scored = rows.filter(item => item.condition === condition && item.factCorrect !== null)
    return scored.length ? scored.filter(item => item.factCorrect).length + '/' + scored.length : '待复核'
  }
  const revisedRow = (label, stats, condition) => row(label, stats) + ' ' + factCounts(condition) + ' |'
  const changed = documents.filter(item => item.projectedCharacters < item.originalCharacters).length
  followup.push(
    '## B2 复验 · 可还原的连续行去重',
    '',
    '当前开关压缩逐字相同的连续行。保留一行原文和准确的额外重复次数，独有内容继续照原顺序进入会话。'
      + '同样的 12 题重跑开关对照，保留首轮提示、独立进程恢复和严格评分，同时根据标准答案逐题复核事实。',
    '',
    '| 模式 | 恢复轮平均输入 token | 平均缓存命中 token | 平均未命中 token | 加权命中率 | 严格规则通过 | 事实正确（人工复核） |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    revisedRow('关闭压缩', off, 'off'), revisedRow('开启去重', on, 'on'),
    '',
    '恢复轮平均输入减少 ' + rate(1 - on.averagePromptTokens / off.averagePromptTokens) + '。'
      + changed + '/' + documents.length + ' 份文档实际缩短，其余保留原文。'
      + documents.filter(item => item.exactRoundTrip).length + '/' + documents.length
      + ' 份从投影逐字符重建后与原文一致，'
      + documents.filter(item => item.expectedProjection).length + '/' + documents.length + ' 的实际投影事件与预期一致。',
    '',
    '本次缩短集中在 6 份财报受控文档与 2 份压力文档，四份 LongBench 文档保持原样。节省量随原文中的连续重复内容变化。',
    '',
    ...losses.map(loss => {
      const offCase = rows.find(item => item.id === loss.id && item.condition === 'off')
      const onCase = rows.find(item => item.id === loss.id && item.condition === 'on')
      return '- ' + loss.question + ' 关闭时答「' + offCase.answer + '」，去重后答「' + onCase.answer + '」。'
    }),
    '',
    '逐题保留原始回答及字符数。事实复核依据同题标准答案，允许解释与等值单位，出现相互矛盾的结论判为错。 [逐题数据](experiment-results.json)'
      + (review.length ? ' · [逐题事实复核](b2-fact-audit.json)' : ''),
    ...(existsSync(join(artifacts, 'b2-token-savings.png')) ? ['', '![B2 各题输入 token 节省量](b2-token-savings.png)'] : []),
    '',
  )
}
const budgetReport = budget ? [
  '## B3 复验 · 相同的执行层上限',
  '',
  '单 Agent 的会话总上限是搜索 6 次、阅读 6 次。并行版的总额度相同，由三个研究子会话各分配 2 次搜索、2 次阅读。'
    + '超额请求在工具执行前被拒绝。单 Agent 和研究员可用网页搜索及读取，规划和写作阶段无网页工具。Writer 从结构化摘要和链接生成报告。',
  '',
  '两组使用同一个 DeepSeek Flash 模型。并行版的 Planner 和 Writer 在模型支持时关闭额外推理。各题每种模式各运行一次。'
    + '表格中的次数是实际执行量，执行上限相同，实际次数可不同。各阶段耗时和额度事件以终端记录为准。',
  '',
  '| 问题 | 模式 | 耗时（秒） | 总 token | 去重链接 | 实际搜索 / 阅读 |',
  '| --- | --- | ---: | ---: | ---: | ---: |',
  ...budget.rows.map(item => '| ' + [item.id, item.condition, item.elapsedMs === null ? '—' : (item.elapsedMs / 1000).toFixed(1),
    tableNumber(item.tokenTotal), item.citations.length, item.searches + ' / ' + item.reads].join(' | ') + ' |'),
  '',
  ...budget.rows.filter(item => item.condition === 'single').flatMap(single => {
    const parallel = budget.rows.find(item => item.id === single.id && item.condition === 'parallel')
    const condition = (mode, row) => {
      const previous = researchRows.find(item => item.id === row.id && item.condition === mode)
      if (previous.elapsedMs === null || row.elapsedMs === null) return '—'
      return (previous.elapsedMs / 1000).toFixed(1) + ' → ' + (row.elapsedMs / 1000).toFixed(1) + ' 秒'
    }
    return ['- ' + single.id + ' 从首轮到复验，单 Agent 耗时 ' + condition('single', single)
      + '，并行版 ' + condition('parallel', parallel) + '。']
  }),
  '',
  '跨轮变化包含实际读取量、工具范围、提示和各角色推理设置的共同变化。复验给出当前完整流程的成本和证据覆盖。',
  '',
  ...budget.rows.filter(item => item.condition === 'parallel').flatMap(item => {
    const failed = item.timeline.filter(event => event.event === 'research/end'
      && event.stage === 'researcher' && event.status !== 'completed')
    return failed.length ? ['- ' + item.id + ' 有 ' + failed.length + ' 路未能返回结构化证据，Writer 使用其他子会话的成功结果，并标记缺失。'] : []
  }),
  '',
  '| 样本 | 模式 | 原文支持的核心检验项 | 核心抽查项 |',
  '| --- | --- | ---: | ---: |',
  ...budget.audits.map(item => {
    const core = item.checks.filter(check => check.core !== false)
    return '| ' + [item.id, item.condition, core.filter(check => check.supported).length, core.length].join(' | ') + ' |'
  }),
  '',
  ...budget.audits.flatMap(item => item.checks.filter(check => !check.supported).map(check =>
    '- ' + item.id + '／' + item.condition + '，原回答声称「' + check.claim + '」。'
    + (check.note ?? '当前核验材料未能支持该表述。') + ' [核对原文](' + (check.verificationUrl ?? check.url) + ')')),
  '',
  '云财报复验材料包括 [原始 Markdown 回答](b3-cloud-budget.md)、[并行与额度事件](b3-cloud-budget.trace.jsonl) 和 [逐项核验](b3-budget-citation-audit.json)。',
  '',
] : []
const report = [
  '# DSH 插件实验报告',
  '',
  '## 环境与实验设计',
  '',
  '- Windows 原生，DSH 提交 d98f5d68519215da48f3002da2cb9c9d2068d81d，模型 deepseek-flash。',
  '- B2 为配对实验。两组从新会话读取同一冻结文档，保留同一模型与工具，随后用独立进程恢复会话并回答。各题交替先跑开或关。',
  '- B2 含 6 个取自公开财报事实的受控题、4 个改编 LongBench 问题及 2 个合成压力题。长文题以字符 F1 ≥ 0.8 判定通过，其余对照预先固定的短答案。',
  '- B2 的四个长文问题取 [LongBench 的 MultiFieldQA-zh](https://huggingface.co/datasets/zai-org/LongBench/tree/5e628be450b7e67fb7ae6e201bd6d8f7056f7672) 前四条。B3 提问包含一个自拟云财报案例和 [DeepResearch Bench](https://github.com/Ayanami0730/deep_research_bench/blob/f2735b5c3636759c22f9e936c0232de8bf545b67/data/prompt_data/query.jsonl) 的两道题（17、70）。',
  '- B3 每种模式每题执行一遍。首轮把预算写在提示词中，后续复验在执行层约束两组的工具上限。原生组使用自带搜索工具。耗时为根会话 turn/start 至 turn/end，总 token 包含执行侧所有会话的供应商用量。',
  '',
  '## A 真实问答与日志',
  '',
  '固定版本的源码已在 Windows 进行安装、构建和 Web 验收。使用 Web 启动时同一份 internship.yml 导出插件配置。README 给出了实际配置简化树。自定义搜索通过 ctx.tools 注册，终端追踪订阅原生会话事件和执行钩子。',
  '',
  a.question,
  '',
  '> ' + a.answer.split('\n').find(line => line.trim() && !line.startsWith('#')),
  '',
  '财季及日期以 [微软投资者关系网站的原始公告](https://www.microsoft.com/en-us/Investor/earnings/FY-2027-Q1/press-release-webcast) 为准。',
  '',
  '完整回答、三条搜索结果与会话事件见 [a-live.json](a-live.json) 和 [a-live.trace.jsonl](a-live.trace.jsonl)。',
  '',
  '同一会话的关键顺序为 turn/start → agent/pre-step → step/start → tool/call → tools/execute → tool/result → turn/end。搜索的调用、执行和返回共享一个 callId。',
  ...(existsSync(join(artifacts, 'a-web-evidence.png')) ? ['', '[Web 问答画面和同次请求的事件回放](a-web-evidence.png)。'] : []),
  '',
  '## B2 首轮基线 · 首尾截断',
  '',
  '| 压缩 | 恢复轮平均输入 token | 平均缓存命中 token | 平均未命中 token | 加权命中率 | 严格规则通过 |',
  '| --- | ---: | ---: | ---: | ---: | ---: |',
  row('关闭', cells.off), row('开启', cells.on), '',
  '恢复轮输入平均减少 ' + rate(reduction) + '，但每轮平均未命中的输入增加了 '
    + tableNumber(cells.on.averageUncachedInputTokens - cells.off.averageUncachedInputTokens)
    + ' token。命中率按实际命中 token 除以总输入 token 汇总，恢复轮使用供应商实际缓存。命中输入更少、未命中输入更多，单看总输入降幅不足以判断缓存收益。',
  '',
  '压缩限制为 1,800 个 Unicode 字符，保留首尾。严格评分通过数从 ' + cells.off.passed + '/' + cells.off.cases
    + ' 降到 ' + cells.on.passed + '/' + cells.on.cases + '。其中长文题的整段字符 F1 会惩罚补充说明，有些事实答对的长答案算作失败。',
  '',
  ...losses.flatMap(item => [
    '### ' + item.id, '', item.question + ' 标准答案是「' + item.expected + '」。',
    '', '- 工具原文第 ' + item.lineNumber + ' 行，字符 ' + item.factStart + '–' + item.factEnd + ' 为「' + item.originalLine + '」。',
    '- 原文 ' + item.originalCharacters + ' 字符，保留首尾后输出 ' + item.projectedCharacters
      + ' 字符。原文字符 ' + item.omittedStart + '–' + item.omittedEnd + ' 被省略标记替换。',
    '', '```text', item.projectedExcerpt, '```', '',
    '- 关闭时回答「' + item.off + '」。', '- 开启首尾截断时回答「' + item.on + '」。',
    '- 模型在恢复轮读取的是已经落盘的工具结果。该事实行位于删除区间，恢复会话后只剩省略标记和首尾材料。'
      + (item.dedupRetained ? '去重后的原始工具输出仍包含完整事实行。' : ''),
    '',
  ]),
  ...followup,
  '## B3 首轮同题对照 · 提示词预算',
  '',
  '| 问题 | 模式 | 耗时（秒） | 总 token | 去重链接数 | 搜索 / 阅读 |',
  '| --- | --- | ---: | ---: | ---: | ---: |',
  ...researchRows.map(item => '| ' + [item.id, item.condition,
    item.elapsedMs === null ? '—' : (item.elapsedMs / 1000).toFixed(1),
    tableNumber(item.tokenTotal), item.citations.length, item.searches + ' / ' + item.reads].join(' | ') + ' |'),
  '',
  '三道题的并行版均耗时更长、消耗更多 token，去重链接在两道题上增加、在低代码题上减少。每种模式每题只运行一遍，结果反映这批运行的实际开销。',
  '',
  '去重链接数按答案中的 URL 字符串统计。每个样本以一条具体论点和对应来源为单位，抽查正文中的核心事实。抽查结果仅代表已选样本，逐条记录中注明了通过同一研究的其他官方发布版本核验的情况。',
  ...(audits.length ? ['', '| 问题 | 模式 | 支持 | 核验样本 |', '| --- | --- | ---: | ---: |',
    ...audits.map(item => '| ' + [item.id, item.condition, item.checks.filter(check => check.supported).length, item.checks.length].join(' | ') + ' |'),
    '', '逐条核验依据见 [citation-audit.json](citation-audit.json)。'] : ['', '引用支持率等待逐条核验。']),
  '',
  '云财报题中，并行版增加了引用链接，但实际阅读从 ' + researchRows.find(item => item.id === 'cloud-finance' && item.condition === 'single').reads
    + ' 次增至 ' + b3.reads + ' 次。两组共享的是能力和预算提示，不能从这次对照中把链接变化单独归因于并行调度。三个研究会话的运行时间有重叠，最终耗时还包括拆题、等待最慢子会话和撰写阶段。',
  '',
  '查看 [云财报 Markdown 报告](b3-cloud-research.md)、[逐题指标与原始回答](experiment-results.json) 和 [云财报并行事件](b3-cloud.trace.jsonl)。并行事件保留实际 Planner 输出、三路会话编号、各路工具调用与 Writer 起止时间。',
  '',
  ...budgetReport,
  ...(existsSync(join(artifacts, 'b3-research-timeline.png')) ? ['![B3 三个研究员的实际重叠时间](b3-research-timeline.png)', ''] : []),
  ...(native ? [
    '## B3 复验 · 原生单 Agent 与同题三组对照',
    '',
    '原生组使用 DSH 自带的 web_search 与 web_fetch，并沿用相同的 DeepSeek 搜索与读取服务。补丁只启用日志及固定服务配置，关闭额外的会话命名用量。原生组未加载 parallel_research 或自定义额度。搜索列统计工具调用次数，原生 web_search 一次可以携带多个查询。',
    '',
    '| 问题 | 模式 | 耗时（秒） | 总 token | 去重链接 | 搜索／阅读 | 核心引文核验 |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
    ...native.rows.flatMap(nativeRow => [nativeRow, ...(budget?.rows.filter(item => item.id === nativeRow.id) ?? [])]
      .sort((a, b) => ['native', 'single', 'parallel'].indexOf(a.condition) - ['native', 'single', 'parallel'].indexOf(b.condition))
      .map(item => {
        const audit = (item.condition === 'native' ? native.audits : budget.audits)
          .find(entry => entry.id === item.id && entry.condition === item.condition)
        const checked = audit?.checks.filter(check => check.core !== false)
        return '| ' + [item.id, { native: '原生单 Agent', single: '同额度单 Agent', parallel: '同额度三路并行' }[item.condition],
          item.elapsedMs === null ? '—' : (item.elapsedMs / 1000).toFixed(1), tableNumber(item.tokenTotal),
          item.citations.length, item.searches + '／' + item.reads,
          checked?.length ? checked.filter(check => check.supported).length + '/' + checked.length : '待核验'].join(' | ') + ' |'
      })),
    '',
    '两组限额实验复用自定义搜索工具并固定总上限，可用于观察编排开销。原生组是日常默认工具的参照，实际阅读量和每次搜索返回形式会变化。核心引文列是按论点抽查的通过数与样本数，去重链接列是整份答复中的 URL 数，两者统计口径不同。',
    '',
    '原生组 [终端日志](b3-native.trace.jsonl) 和 [引文核验](b3-native-citation-audit.json)。三组原始回答见 [逐题数据](experiment-results.json)。',
    '',
  ] : []),
  ...(existsSync(join(artifacts, 'b3-reviewed-web.trace.jsonl')) ? [
    '## B3 可选项 · 人工审纲与报告复核',
    '',
    'Planner 完成后，根研究工具调用 DSH 的 userQuestions 服务暂停。浏览器显示方案，允许接受、取消或输入三条新标题并确认。Web 受控验证中，把第三节从 Amazon 改成 Amazon AWS，日志先记录确认，随后才启动三个研究员。',
    '',
    'Reviewer 根据研究员提交的证据核对论点及引用，程序同时检查 Markdown 链接是否在证据表。退回时 Writer 重写一次。受控验证把首稿设为 AWS 增长 99% 且无引用，初审退回，重写成 20% 并补链接，第二次通过。',
    '',
    '[人工审纲的 Web 画面](b3-plan-review.png) · [同轮事件](b3-reviewed-web.trace.jsonl) · [DSH runtime 路径](b3-runtime.md)。',
    ...(existsSync(join(artifacts, 'b3-reflection-live.trace.jsonl')) ? [
      '',
      '一次真实模型探针中，第一次工具调用初审和复审都退回。根会话随后再次发起研究，新一轮的草稿在重写后通过。通过表示 Reviewer 接受当轮证据与范围，仍保留无法核实的项目和 Reviewer 建议。此探针单独记录，前面的三组性能实验均关闭可选功能。 [真实模型复核轨迹](b3-reflection-live.trace.jsonl)',
    ] : []),
    '',
  ] : []),
  '',
].join('\n')
writeFileSync(join(artifacts, 'experiment-report.md'), report.trimEnd() + '\n')
const markdown = b3.answer.split('\n').map(line => line.trimEnd()).join('\n').trimEnd()
writeFileSync(join(artifacts, 'b3-cloud-research.md'), markdown + '\n')
if (budgetCloud) {
  writeTrace('b3-cloud-budget', traceEvents(budgetCloud.directory, 'cloud-finance-parallel')
    .filter(event => event.event.startsWith('research/') || ['tools/execute', 'turn/start', 'turn/end', 'model/usage'].includes(event.event)))
  writeFileSync(join(artifacts, 'b3-cloud-budget.md'), budgetCloud.answer.split('\n').map(line => line.trimEnd()).join('\n').trimEnd() + '\n')
}
console.log('Exported live experiment data and report.')
