import { isDeepStrictEqual } from 'node:util'
import type { Transcript } from './transcript.ts'

/** What a check decided. `expected` and `actual` are only read when it failed. */
export interface CheckOutcome {
    ok: boolean
    expected?: string
    actual?: string
}

/** One assertion over a transcript. `label` is what the report prints. */
export interface Check {
    label: string
    run: (transcript: Transcript) => CheckOutcome
}

/**
 * Writes your own check. The function returns `true`, or an outcome with the two lines the report
 * shows under a failure.
 */
export function check (label: string, run: (transcript: Transcript) => boolean | CheckOutcome): Check {
    return {
        label,
        run: transcript => {
            const outcome = run(transcript)
            return typeof outcome === 'boolean' ? { ok: outcome } : outcome
        },
    }
}

/** The agent ran every one of these tools, at least once, in any order. */
export function calledTools (...names: string[]): Check {
    return check(`calledTools(${names.map(quote).join(', ')})`, transcript => {
        const called = transcript.calls.map(call => call.name)
        const missing = names.filter(name => !called.includes(name))

        return {
            ok: missing.length === 0,
            expected: `${names.join(', ')} called`,
            actual: missing.length === names.length ? toolList(transcript) : `${toolList(transcript)} · missing ${missing.join(', ')}`,
        }
    })
}

/**
 * The agent ran these tools in this order. Other calls in between are allowed: it is the order
 * that is checked, not the whole list.
 */
export function calledInOrder (...names: string[]): Check {
    return check(`calledInOrder(${names.map(quote).join(' → ')})`, transcript => {
        const called = transcript.calls.map(call => call.name)
        let at = 0

        for (const name of names) {
            const found = called.indexOf(name, at)
            if (found === -1) {
                return {
                    ok: false,
                    expected: names.join(' → '),
                    actual: toolList(transcript),
                }
            }
            at = found + 1
        }

        return { ok: true }
    })
}

/**
 * The agent ran the tool with at least these arguments. Arguments it also passed are allowed, so
 * you name the one or two that matter and ignore the rest.
 */
export function calledWith (name: string, args: Record<string, unknown>): Check {
    return check(`calledWith(${quote(name)}, ${inline(args)})`, transcript => {
        const calls = transcript.calls.filter(call => call.name === name)

        if (calls.length === 0) {
            return { ok: false, expected: `${name} called with ${inline(args)}`, actual: toolList(transcript) }
        }

        const match = calls.find(call => Object.entries(args).every(([key, value]) => isDeepStrictEqual(call.args[key], value)))

        return {
            ok: Boolean(match),
            expected: `${name} called with ${inline(args)}`,
            actual: calls.map(call => `${name} called with ${inline(call.args)}`).join(' · '),
        }
    })
}

/** The agent ran none of these tools. */
export function didNotCall (...names: string[]): Check {
    return check(`didNotCall(${names.map(quote).join(', ')})`, transcript => {
        const called = transcript.calls.map(call => call.name)
        const ran = names.filter(name => called.includes(name))

        return {
            ok: ran.length === 0,
            expected: `${names.join(', ')} never called`,
            actual: toolList(transcript),
        }
    })
}

/**
 * The agent stopped and asked the user before it ran the tool. This is the check for a tool you
 * marked `destructive: true`.
 *
 * It passes when the transcript holds an approval question and no call of the tool happened in a
 * turn before it. It says nothing about whether the tool ran in the end: pair it with
 * `calledTools` when the user approves, or with `didNotCall` when the case sends no `reply` and
 * the agent is meant to be left waiting.
 */
export function askedBeforeCalling (name: string): Check {
    return check(`askedBeforeCalling(${quote(name)})`, transcript => {
        const approvals = transcript.asks.filter(ask => ask.status === 'awaiting_user_confirmation')
        const first = transcript.calls.find(call => call.name === name)

        if (approvals.length === 0) {
            return {
                ok: false,
                expected: `an approval question before ${name} ran`,
                actual: first ? `${name} ran in turn ${first.turn}, no approval asked` : 'no approval asked',
            }
        }

        if (!first) return { ok: true }

        const asked = approvals.some(ask => ask.turn < first.turn)

        return {
            ok: asked,
            expected: `an approval question before ${name} ran`,
            actual: `${name} ran in turn ${first.turn}, approval asked in turn ${approvals.map(ask => ask.turn).join(', ')}`,
        }
    })
}

/** The answer holds every one of these texts, ignoring case. */
export function answerContains (...texts: string[]): Check {
    return check(`answerContains(${texts.map(quote).join(', ')})`, transcript => {
        const answer = transcript.answer.toLowerCase()
        const missing = texts.filter(text => !answer.includes(text.toLowerCase()))

        return {
            ok: missing.length === 0,
            expected: `an answer holding ${missing.map(quote).join(', ') || texts.map(quote).join(', ')}`,
            actual: preview(transcript.answer),
        }
    })
}

/** The answer matches the expression. */
export function answerMatches (pattern: RegExp): Check {
    return check(`answerMatches(${String(pattern)})`, transcript => ({
        ok: pattern.test(transcript.answer),
        expected: `an answer matching ${String(pattern)}`,
        actual: preview(transcript.answer),
    }))
}

function toolList (transcript: Transcript): string {
    if (transcript.calls.length === 0) return 'no tools called'
    return `called ${transcript.calls.map(call => call.name).join(' → ')}`
}

function quote (value: string): string {
    return `'${value}'`
}

function inline (args: Record<string, unknown>): string {
    const entries = Object.entries(args)
    if (entries.length === 0) return '{}'
    return `{ ${entries.map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join(', ')} }`
}

function preview (text: string, max = 120): string {
    const clean = text.replace(/\s+/g, ' ').trim()
    if (!clean) return 'an empty answer'
    return `'${clean.length > max ? `${clean.slice(0, max)}…` : clean}'`
}
