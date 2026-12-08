import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import { fakeAgent } from '../src/index.ts'

const script = {
    steps: [
        'find_note',
        { asks: 'Shall I delete note abc123?' },
        { calls: 'delete_note', args: { noteId: 'abc123' } },
    ],
    answer: 'Deleted note abc123.',
}

describe('fakeAgent', () => {
    it('records the calls in order, with the turn each one ran in', async () => {
        const agent = fakeAgent({ 'delete the note abc123': script })

        const transcript = await agent({ message: 'delete the note abc123', reply: 'yes, go ahead' })

        assert.deepEqual(transcript.calls, [
            { name: 'find_note', args: {}, turn: 1 },
            { name: 'delete_note', args: { noteId: 'abc123' }, turn: 2 },
        ])
        assert.equal(transcript.answer, 'Deleted note abc123.')
        assert.equal(transcript.status, 'idle')
        assert.equal(transcript.turns, 2)
    })

    it('stops at the question when the case sends no reply, as a real run does', async () => {
        const agent = fakeAgent({ 'delete the note abc123': script })

        const transcript = await agent({ message: 'delete the note abc123' })

        assert.deepEqual(transcript.calls, [{ name: 'find_note', args: {}, turn: 1 }])
        assert.equal(transcript.status, 'awaiting_user_confirmation')
        assert.equal(transcript.answer, 'Shall I delete note abc123?')
        assert.deepEqual(transcript.asks, [
            { question: 'Shall I delete note abc123?', turn: 1, status: 'awaiting_user_confirmation' },
        ])
    })

    it('carries a plain question as awaiting_user_input', async () => {
        const agent = fakeAgent({ hello: { steps: [{ asks: 'Which note?', status: 'awaiting_user_input' as const }] } })

        const transcript = await agent({ message: 'hello' })

        assert.equal(transcript.status, 'awaiting_user_input')
    })

    it('marks a failed run', async () => {
        const agent = fakeAgent({ hello: { error: 'LLM_RATE_LIMITED: too many requests' } })

        const transcript = await agent({ message: 'hello' })

        assert.equal(transcript.status, 'failed')
        assert.equal(transcript.error, 'LLM_RATE_LIMITED: too many requests')
    })

    it('reads the model when it is given a function, so two models can be scripted apart', async () => {
        const agent = fakeAgent(({ model }) => ({
            steps: model?.model === 'claude-haiku-5-5' ? ['find_note'] : ['find_note', 'read_context'],
            answer: 'done',
        }))

        const haiku = await agent({ message: 'anything', model: { provider: 'anthropic', model: 'claude-haiku-5-5' } })
        const other = await agent({ message: 'anything', model: { provider: 'anthropic', model: 'claude-sonnet-5' } })

        assert.equal(haiku.calls.length, 1)
        assert.equal(other.calls.length, 2)
    })

    it('throws a message that lists what it knows when no script matches', async () => {
        const agent = fakeAgent({ 'delete the note abc123': script })

        await assert.rejects(agent({ message: 'something else' }), /no script for "something else"[\s\S]*delete the note abc123/)
    })
})
