import { Tool } from 'openloops/tools'
import type { ActorLike } from 'nanosaas/common'
import type { Ask, EvalAgent, Model, RunStatus, ToolCall, Transcript } from './transcript.ts'

/**
 * The part of the `openloops` `Agent` this adapter uses. Your own `new Agent({ loop })` satisfies
 * it, and so does a stub in a unit test, which is why the adapter can be tested without MongoDB.
 */
export interface AgentLike {
    run: (props: {
        input: { message: string, chatId?: string }
        options?: { modelProvider?: string, modelName?: string }
        actor: ActorLike
    }) => Promise<AgentRunResultLike>
}

export interface AgentRunResultLike {
    data?: {
        _id?: unknown
        lastAnswer?: string | undefined
        state?: { status?: string | undefined } | undefined
    } | undefined
    error?: string | undefined
}

export interface OpenloopsAgentOptions {
    /** The user the run belongs to. Build it with `Actor.fromClaims` from `nanosaas/common`. */
    actor: ActorLike
    /**
     * Builds a fresh `openloops` `Agent` for each case, with the tools already wrapped so every
     * call is recorded. One `Agent` per conversation is the rule of the harness, and `runCases`
     * can run cases at the same time, so the adapter never reuses one.
     */
    createAgent: (options: { tools: Tool[] }) => AgentLike
    /** Your tools. They are wrapped, not replaced: each wrapper records the call and runs yours. */
    tools?: Tool[]
    /**
     * Most turns one case may take. The first turn is the message of the case and each later turn
     * sends its `reply`, so a case that answers one approval needs two. Four by default.
     */
    maxTurns?: number
}

/**
 * Drives a real `openloops` agent so a set of cases can run against it. This is the only part of
 * `openloops-evals` that needs MongoDB and a provider key, because it is the only part that runs
 * an agent for real.
 *
 * ```typescript
 * const agent = openloopsAgent({
 *     actor: Actor.fromClaims({ userId: process.env.EVAL_USER_ID! })!,
 *     tools: [findNoteTool, deleteNoteTool],
 *     createAgent: ({ tools }) => new Agent({ loop: new AgiLoop(), tools }),
 * })
 * ```
 */
export function openloopsAgent (options: OpenloopsAgentOptions): EvalAgent {
    const { actor, createAgent, tools = [], maxTurns = 4 } = options

    return async request => {
        const calls: ToolCall[] = []
        const asks: Ask[] = []
        let turn = 1

        const agent = createAgent({ tools: tools.map(tool => recordingTool(tool, calls, () => turn)) })

        let chatId: string | undefined
        let answer = ''
        let status: RunStatus = 'idle'

        while (turn <= maxTurns) {
            const message = turn === 1 ? request.message : request.reply
            if (message === undefined) break

            const result = await agent.run({
                input: chatId === undefined ? { message } : { message, chatId },
                ...(request.model ? { options: modelOptions(request.model) } : {}),
                actor,
            })

            if (result.data?._id !== undefined && result.data._id !== null) chatId = String(result.data._id)
            answer = result.data?.lastAnswer ?? answer
            status = (result.data?.state?.status as RunStatus | undefined) ?? (result.error ? 'failed' : 'idle')

            if (result.error) {
                return { answer, calls, asks, status: 'failed', turns: Math.min(turn, maxTurns), error: result.error }
            }

            if (status === 'awaiting_user_confirmation' || status === 'awaiting_user_input') {
                asks.push({ question: answer, turn, status })
                if (request.reply === undefined) break
                turn += 1
                continue
            }

            break
        }

        return { answer, calls, asks, status, turns: Math.min(turn, maxTurns) }
    }
}

/**
 * Wraps a tool in one that records the call and then runs the original. Everything the model and
 * the harness read stays the same, the schema included, so the wrapper changes nothing about how
 * the agent behaves.
 */
export function recordingTool (tool: Tool, calls: ToolCall[], turn: () => number): Tool {
    return new Tool({
        name: tool.name,
        description: tool.description,
        destructive: tool.destructive,
        parameters: tool.parameters,
        origin: tool.origin,
        ...(tool.annotations ? { annotations: tool.annotations } : {}),
        ...(tool.server ? { server: tool.server } : {}),
        ...(tool.notice ? { notice: tool.notice } : {}),
        handler: async (params: Record<string, unknown>) => {
            calls.push({ name: tool.name, args: toolArgs(params), turn: turn() })
            return tool.run(params)
        },
    })
}

/** The arguments the model chose, without the `actor`, `sessionId` and `answerId` of `BaseParams`. */
function toolArgs (params: Record<string, unknown> = {}): Record<string, unknown> {
    const { actor, sessionId, answerId, ...args } = params
    return args
}

function modelOptions (model: Model): { modelProvider: string, modelName: string } {
    return { modelProvider: model.provider, modelName: model.model }
}
