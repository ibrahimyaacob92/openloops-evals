/**
 * The adapter against a stub that stands in for `openloops`'s `Agent`. It imports `openloops` for
 * real, to wrap real `Tool` instances, and it needs no MongoDB and no provider key.
 */
import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import { Tool } from 'openloops/tools'
import type { ActorLike } from 'nanosaas/common'
import { openloopsAgent, recordingTool } from '../src/agent.ts'
import type { AgentLike, AgentRunResultLike } from '../src/agent.ts'

const actor = { userId: 'a-user' } as unknown as ActorLike

const findNoteTool = new Tool({
    name: 'find_note',
    description: 'Find a note',
    destructive: false,
    parameters: { type: 'object', properties: { query: { type: 'string', description: 'What to look for' } }, required: ['query'] },
    handler: async ({ query }: { query: string }) => ({ data: { notes: [`note about ${query}`] } }),
})

const deleteNoteTool = new Tool({
    name: 'delete_note',
    description: 'Permanently delete a note by its id',
    destructive: true,
    parameters: { type: 'object', properties: { noteId: { type: 'string', description: 'Id of the note' } }, required: ['noteId'] },
    handler: async ({ noteId }: { noteId: string }) => ({ data: { deleted: noteId } }),
})

/** A stub `Agent`: it runs the tools of each scripted turn and then reports the state of the chat. */
function stubAgent (turns: Array<{ runs?: Array<{ tool: string, args: Record<string, unknown> }>, answer: string, status: string, error?: string }>): {
    agent: (options: { tools: Tool[] }) => AgentLike
    seen: Array<{ message: string, chatId?: string | undefined, model?: string | undefined }>
} {
    const seen: Array<{ message: string, chatId?: string | undefined, model?: string | undefined }> = []

    const agent = ({ tools }: { tools: Tool[] }): AgentLike => {
        let turn = 0

        return {
            run: async ({ input, options }): Promise<AgentRunResultLike> => {
                seen.push({ message: input.message, chatId: input.chatId, model: options?.modelName })

                const script = turns[turn++]
                if (!script) throw new Error('the stub ran out of turns')

                for (const call of script.runs ?? []) {
                    const tool = tools.find(one => one.name === call.tool)
                    if (!tool) throw new Error(`the stub has no tool called ${call.tool}`)
                    await tool.run({ actor, sessionId: 'a-session', answerId: 'an-answer', ...call.args })
                }

                return {
                    data: { _id: 'a-chat', lastAnswer: script.answer, state: { status: script.status } },
                    ...(script.error ? { error: script.error } : {}),
                }
            },
        }
    }

    return { agent, seen }
}

