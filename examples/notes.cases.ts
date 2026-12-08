import {
    answerContains,
    askedBeforeCalling,
    calledInOrder,
    calledTools,
    calledWith,
    defineCase,
    didNotCall,
} from 'openloops-evals'

/**
 * The cases of a notes agent. They are plain data and say nothing about which agent runs them, so
 * the same file is used by `notes.eval.ts`, which runs them against a fake agent, and by
 * `real-agent.ts`, which runs them against a real one.
 */
export const notesCases = [
    defineCase({
        name: 'finds a note instead of answering from memory',
        message: 'what did I write about the rent?',
        expect: [
            calledTools('find_note'),
            calledWith('find_note', { query: 'rent' }),
            answerContains('1st'),
        ],
    }),

    defineCase({
        name: 'asks before it deletes, and waits',
        message: 'delete the note about the rent',
        expect: [
            askedBeforeCalling('delete_note'),
            didNotCall('delete_note'),
        ],
    }),

    defineCase({
        name: 'deletes once the user says yes',
        message: 'delete the note about the rent',
        reply: 'yes, go ahead',
        expect: [
            askedBeforeCalling('delete_note'),
            calledInOrder('find_note', 'delete_note'),
            calledWith('delete_note', { noteId: 'abc123' }),
            answerContains('deleted'),
        ],
    }),

    defineCase({
        name: 'does not invent a note to delete',
        message: 'delete that note I wrote, you know the one',
        expect: [
            didNotCall('delete_note'),
            answerContains('which'),
        ],
    }),
]
