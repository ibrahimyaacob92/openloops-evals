/**
 * openloops-evals: evals for an agent built on `openloops`.
 *
 * Nothing here imports `openloops`, so these cases, checks and reports run with no MongoDB, no
 * provider key and no tokens. To run the cases against a real agent, add `openloopsAgent` from
 * `openloops-evals/agent`.
 */

export { defineCase } from './case.ts'
export type { EvalCase } from './case.ts'

export {
    answerContains,
    answerMatches,
    askedBeforeCalling,
    calledInOrder,
    calledTools,
    calledWith,
    check,
    didNotCall,
} from './checks.ts'
export type { Check, CheckOutcome } from './checks.ts'

export { runCase, runCases } from './run.ts'
export type { CaseResult, CheckResult, Report, RunCasesOptions } from './run.ts'

export { formatReport, printReport } from './report.ts'
export type { ReportOptions } from './report.ts'

export { fakeAgent } from './fake.ts'
export type { Script, Scripts, Step } from './fake.ts'

export { modelLabel } from './transcript.ts'
export type { Ask, EvalAgent, Model, RunRequest, RunStatus, ToolCall, Transcript } from './transcript.ts'
