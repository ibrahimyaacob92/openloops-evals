import type { EvalCase } from './case.ts'
import type { EvalAgent, Model, Transcript } from './transcript.ts'

/** One check after it ran. */
export interface CheckResult {
    label: string
    ok: boolean
    expected?: string | undefined
    actual?: string | undefined
}

/** One case after it ran. */
export interface CaseResult {
    name: string
    outcome: 'passed' | 'failed' | 'skipped'
    checks: CheckResult[]
    /** What the agent left behind. Missing when the agent threw or when the case was skipped. */
    transcript?: Transcript | undefined
    /** The run itself failed: the agent threw, or `openloops` returned an error. */
    error?: string | undefined
    ms: number
}

/** Everything one pass over the cases produced. */
export interface Report {
    /** The model the cases ran on, so two reports can be told apart. */
    model?: Model | undefined
    results: CaseResult[]
    passed: number
    failed: number
    skipped: number
    ms: number
}

export interface RunCasesOptions {
    cases: EvalCase[]
    /** `fakeAgent` in a test, `openloopsAgent` for a real run. */
    agent: EvalAgent
    /** The model these cases run on. Run the same cases again with another one to compare them. */
    model?: Model
    /** How many cases run at the same time. One by one by default. */
    concurrency?: number
}

/**
 * Runs every case against the agent and collects the result. It never throws: an agent that throws
 * fails its own case and the rest still run.
 */
export async function runCases (options: RunCasesOptions): Promise<Report> {
    const { cases, agent, model, concurrency = 1 } = options
    const started = Date.now()
    const results: CaseResult[] = new Array(cases.length)
    let next = 0

    const worker = async (): Promise<void> => {
        while (next < cases.length) {
            const index = next++
            const evalCase = cases[index]
            if (evalCase) results[index] = await runCase(evalCase, agent, model)
        }
    }

    await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker))

    return {
        model,
        results,
        passed: results.filter(result => result.outcome === 'passed').length,
        failed: results.filter(result => result.outcome === 'failed').length,
        skipped: results.filter(result => result.outcome === 'skipped').length,
        ms: Date.now() - started,
    }
}

/** Runs one case. Exported because a single case is sometimes all you want in a unit test. */
export async function runCase (evalCase: EvalCase, agent: EvalAgent, model?: Model): Promise<CaseResult> {
    if (evalCase.skip) {
        return { name: evalCase.name, outcome: 'skipped', checks: [], ms: 0 }
    }

    const started = Date.now()
    let transcript: Transcript

    try {
        transcript = await agent({ message: evalCase.message, reply: evalCase.reply, model })
    } catch (error: any) {
        return {
            name: evalCase.name,
            outcome: 'failed',
            checks: [],
            error: error?.message ?? String(error),
            ms: Date.now() - started,
        }
    }

    const checks = evalCase.expect.map(expectation => ({
        label: expectation.label,
        ...expectation.run(transcript),
    }))

    const failed = checks.some(result => !result.ok) || Boolean(transcript.error)

    return {
        name: evalCase.name,
        outcome: failed ? 'failed' : 'passed',
        checks,
        transcript,
        error: transcript.error,
        ms: Date.now() - started,
    }
}