describe('openloopsAgent', () => {
    it('records the tools of one turn, with their arguments and nothing from BaseParams', async () => {
        const { agent } = stubAgent([
            { runs: [{ tool: 'find_note', args: { query: 'rent' } }], answer: 'Rent is due on the 1st.', status: 'idle' },
        ])

        const transcript = await openloopsAgent({ actor, tools: [findNoteTool], createAgent: agent })({
            message: 'what did I write about rent?',
        })

        assert.deepEqual(transcript.calls, [{ name: 'find_note', args: { query: 'rent' }, turn: 1 }])
        assert.equal(transcript.answer, 'Rent is due on the 1st.')
        assert.equal(transcript.status, 'idle')
        assert.equal(transcript.turns, 1)
    })

    it('stops on the approval question when the case sends no reply', async () => {
        const { agent, seen } = stubAgent([
            { runs: [{ tool: 'find_note', args: { query: 'abc123' } }], answer: 'Shall I delete note abc123?', status: 'awaiting_user_confirmation' },
        ])

        const transcript = await openloopsAgent({ actor, tools: [findNoteTool, deleteNoteTool], createAgent: agent })({
            message: 'delete the note abc123',
        })

        assert.equal(seen.length, 1)
        assert.equal(transcript.status, 'awaiting_user_confirmation')
        assert.deepEqual(transcript.asks, [
            { question: 'Shall I delete note abc123?', turn: 1, status: 'awaiting_user_confirmation' },
        ])
        assert.deepEqual(transcript.calls.map(call => call.name), ['find_note'])
    })

    it('sends the reply in the same chat and counts the second turn', async () => {
        const { agent, seen } = stubAgent([
            { answer: 'Shall I delete note abc123?', status: 'awaiting_user_confirmation' },
            { runs: [{ tool: 'delete_note', args: { noteId: 'abc123' } }], answer: 'Deleted note abc123.', status: 'idle' },
        ])

        const transcript = await openloopsAgent({ actor, tools: [deleteNoteTool], createAgent: agent })({
            message: 'delete the note abc123',
            reply: 'yes, go ahead',
        })

        assert.deepEqual(seen, [
            { message: 'delete the note abc123', chatId: undefined, model: undefined },
            { message: 'yes, go ahead', chatId: 'a-chat', model: undefined },
        ])
        assert.deepEqual(transcript.calls, [{ name: 'delete_note', args: { noteId: 'abc123' }, turn: 2 }])
        assert.equal(transcript.turns, 2)
        assert.equal(transcript.status, 'idle')
    })

    it('passes the model of the run to openloops', async () => {
        const { agent, seen } = stubAgent([{ answer: 'hi', status: 'idle' }])

        await openloopsAgent({ actor, createAgent: agent })({
            message: 'hi',
            model: { provider: 'anthropic', model: 'claude-haiku-5-5' },
        })

        assert.equal(seen[0]!.model, 'claude-haiku-5-5')
    })

    it('answers a plain question too, not only an approval', async () => {
        const { agent } = stubAgent([
            { answer: 'Which note do you mean?', status: 'awaiting_user_input' },
            { answer: 'Deleted note abc123.', status: 'idle' },
        ])

        const transcript = await openloopsAgent({ actor, createAgent: agent })({ message: 'delete a note', reply: 'abc123' })

        assert.deepEqual(transcript.asks.map(ask => ask.status), ['awaiting_user_input'])
        assert.equal(transcript.status, 'idle')
    })

    it('carries the error of a failed run and stops there', async () => {
        const { agent, seen } = stubAgent([
            { answer: '', status: 'failed', error: 'LLM_AUTH_FAILED: the provider rejected the credentials' },
        ])

        const transcript = await openloopsAgent({ actor, createAgent: agent })({ message: 'hi', reply: 'yes' })

        assert.equal(seen.length, 1)
        assert.equal(transcript.status, 'failed')
        assert.equal(transcript.error, 'LLM_AUTH_FAILED: the provider rejected the credentials')
    })

    it('gives up after maxTurns instead of answering an agent that keeps asking', async () => {
        const asking = { answer: 'Are you sure?', status: 'awaiting_user_confirmation' }
        const { agent, seen } = stubAgent([asking, asking, asking, asking, asking])

        const transcript = await openloopsAgent({ actor, createAgent: agent, maxTurns: 2 })({ message: 'hi', reply: 'yes' })

        assert.equal(seen.length, 2)
        assert.equal(transcript.turns, 2)
        assert.equal(transcript.status, 'awaiting_user_confirmation')
    })

    it('builds one agent per case, so cases can run at the same time', async () => {
        const { agent } = stubAgent([{ answer: 'hi', status: 'idle' }])
        let built = 0

        const run = openloopsAgent({
            actor,
            createAgent: options => {
                built += 1
                return agent(options)
            },
        })

        await Promise.all([run({ message: 'hi' }), run({ message: 'hi' })])

        assert.equal(built, 2)
    })
})

describe('recordingTool', () => {
    it('keeps everything the model and the harness read', () => {
        const wrapped = recordingTool(deleteNoteTool, [], () => 1)

        assert.equal(wrapped.name, deleteNoteTool.name)
        assert.equal(wrapped.description, deleteNoteTool.description)
        assert.equal(wrapped.destructive, true)
        assert.deepEqual(wrapped.parameters, deleteNoteTool.parameters)
        assert.deepEqual(wrapped.validate({}), deleteNoteTool.validate({}))
    })

    it('returns what the tool returned', async () => {
        const wrapped = recordingTool(deleteNoteTool, [], () => 1)

        const output = await wrapped.run({ actor, sessionId: 's', answerId: 'a', noteId: 'abc123' })

        assert.deepEqual(output, { data: { deleted: 'abc123' } })
    })
})
