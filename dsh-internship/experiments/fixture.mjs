import { randomUUID } from 'node:crypto'
import { LlmAdapter } from '../upstream/deepseek-harness/packages/llm/llm/src/index.ts'

export const name = 'internship-fixture'
export const inject = ['llm', 'web', 'tools']

const urls = [
  'https://www.microsoft.com/en-us/Investor/earnings/FY-2026-Q1/press-release-webcast',
  'https://www.sec.gov/Archives/edgar/data/1652044/000165204425000087/googexhibit991q32025.htm',
  'https://ir.aboutamazon.com/news-release/news-release-details/2025/Amazon-com-Announces-Third-Quarter-Results/default.aspx',
]

function* reply(block) {
  yield { type: 'block-start', index: 0, blockType: block.type }
  yield { type: 'block-end', index: 0, block }
  yield { type: 'finish', reason: { kind: block.type === 'tool-call' ? 'tool-calls' : 'stop' } }
}

const call = (name, args) => reply({
  type: 'tool-call', id: 'call_' + randomUUID().replaceAll('-', ''), name, arguments: JSON.stringify(args),
})
const say = text => reply({ type: 'text', text })
const fixtureQuery = 'Microsoft Alphabet Amazon September 2025 earnings disclosures'
const fixturePage = 'https://example.test/financial-disclosure'
const fixtureDisclosure = 'Header\n' + 'Unchanged publication information and recurring context.\n'.repeat(24)
  + 'MID_FACT_42\n' + 'Unchanged publication information and recurring context.\n'.repeat(24) + 'Footer'

class FixtureModel extends LlmAdapter {
  async resolveModel(provider, model) {
    return { provider, id: model, name: model, context: { contextWindow: 100000 } }
  }

  async *stream(options) {
    if (options.purpose === 'session-title') return yield* say('Internship fixture')
    const messages = options.messages
    const prompt = messages.filter(message => message.role === 'user').flatMap(message => message.content)
      .filter(block => block.type === 'text').map(block => block.text).join('\n') ?? ''
    const results = messages.filter(message => message.role === 'tool')
    const last = results.at(-1)
    const names = new Set((options.tools ?? []).map(tool => tool.name))
    if (prompt.includes('Internship planner')) {
      return yield* call('structured_output', { first: 'Microsoft', second: 'Alphabet', third: 'Amazon' })
    }
    if (prompt.includes('Internship researcher')) {
      if (!last) return yield* call('custom_search_tool', { query: fixtureQuery })
      const topic = prompt.match(/Your only section: (.*)/)?.[1]
      const index = ['Microsoft', 'Alphabet', 'Amazon'].findIndex(company => topic.startsWith(company))
      if (results.length <= 3) return yield* call('web_fetch', { url: urls[index] + '#read-' + results.length })
      return yield* call('structured_output', {
        summary: topic + ' source fixture.',
        sources: [{ claim: index === 2 ? 'AWS grew 20% year over year.' : 'Official publication identified in fixture.', url: urls[index] }],
      })
    }
    if (prompt.includes('Internship writer')) {
      if (prompt.includes('[fixture-review]') && !prompt.includes('Rewrite instructions:')) {
        return yield* say('# Fixture draft\n\nAWS grew 99%.')
      }
      if (prompt.includes('[fixture-review]')) {
        return yield* say('# Fixture report\n\nAWS grew 20% [Amazon release](' + urls[2] + ').')
      }
      return yield* say('# Fixture report\n\n' + urls.map((url, i) => '- [Source ' + (i + 1) + '](' + url + ')').join('\n'))
    }
    if (prompt.includes('Internship reviewer')) {
      return yield* call('structured_output', prompt.includes('AWS grew 99%.')
        ? { accepted: false, issues: 'The AWS growth claim must use the 20% in the evidence and cite the Amazon release.' }
        : { accepted: true, issues: '' })
    }
    if (prompt.includes('Read the saved evidence')) {
      const text = results.flatMap(result => result.content).map(block => block.text ?? '').join('\n')
      return yield* say(text.includes('MID_FACT_42') ? 'MID_FACT_42' : 'MID_FACT_MISSING')
    }
    const webInput = messages.findLastIndex(message => message.role === 'user'
      && message.content.some(block => block.type === 'text' && block.text.includes('fixture web evidence')))
    const lastTool = messages.findLastIndex(message => message.role === 'tool')
    if (webInput > lastTool) return yield* call('web_fetch', { url: fixturePage })
    if (last) {
      const text = last.content.filter(block => block.type === 'text').map(block => block.text).join('\n')
      return yield* say(last.isError ? 'Fixture tool returned an error: ' + text : 'Fixture answer:\n' + text)
    }
    if (prompt.includes('fixture evidence') && names.has('fixture_evidence')) return yield* call('fixture_evidence', {})
    if (prompt.includes('fixture research') && names.has('parallel_research')) {
      return yield* call('parallel_research', {
        question: fixtureQuery + (prompt.includes('[fixture-review]') ? ' [fixture-review]' : ''),
      })
    }
    yield* call('custom_search_tool', { query: fixtureQuery })
  }
}

export function apply(ctx, config = {}) {
  ctx.llm.registerAdapter(['internship-fixture'], new FixtureModel())
  if (config.scriptedPlanAnswer) {
    ctx.on('user-questions/request', request => Promise.resolve({
      answers: [{ id: request.questions[0].id, selected: [],
        custom: 'Microsoft\nAlphabet\nAmazon AWS' }],
    }), { global: true })
  }
  ctx.web.registerSearchProvider({
    id: 'internship-fixture',
    available: () => true,
    async search(_request, signal) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 350)
        signal?.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason) }, { once: true })
      })
      return { sources: urls.map((url, i) => ({
        title: ['Microsoft', 'Alphabet', 'Amazon'][i] + ' official earnings disclosure',
        url,
        summary: 'Pinned source used in the offline DSH integration fixture. No live search was performed.',
      })), truncated: false }
    },
  })
  ctx.web.registerFetchProvider({
    id: 'internship-fixture',
    available: () => true,
    async fetch({ url }) {
      const content = url === fixturePage ? fixtureDisclosure : 'Offline replay of the publication reference.'
      return { url, statusCode: 200, body: { kind: 'text', content }, truncated: false }
    },
  })
  ctx.tools.register({
    name: 'fixture_evidence',
    description: 'Return a synthetic document with one fact in the middle.',
    parameters: { type: 'object', properties: {} },
    output: { schema: { type: 'string' }, render: (_args, text) => [{ type: 'text', text }] },
    async execute() { return 'BEGIN\n' + 'north '.repeat(250) + '\nMID_FACT_42\n' + 'south '.repeat(250) + '\nEND' },
  })
}
