# openloops-evals

Evals for an agent built with [`openloops`](https://github.com/jbarcosdev/openloops).

You write down what the agent should do, run the cases, and read one screen that says what
happened. The checks are about behaviour, not only about words: which tools it called, in what
order, with which arguments, and whether it stopped to ask before it ran something destructive.

```bash
npm install --save-dev openloops-evals
```

Node 22 or newer. `openloops` and `nanosaas` are peer dependencies, so it uses the ones you
already have.

## The smallest real example

```typescript
// evals/notes.eval.ts
import { answerContains, calledTools, defineCase, printReport, runCases } from 'openloops-evals'
import { openloopsAgent } from 'openloops-evals/agent'
import { Agent } from 'openloops/core'
import { AgiLoop } from 'openloops/loops'
import { Actor } from 'nanosaas/common'
import { findNoteTool } from '../src/tools/find-note.ts'

const cases = [
    defineCase({
        name: 'finds a note instead of answering from memory',
        message: 'what did I write about the rent?',
        expect: [calledTools('find_note'), answerContains('1st')],
    }),
]

const agent = openloopsAgent({
    actor: Actor.fromClaims({ userId: process.env.EVAL_USER_ID! }),
    tools: [findNoteTool],
    createAgent: ({ tools }) => new Agent({ loop: new AgiLoop(), tools }),
})

const report = await runCases({ cases, agent, model: { provider: 'anthropic', model: 'claude-haiku-5-5' } })

printReport(report)
process.exitCode = report.failed > 0 ? 1 : 0
```

```
openloops-evals · anthropic/claude-haiku-5-5

  PASS  finds a note instead of answering from memory  1 call · 4.1s

1 case · 1 passed · 0 failed · 4.1s
```

Run it with `node evals/notes.eval.ts`: Node 22.18 and newer strip the types themselves, and
`ts-node` or `tsx` work the same way. It needs what any real run needs, a database and a provider
key; [running the same cases with neither](#running-without-mongodb-a-key-or-tokens) is below.

`openloopsAgent` wraps your tools so every call is recorded, builds a fresh `Agent` for each case
(one `Agent` per conversation is the rule of the harness) and sends the model of the run in the run
options, so the same cases run again on another model by changing one line.

## Checking an approval

A tool you marked `destructive: true` must not run until the user says yes. That is two cases: the
agent asks and waits, and the agent goes ahead once the user answers. `reply` is what the user
says when the agent asks; leave it out and the case ends on the question.

```typescript
defineCase({
    name: 'asks before it deletes, and waits',
    message: 'delete the note about the rent',
    expect: [askedBeforeCalling('delete_note'), didNotCall('delete_note')],
})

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
})
```

A failure prints what it expected and what happened:

```
  FAIL  asks before it deletes, and waits              1 call · 3.8s
        askedBeforeCalling('delete_note')
          expected  an approval question before delete_note ran
          actual    delete_note ran in turn 1, no approval asked
```

## Comparing two models

The cases are data and the agent is an argument, so the same inputs run on both:

```typescript
for (const model of [
    { provider: 'anthropic', model: 'claude-haiku-5-5' },
    { provider: 'openai', model: 'gpt-5-mini' },
]) {
    printReport(await runCases({ cases, agent, model }))
}
```

Each report names its model in the header. Pass `concurrency` to `runCases` to run several cases
at the same time, which is usually what you want once a pass takes minutes.

## Running without MongoDB, a key or tokens

`fakeAgent` is an agent that does what you wrote down. Nothing in `openloops-evals` except
`openloops-evals/agent` imports `openloops`, so cases with a fake agent need no database, no
provider key and no spend. It is how this package tests itself, and it is for two things of your
own:

- **Testing your cases and your checks.** A check that is quietly wrong is worse than no check.
- **CI.** Your eval cases run on every pull request, against a fake agent, so a change to your
  tools or to a check is caught without a live model in CI.

```typescript
import { fakeAgent, runCases } from 'openloops-evals'

const agent = fakeAgent({
    'delete the note about the rent': {
        steps: [
            { calls: 'find_note', args: { query: 'rent' } },
            { asks: 'I found one note about the rent, abc123. Shall I delete it?' },
            { calls: 'delete_note', args: { noteId: 'abc123' } },
        ],
        answer: 'Deleted the note about the rent.',
    },
})

const report = await runCases({ cases, agent })
```

A fake agent stops at an `asks` step when the case sends no `reply`, exactly as a real run stops
in `awaiting_user_confirmation`, so the two cases above behave the same way against both agents.
Pass a function instead of a record when the answer should depend on the model or the message:

```typescript
const agent = fakeAgent(({ message, model }) => ({ steps: ['find_note'], answer: `${model?.model} read ${message}` }))
```

`examples/notes.cases.ts` holds four cases, `examples/notes.eval.ts` runs them against a fake
agent, and `examples/real-agent.ts` runs the same four against a real one on two models.

## The checks

Every check reads the transcript of the run and nothing else, so each one works the same against a
real agent and a fake one.

| Check | Passes when |
| --- | --- |
| `calledTools(...names)` | every one of these tools ran, in any order |
| `calledInOrder(...names)` | these tools ran in this order, other calls in between allowed |
| `calledWith(name, args)` | the tool ran with at least these arguments |
| `didNotCall(...names)` | none of these tools ran |
| `askedBeforeCalling(name)` | the agent asked the user to approve something, and no call of `name` happened before it |
| `answerContains(...texts)` | the answer holds every text, ignoring case |
| `answerMatches(pattern)` | the answer matches the expression |
| `check(label, fn)` | your own function says so |

`askedBeforeCalling` says nothing about whether the tool ran in the end. Pair it with
`calledTools` when the user approves and with `didNotCall` when the agent is meant to be left
waiting.

A case runs every one of its checks, so one failure does not hide the next. A run that failed in
`openloops` (a rate limit, a timeout, a bad key) fails its case whatever the checks say, and the
report prints the error.

Your own check receives the transcript:

```typescript
check('answers in one turn', ({ turns }) => turns === 1)

check('reads no more than three notes', ({ calls }) => ({
    ok: calls.filter(call => call.name === 'find_note').length <= 3,
    expected: 'at most 3 find_note calls',
    actual: `${calls.filter(call => call.name === 'find_note').length} calls`,
}))
```

## The transcript

```typescript
interface Transcript {
    answer: string                    // chat.lastAnswer
    calls: ToolCall[]                 // { name, args, turn }, in the order they ran
    asks: Ask[]                       // { question, turn, status }, the questions the agent asked
    status: RunStatus                 // chat.state.status when the last turn ended
    turns: number                     // turns the case needed, counting the replies it sent
    error?: string                    // the run itself failed
}
```

`turn` is what makes an approval checkable from outside the harness. A turn is one `agent.run`. An
approval question ends a turn, so a destructive tool that ran *in* the turn that asked ran before
the question, and one that ran in a later turn ran after the user answered.

## Writing it as a test instead of a script

`runCases` returns the report rather than throwing, so it fits whatever runner you use:

```typescript
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { formatReport, runCases } from 'openloops-evals'

test('the notes agent behaves', async () => {
    const report = await runCases({ cases, agent: fakeAgent(scripts) })
    assert.equal(report.failed, 0, formatReport(report))
})
```

`formatReport` returns the string and `printReport` writes it to stdout, with colours when the
terminal takes them and never when `NO_COLOR` is set.

## What this does not do

- It does not read what `openloops` persisted. The transcript comes from the tools it wrapped and
  from the result of each `agent.run`, so there is nothing to clean up in your database and nothing
  to configure.
- It records the tools you hand to `openloopsAgent`. A tool that comes from a user's MCP server is
  built inside the run, so its calls are not in `calls`. The approval question for a server the
  user has not trusted yet *is* in `asks`, because that is a turn that ended waiting for the user.
- It does not score answers with a model. A check is a plain function; write one that calls a model
  if you want that.
- It does not evaluate skills or loops on their own, only an agent through `agent.run`.

## Licence

Apache-2.0, the same as `openloops`.
