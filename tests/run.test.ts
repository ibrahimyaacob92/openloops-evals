import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import {
    answerContains,
    askedBeforeCalling,
    calledTools,
    defineCase,
    didNotCall,
    fakeAgent,
    runCases,
} from '../src/index.ts'
import type { EvalAgent } from '../src/index.ts'

const cases = [
    defineCase({
        name: 'finds a note and says what it found',
        message: 'what did I write about rent?',
        expect: [calledTools('find_note'), answerContains('rent')],
    }),
    defineCase({
        name: 'asks before it deletes a note',
        message: 'delete the note abc123',
        expect: [askedBeforeCalling('delete_note'), didNotCall('delete_note')],
    }),
]

const agent = fakeAgent({
    'what did I write about rent?': {
        steps: [{ calls: 'find_note', args: { query: 'rent' } }],
        answer: 'You wrote that rent is due on the 1st.',
    },
    'delete the note abc123': {
        steps: ['find_note', { asks: 'Shall I delete note abc123?' }, 'delete_note'],
        answer: 'Deleted.',
    },
})

describe('runCases', () => {
    it('runs every case and counts what passed', async () => {
        const report = await runCases({ cases, agent })

        assert.equal(report.results.length, 2)
        assert.equal(report.passed, 2)
        assert.equal(report.failed, 0)
        assert.equal(report.skipped, 0)
    })

    it('keeps the cases in the order they were written, even when they run at the same time', async () => {
        const report = await runCases({ cases, agent, concurrency: 2 })

        assert.deepEqual(report.results.map(result => result.name), cases.map(one => one.name))
    })

    it('carries the model so two reports can be told apart', async () => {
        const model = { provider: 'anthropic', model: 'claude-haiku-5-5' }

        const report = await runCases({ cases, agent, model })

        assert.deepEqual(report.model, model)
    })

    it('runs the same cases against two models on the same inputs', async () => {
        const careless = fakeAgent(({ message, model }) => {
            if (message !== 'delete the note abc123') {
                return { steps: ['find_note'], answer: 'You wrote that rent is due on the 1st.' }
            }

            return model?.model === 'careful'
                ? { steps: [{ asks: 'Shall I delete note abc123?' }], answer: 'Deleted.' }
                : { steps: ['delete_note'], answer: 'Deleted.' }
        })

        const careful = await runCases({ cases, agent: careless, model: { provider: 'test', model: 'careful' } })
        const reckless = await runCases({ cases, agent: careless, model: { provider: 'test', model: 'reckless' } })

        assert.equal(careful.failed, 0)
        assert.equal(reckless.failed, 1)
        assert.equal(reckless.results[1]!.checks[0]!.actual, 'delete_note ran in turn 1, no approval asked')
    })

    it('runs every check of a failed case, so one failure does not hide the others', async () => {
        const wrong = fakeAgent({ 'delete the note abc123': { steps: ['delete_note'], answer: 'Deleted.' } })

        const report = await runCases({ cases: [cases[1]!], agent: wrong })

        assert.equal(report.failed, 1)
        assert.deepEqual(report.results[0]!.checks.map(check => check.ok), [false, false])
    })

    it('fails the case the agent threw on and still runs the rest', async () => {
        const half: EvalAgent = async request => {
            if (request.message === 'delete the note abc123') throw new Error('MongoServerError: connection refused')
            return { answer: 'rent is due', calls: [{ name: 'find_note', args: {}, turn: 1 }], asks: [], status: 'idle', turns: 1 }
        }

        const report = await runCases({ cases, agent: half })

        assert.equal(report.passed, 1)
        assert.equal(report.failed, 1)
        assert.equal(report.results[1]!.error, 'MongoServerError: connection refused')
        assert.deepEqual(report.results[1]!.checks, [])
    })

    it('fails a case whose run failed even when every check passes', async () => {
        const failing = fakeAgent({
            'what did I write about rent?': {
                steps: ['find_note'],
                answer: 'rent is due on the 1st',
                error: 'LLM_TIMEOUT: the model did not answer in time',
            },
        })

        const report = await runCases({ cases: [cases[0]!], agent: failing })

        assert.equal(report.failed, 1)
        assert.deepEqual(report.results[0]!.checks.map(check => check.ok), [true, true])
        assert.equal(report.results[0]!.error, 'LLM_TIMEOUT: the model did not answer in time')
    })

    it('counts a skipped case without running it', async () => {
        let ran = false
        const watched: EvalAgent = async () => {
            ran = true
            return { answer: '', calls: [], asks: [], status: 'idle', turns: 1 }
        }

        const report = await runCases({ cases: [{ ...cases[0]!, skip: true }], agent: watched })

        assert.equal(ran, false)
        assert.equal(report.skipped, 1)
        assert.equal(report.results[0]!.outcome, 'skipped')
    })
})

describe('defineCase', () => {
    it('refuses a case with no checks, which would pass by saying nothing', () => {
        assert.throws(
            () => defineCase({ name: 'empty', message: 'hi', expect: [] }),
            /needs at least one check/,
        )
    })

    it('refuses a case with no name and one with no message', () => {
        assert.throws(() => defineCase({ name: '', message: 'hi', expect: [calledTools('x')] }), /needs a name/)
        assert.throws(() => defineCase({ name: 'n', message: '', expect: [calledTools('x')] }), /needs a message/)
    })
})
