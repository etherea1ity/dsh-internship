import { readFileSync } from 'node:fs'

export const name = 'internship-replay-document'
export const inject = ['tools']

export function apply(ctx) {
  const cases = JSON.parse(readFileSync(process.env.DSH_INTERNSHIP_CORPUS, 'utf8')).compression
  const documents = new Map(cases.map(({ id, context, source }) => [id, 'Source: ' + source + '\n\n' + context]))
  ctx.tools.register({
    name: 'replay_document',
    description: 'Read one frozen benchmark document by its case ID.',
    parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    output: { schema: { type: 'string' }, render: (_args, text) => [{ type: 'text', text }] },
    async execute({ id }) { return documents.get(id) },
  })
}
