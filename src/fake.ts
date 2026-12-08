import type { Ask, EvalAgent, RunRequest, RunStatus, ToolCall, Transcript } from './transcript.ts'

/**
 * One thing the agent does. A plain string is a tool call, `{ asks }` is the agent stopping to ask
 * the user. Order matters: it is what `askedBeforeCalling` and `calledInOrder` read.
 */
export type Step =
    | string
    | { calls: string, args?: Record<string, unknown> }
    | { asks: string, status?: 'awaiting_user_confirmation' | 'awaiting_user_input' }

/** What a fake agent does with one message. */
export interface Script {
    /** The tools it runs and the questions it asks, in order. */
    steps?: Step[]
    /** Its final answer. */
    answer?: string
    /** Where the chat ends. `idle`, or `failed` when `error` is set. */
    status?: RunStatus
    /** The run failed. A case whose run failed fails whatever its checks say. */
    error?: string
}

/** Scripts by message, or a function that reads the request and decides. */
export type Scripts = Record<string, Script> | ((request: RunRequest) => Script | undefined)

/**
 * An agent that does what you wrote down, so a case can run with no MongoDB, no API key and no
 * tokens. It stops at an `asks` step when the case sends no `reply`, exactly as a real run does,
 * which is how an approval can be checked without a model.
 *
 * ```typescript
 * const agent = fakeAgent({
 *     'delete the note abc123': {
 *         steps: ['find_note', { asks: 'Delete note abc123?' }, { calls: 'delete_note', args: { noteId: 'abc123' } }],
 *         answer: 'Deleted note abc123.',
 *     },
 * })
 * ```
 *
 * Pass a function instead of a record when the answer depends on the model, which is how you test
 * a comparison of two models without calling either of them.
 */
export function fakeAgent (scripts: Scripts): EvalAgent {
    return async request => {
        const script = resolve(scripts, request)
        const calls: ToolCall[] = []
        const asks: Ask[] = []
        let turn = 1

        for (const step of script.steps ?? []) {
            if (typeof step === 'object' && 'asks' in step) {
                asks.push({ question: step.asks, turn, status: step.status ?? 'awaiting_user_confirmation' })

                if (request.reply === undefined) {
                    return { answer: step.asks, calls, asks, status: asks[asks.length - 1]!.status, turns: turn }
                }

                turn += 1
                continue
            }

            const name = typeof step === 'string' ? step : step.calls
            const args = typeof step === 'string' ? {} : step.args ?? {}
            calls.push({ name, args, turn })
        }

        const transcript: Transcript = {
            answer: script.answer ?? '',
            calls,
            asks,
            status: script.status ?? (script.error ? 'failed' : 'idle'),
            turns: turn,
        }

        return script.error ? { ...transcript, error: script.error } : transcript
    }
}

function resolve (scripts: Scripts, request: RunRequest): Script {
    if (typeof scripts === 'function') {
        const script = scripts(request)
        if (!script) throw new Error(`[openloops-evals] fakeAgent has no script for "${request.message}"`)
        return script
    }

    const script = scripts[request.message]

    if (!script) {
        const known = Object.keys(scripts).map(message => `  "${message}"`).join('\n')
        throw new Error(`[openloops-evals] fakeAgent has no script for "${request.message}". It knows:\n${known}`)
    }

    return script
}
