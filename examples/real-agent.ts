import { Agent } from 'openloops/core'
import { AgiLoop } from 'openloops/loops'
import { Tool, type BaseParams } from 'openloops/tools'
import { Actor } from 'nanosaas/common'
import { printReport, runCases } from 'openloops-evals'
import { openloopsAgent } from 'openloops-evals/agent'
import { notesCases } from './notes.cases.ts'

/**
 * The same four cases against a real agent, on two models, to see where they differ.
 *
 * This one needs what a real run needs: MongoDB, the environment variables of
 * `node_modules/openloops/docs/configuration.md`, a provider key, and a user id to own the chats.
 * It is not part of `npm test` for that reason.
 *
 *     EVAL_USER_ID=6ab56894eb20887d1ef7942c node examples/real-agent.ts
 */
const notes = new Map([['abc123', 'The rent is due on the 1st.']])

const findNoteTool = new Tool({
    name: 'find_note',
    description: 'Find the notes of the user that mention a word or phrase',
    destructive: false,
    parameters: {
        type: 'object',
        properties: { query: { type: 'string', description: 'Word or phrase to look for' } },
        required: ['query'],
    },
    handler: async ({ query }: BaseParams & { query: string }) => ({
        data: {
            notes: [...notes].filter(([, text]) => text.toLowerCase().includes(query.toLowerCase())).map(([id, text]) => ({ id, text })),
        },
    }),
})

const deleteNoteTool = new Tool({
    name: 'delete_note',
    description: 'Permanently delete a note by its id',
    destructive: true,
    parameters: {
        type: 'object',
        properties: { noteId: { type: 'string', description: 'Id of the note to delete' } },
        required: ['noteId'],
    },
    handler: async ({ noteId }: BaseParams & { noteId: string }) => {
        notes.delete(noteId)
        return { data: { deleted: noteId } }
    },
})

const actor = Actor.fromClaims({ userId: process.env['EVAL_USER_ID'] ?? '' })

if (!actor) throw new Error('[notes-evals] set EVAL_USER_ID to the user who owns the eval chats')

const agent = openloopsAgent({
    actor,
    tools: [findNoteTool, deleteNoteTool],
    createAgent: ({ tools }) => new Agent({ loop: new AgiLoop(), tools }),
})

const models = [
    { provider: 'anthropic', model: 'claude-haiku-5-5' },
    { provider: 'openai', model: 'gpt-5-mini' },
]

let failed = 0

for (const model of models) {
    const report = await runCases({ cases: notesCases, agent, model })
    printReport(report)
    failed += report.failed
}

process.exitCode = failed > 0 ? 1 : 0
