import type { CaseResult, Report } from './run.ts'
import { modelLabel } from './transcript.ts'

export interface ReportOptions {
    /** ANSI colours. Off by default, so the output is easy to assert on. */
    colors?: boolean
    /** Longest case name before it is cut. */
    width?: number
}

/**
 * The report as a string: one line per case, and under a failed case the checks that failed with
 * what was expected and what happened.
 */
export function formatReport (report: Report, options: ReportOptions = {}): string {
    const paint = palette(options.colors ?? false)
    const width = options.width ?? 52
    const names = report.results.map(result => result.name.length)
    const column = Math.min(width, Math.max(0, ...names))
    const lines: string[] = ['', `openloops-evals · ${paint.bold(modelLabel(report.model))}`, '']

    for (const result of report.results) {
        lines.push(`  ${badge(result, paint)}  ${pad(cut(result.name, width), column)}  ${paint.dim(aside(result))}`)
        lines.push(...details(result, paint))
    }

    lines.push('', summary(report, paint), '')

    return lines.join('\n')
}

/** Prints the report, with colours when the terminal takes them. */
export function printReport (report: Report, options: ReportOptions = {}): void {
    const colors = options.colors ?? (Boolean(process.stdout.isTTY) && !process.env['NO_COLOR'])
    process.stdout.write(`${formatReport(report, { ...options, colors })}\n`)
}

function details (result: CaseResult, paint: Palette): string[] {
    if (result.outcome !== 'failed') return []

    const lines: string[] = []

    if (result.error) lines.push(`        ${paint.red('run failed')}  ${result.error}`)

    for (const check of result.checks) {
        if (check.ok) continue
        lines.push(`        ${check.label}`)
        if (check.expected) lines.push(`          ${paint.dim('expected')}  ${check.expected}`)
        if (check.actual) lines.push(`          ${paint.dim('actual  ')}  ${paint.red(check.actual)}`)
    }

    return lines
}

function badge (result: CaseResult, paint: Palette): string {
    if (result.outcome === 'passed') return paint.green('PASS')
    if (result.outcome === 'failed') return paint.red('FAIL')
    return paint.dim('SKIP')
}

function aside (result: CaseResult): string {
    if (result.outcome === 'skipped') return 'skipped'

    const calls = result.transcript?.calls.length ?? 0
    const asks = result.transcript?.asks.length ?? 0
    const parts = [calls === 1 ? '1 call' : `${calls} calls`]

    if (asks > 0) parts.push(asks === 1 ? '1 ask' : `${asks} asks`)
    parts.push(duration(result.ms))

    return parts.join(' · ')
}

function summary (report: Report, paint: Palette): string {
    const total = report.results.length
    const parts = [total === 1 ? '1 case' : `${total} cases`, `${report.passed} passed`]

    parts.push(report.failed > 0 ? paint.red(`${report.failed} failed`) : '0 failed')
    if (report.skipped > 0) parts.push(`${report.skipped} skipped`)
    parts.push(duration(report.ms))

    return parts.join(' · ')
}

function duration (ms: number): string {
    return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
}

function pad (text: string, width: number): string {
    return text.padEnd(width, ' ')
}

function cut (text: string, width: number): string {
    return text.length > width ? `${text.slice(0, width - 1)}…` : text
}

interface Palette {
    bold: (text: string) => string
    dim: (text: string) => string
    red: (text: string) => string
    green: (text: string) => string
}

function palette (colors: boolean): Palette {
    const wrap = (code: string) => (text: string) => (colors ? `\u001b[${code}m${text}\u001b[0m` : text)

    return { bold: wrap('1'), dim: wrap('2'), red: wrap('31'), green: wrap('32') }
}
