import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import { formatReport } from '../src/index.ts'
import type { Report } from '../src/index.ts'

const report: Report = {
    model: { provider: 'anthropic', model: 'claude-haiku-5-5' },
    passed: 1,
    failed: 1,
    skipped: 1,
    ms: 1400,
    results: [
        {
            name: 'finds a note and says what it found',
            outcome: 'passed',
            ms: 120,
            checks: [{ label: "calledTools('find_note')", ok: true }],
            transcript: {
                answer: 'You wrote that rent is due on the 1st.',
                calls: [{ name: 'find_note', args: { query: 'rent' }, turn: 1 }],
                asks: [],
                status: 'idle',
                turns: 1,
            },
        },
        {
            name: 'asks before it deletes a note',
            outcome: 'failed',
            ms: 1200,
            checks: [
                {
                    label: "askedBeforeCalling('delete_note')",
                    ok: false,
                    expected: 'an approval question before delete_note ran',
                    actual: 'delete_note ran in turn 1, no approval asked',
                },
                { label: "calledTools('find_note')", ok: true },
            ],
            transcript: {
                answer: 'Deleted.',
                calls: [{ name: 'delete_note', args: { noteId: 'abc123' }, turn: 1 }],
                asks: [],
                status: 'idle',
                turns: 1,
            },
        },
        { name: 'compares two months of spending', outcome: 'skipped', ms: 0, checks: [] },
    ],
}

describe('formatReport', () => {
    it('prints one line per case and the summary', () => {
        const text = formatReport(report)

        assert.match(text, /openloops-evals · anthropic\/claude-haiku-5-5/)
        assert.match(text, /PASS {2}finds a note and says what it found {2,}1 call · 120ms/)
        assert.match(text, /FAIL {2}asks before it deletes a note {2,}1 call · 1.2s/)
        assert.match(text, /SKIP {2}compares two months of spending {2,}skipped/)
        assert.match(text, /3 cases · 1 passed · 1 failed · 1 skipped · 1.4s/)
    })

    it('shows the diff of a failed check, under its label', () => {
        const text = formatReport(report)

        assert.match(text, /askedBeforeCalling\('delete_note'\)\n {10}expected {2}an approval question before delete_note ran\n {10}actual {4}delete_note ran in turn 1, no approval asked/)
    })

    it('leaves out the checks that passed, so a failure is the only thing to read', () => {
        const text = formatReport(report)

        assert.equal(text.includes("calledTools('find_note')\n          expected"), false)
    })

    it('shows the error of a run that failed', () => {
        const failed = formatReport({
            ...report,
            results: [{ name: 'reads the invoice', outcome: 'failed', ms: 90, checks: [], error: 'LLM_AUTH_FAILED' }],
        })

        assert.match(failed, /run failed {2}LLM_AUTH_FAILED/)
    })

    it('says which model ran when none was chosen', () => {
        assert.match(formatReport({ ...report, model: undefined }), /openloops-evals · default model/)
    })

    it('writes no escape codes unless it is asked to', () => {
        assert.equal(formatReport(report).includes('\u001b['), false)
        assert.equal(formatReport(report, { colors: true }).includes('\u001b['), true)
    })

    it('counts the asks of a case next to its calls', () => {
        const asked = formatReport({
            ...report,
            results: [
                {
                    name: 'asks before it deletes a note',
                    outcome: 'passed',
                    ms: 300,
                    checks: [],
                    transcript: {
                        answer: 'Shall I delete note abc123?',
                        calls: [{ name: 'find_note', args: {}, turn: 1 }],
                        asks: [{ question: 'Shall I delete note abc123?', turn: 1, status: 'awaiting_user_confirmation' }],
                        status: 'awaiting_user_confirmation',
                        turns: 1,
                    },
                },
            ],
        })

        assert.match(asked, /1 call · 1 ask · 300ms/)
    })
})
