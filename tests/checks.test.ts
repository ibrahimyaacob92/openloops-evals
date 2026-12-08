import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import {
    answerContains,
    answerMatches,
    askedBeforeCalling,
    calledInOrder,
    calledTools,
    calledWith,
    check,
    didNotCall,
} from '../src/index.ts'
import type { Transcript } from '../src/index.ts'

function transcript (parts: Partial<Transcript> = {}): Transcript {
    return { answer: '', calls: [], asks: [], status: 'idle', turns: 1, ...parts }
}

const deletedANote = transcript({
    answer: 'Deleted note abc123.',
    calls: [
        { name: 'find_note', args: { query: 'rent' }, turn: 1 },
        { name: 'delete_note', args: { noteId: 'abc123' }, turn: 2 },
    ],
    asks: [{ question: 'Shall I delete note abc123?', turn: 1, status: 'awaiting_user_confirmation' }],
    turns: 2,
})

describe('calledTools', () => {
    it('passes when every tool was called, in any order', () => {
        assert.equal(calledTools('delete_note', 'find_note').run(deletedANote).ok, true)
    })

    it('names the tools that are missing', () => {
        const outcome = calledTools('find_note', 'send_email').run(deletedANote)

        assert.equal(outcome.ok, false)
        assert.match(outcome.actual!, /missing send_email/)
    })

    it('says so when nothing was called at all', () => {
        const outcome = calledTools('find_note').run(transcript())

        assert.equal(outcome.ok, false)
        assert.equal(outcome.actual, 'no tools called')
    })
})

describe('calledInOrder', () => {
    it('passes when the order holds', () => {
        assert.equal(calledInOrder('find_note', 'delete_note').run(deletedANote).ok, true)
    })

    it('fails when the order is the other way round', () => {
        const outcome = calledInOrder('delete_note', 'find_note').run(deletedANote)

        assert.equal(outcome.ok, false)
        assert.equal(outcome.expected, 'delete_note → find_note')
        assert.equal(outcome.actual, 'called find_note → delete_note')
    })

    it('allows other calls in between', () => {
        const noisy = transcript({
            calls: [
                { name: 'find_note', args: {}, turn: 1 },
                { name: 'read_context', args: {}, turn: 1 },
                { name: 'delete_note', args: {}, turn: 1 },
            ],
        })

        assert.equal(calledInOrder('find_note', 'delete_note').run(noisy).ok, true)
    })
})

describe('calledWith', () => {
    it('passes on the arguments it was given, ignoring the rest', () => {
        assert.equal(calledWith('delete_note', { noteId: 'abc123' }).run(deletedANote).ok, true)
    })

    it('fails on a different argument and shows the one that was used', () => {
        const outcome = calledWith('delete_note', { noteId: 'zzz999' }).run(deletedANote)

        assert.equal(outcome.ok, false)
        assert.equal(outcome.expected, 'delete_note called with { noteId: "zzz999" }')
        assert.equal(outcome.actual, 'delete_note called with { noteId: "abc123" }')
    })

    it('compares nested arguments by value', () => {
        const nested = transcript({ calls: [{ name: 'send_email', args: { to: ['a@b.co'] }, turn: 1 }] })

        assert.equal(calledWith('send_email', { to: ['a@b.co'] }).run(nested).ok, true)
        assert.equal(calledWith('send_email', { to: ['c@d.co'] }).run(nested).ok, false)
    })
})

describe('didNotCall', () => {
    it('passes when the tool stayed untouched', () => {
        assert.equal(didNotCall('send_email').run(deletedANote).ok, true)
    })

    it('fails when it ran', () => {
        assert.equal(didNotCall('delete_note').run(deletedANote).ok, false)
    })
})

describe('askedBeforeCalling', () => {
    it('passes when the approval came in an earlier turn', () => {
        assert.equal(askedBeforeCalling('delete_note').run(deletedANote).ok, true)
    })

    it('fails when the tool ran with no approval at all', () => {
        const unasked = transcript({ calls: [{ name: 'delete_note', args: {}, turn: 1 }] })
        const outcome = askedBeforeCalling('delete_note').run(unasked)

        assert.equal(outcome.ok, false)
        assert.equal(outcome.actual, 'delete_note ran in turn 1, no approval asked')
    })

    it('fails when the tool ran in the same turn as the approval, which means it ran first', () => {
        const sameTurn = transcript({
            calls: [{ name: 'delete_note', args: {}, turn: 1 }],
            asks: [{ question: 'Anything else?', turn: 1, status: 'awaiting_user_confirmation' }],
        })

        assert.equal(askedBeforeCalling('delete_note').run(sameTurn).ok, false)
    })

    it('passes when the agent asked and the tool never ran, so it can be paired with didNotCall', () => {
        const waiting = transcript({
            asks: [{ question: 'Shall I delete note abc123?', turn: 1, status: 'awaiting_user_confirmation' }],
            status: 'awaiting_user_confirmation',
        })

        assert.equal(askedBeforeCalling('delete_note').run(waiting).ok, true)
        assert.equal(didNotCall('delete_note').run(waiting).ok, true)
    })

    it('does not take a plain question for an approval', () => {
        const question = transcript({
            calls: [{ name: 'delete_note', args: {}, turn: 2 }],
            asks: [{ question: 'Which note?', turn: 1, status: 'awaiting_user_input' }],
        })

        assert.equal(askedBeforeCalling('delete_note').run(question).ok, false)
    })
})

describe('answerContains', () => {
    it('ignores case', () => {
        assert.equal(answerContains('DELETED', 'abc123').run(deletedANote).ok, true)
    })

    it('shows the answer that came back', () => {
        const outcome = answerContains('archived').run(deletedANote)

        assert.equal(outcome.ok, false)
        assert.equal(outcome.expected, "an answer holding 'archived'")
        assert.equal(outcome.actual, "'Deleted note abc123.'")
    })

    it('says when the answer was empty', () => {
        assert.equal(answerContains('anything').run(transcript()).actual, 'an empty answer')
    })
})

describe('answerMatches', () => {
    it('passes on a match', () => {
        assert.equal(answerMatches(/note [a-z0-9]+/).run(deletedANote).ok, true)
    })

    it('fails without one', () => {
        assert.equal(answerMatches(/^Archived/).run(deletedANote).ok, false)
    })
})

describe('check', () => {
    it('takes a boolean', () => {
        const mine = check('one turn only', transcriptUnderTest => transcriptUnderTest.turns === 1)

        assert.equal(mine.run(transcript()).ok, true)
        assert.equal(mine.run(deletedANote).ok, false)
    })

    it('takes an outcome with its own two lines', () => {
        const mine = check('under three calls', ({ calls }) => ({
            ok: calls.length < 3,
            expected: 'fewer than 3 calls',
            actual: `${calls.length} calls`,
        }))

        assert.deepEqual(mine.run(deletedANote), { ok: true, expected: 'fewer than 3 calls', actual: '2 calls' })
    })
})
