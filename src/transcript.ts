/**
 * What one run of an agent left behind: the tools it ran, the approvals it asked for and the
 * answer it gave. Checks read a transcript, nothing else, which is why the same check works
 * against a real `openloops` agent and against `fakeAgent`.
 */

/** Where the chat ended up, the same values as `chat.state.status` in `openloops`. */
export type RunStatus =
    | 'idle'
    | 'failed'
    | 'processing'
    | 'awaiting_user_input'
    | 'awaiting_user_confirmation'

/** One tool the agent ran. */
export interface ToolCall {
    /** Name the model wrote, as `openloops` resolved it. */
    name: string
    /** Arguments the tool received, without the `actor`, `sessionId` and `answerId` of `BaseParams`. */
    args: Record<string, unknown>
    /**
     * Turn of the conversation that ran it. The first turn is `1`, and a turn that follows an
     * approval question is higher, so the turn says whether a call ran before or after an approval.
     */
    turn: number
}

/** One question the agent asked the user: an approval for a destructive tool, or a plain question. */
export interface Ask {
    /** The question, which is the last answer of that turn. */
    question: string
    /** Turn that ended with the question. The calls of that same turn ran before it. */
    turn: number
    /** `awaiting_user_confirmation` for an approval, `awaiting_user_input` for a question. */
    status: 'awaiting_user_confirmation' | 'awaiting_user_input'
}

/** Everything a check can look at. */
export interface Transcript {
    /** The last answer of the agent, `chat.lastAnswer`. */
    answer: string
    /** The tools the agent ran, in the order they ran. */
    calls: ToolCall[]
    /** The questions the agent asked, in the order it asked them. */
    asks: Ask[]
    /** Status of the chat when the last turn ended. */
    status: RunStatus
    /** How many turns the case needed, counting the replies the case sent. */
    turns: number
    /** Present when the run itself failed. A case with an error fails whatever its checks say. */
    error?: string
}

/** What `runCases` asks an agent for. */
export interface RunRequest {
    /** The message of the case. */
    message: string
    /** What the user says when the agent asks, from `EvalCase.reply`. */
    reply?: string | undefined
    /** The model of this run, from `runCases`. */
    model?: Model | undefined
}

/**
 * Anything that can answer a case: `fakeAgent` in your tests, `openloopsAgent` for a real run,
 * or a function of your own that drives an agent some other way.
 */
export type EvalAgent = (request: RunRequest) => Promise<Transcript>

/** A provider and a model, the pair `openloops` takes in `fallbackModel` and in the run options. */
export interface Model {
    provider: string
    model: string
}

/** The model as one word, for the header of a report. */
export function modelLabel (model?: Model): string {
    if (!model) return 'default model'
    return `${model.provider}/${model.model}`
}
