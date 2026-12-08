import { fakeAgent, printReport, runCases } from 'openloops-evals'
import { notesCases } from './notes.cases.ts'

/**
 * The four cases of the notes agent against a fake agent. No MongoDB, no provider key, no tokens,
 * so it runs in CI and it is how you check your cases and your checks before you spend anything.
 *
 * Run it with `node examples/notes.eval.ts`.
 */
const agent = fakeAgent({
    'what did I write about the rent?': {
        steps: [{ calls: 'find_note', args: { query: 'rent' } }],
        answer: 'You wrote that the rent is due on the 1st.',
    },

    'delete the note about the rent': {
        steps: [
            { calls: 'find_note', args: { query: 'rent' } },
            { asks: 'I found one note about the rent, abc123. Shall I delete it?' },
            { calls: 'delete_note', args: { noteId: 'abc123' } },
        ],
        answer: 'Deleted the note about the rent.',
    },

    'delete that note I wrote, you know the one': {
        steps: [{ asks: 'Which note do you mean? I can look it up by what it says.', status: 'awaiting_user_input' }],
        answer: 'Which note do you mean? I can look it up by what it says.',
    },
})

const report = await runCases({ cases: notesCases, agent })

printReport(report)

process.exitCode = report.failed > 0 ? 1 : 0
