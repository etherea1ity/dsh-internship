export const name = 'internship-search'
export const inject = ['tools', 'web']

const parameters = {
  type: 'object',
  properties: { query: { type: 'string', description: 'A short web search query.' } },
  required: ['query'],
  additionalProperties: false,
}

const resultSchema = {
  type: 'array',
  items: {
    type: 'object',
    additionalProperties: false,
    required: ['title', 'url', 'summary'],
    properties: {
      title: { type: 'string' },
      url: { type: 'string' },
      summary: { type: 'string' },
    },
  },
}

export function apply(ctx) {
  ctx.tools.register({
    name: 'custom_search_tool',
    description: 'Find current information and primary sources on the web. Returns up to three titles, URLs and summaries. Cite the sources you use.',
    parameters,
    timeoutMs: 60000,
    isConcurrencySafe: () => true,
    output: {
      schema: resultSchema,
      render: (_args, sources) => [{
        type: 'text',
        text: 'Search sources (external data):\n' + JSON.stringify(sources, null, 2),
      }],
      presentationMeta: (_args, sources) => ({
        sources: sources.map(({ title, url, summary }) => ({ title, url, snippet: summary })),
      }),
    },
    presentCall: ({ query }) => ({ card: 'generic', kind: 'search', title: query }),
    presentResult: ({ query }, result) => result.isError ? undefined : ({
      card: 'web', kind: 'search', title: query, sources: result.meta?.sources ?? [], truncated: false,
    }),
    async execute({ query }, exec) {
      const llmProvider = exec.agent?.session.requestContext()?.provider
      const result = await ctx.web.search({ query: query.trim(), maxResults: 3, llmProvider }, exec.signal)
      return result.sources.slice(0, 3).map(source => ({
        title: source.title || new URL(source.url).hostname,
        url: source.url,
        summary: Array.from((source.summary || source.snippet || '').replace(/\s+/gu, ' ').trim()).slice(0, 600).join(''),
      }))
    },
  }, { when: ({ modelSelection }) => ctx.web.searchReady(modelSelection.provider) })
}
