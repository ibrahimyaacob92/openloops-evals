import type { Check } from './checks.ts'

/** One thing you want the agent to get right. */
export interface EvalCase {
    /** Short name, shown in the report. Keep it a sentence about the agent, not about the test. */
    name: string
    /** The message the user sends. */
    message: string
    /**
     * What the user says when the agent asks: an approval for a destructive tool, or an answer to
     * a question. It is sent again each time the agent asks, up to `maxTurns`. Leave it out to let
     * the case end on the question, which is how you check that the agent stops and waits.
     */
    reply?: string
    /** The checks that must pass. All of them run, so one failure still shows the others. */
    expect: Check[]
    /** Skip the case without deleting it. It is counted and shown as skipped. */
    skip?: boolean
}

/**
 * Defines a case. It only gives you the types at the point where you write the case, so an array
 * of plain objects works just as well.
 */
export function defineCase (evalCase: EvalCase): EvalCase {
    if (!evalCase.name) throw new Error('[openloops-evals] a case needs a name')
    if (!evalCase.message) throw new Error(`[openloops-evals] the case "${evalCase.name}" needs a message`)
    if (!evalCase.expect?.length) throw new Error(`[openloops-evals] the case "${evalCase.name}" needs at least one check in expect`)

    return evalCase
}
