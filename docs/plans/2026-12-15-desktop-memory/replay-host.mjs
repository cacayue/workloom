// Real source Host, synthetic Provider events. Launched only by replay.mjs inside a fresh HOME.
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { createHostProgram } from '../../../apps/server/src/host-program.ts'
import { runtimePaths } from '../../../apps/server/src/shared/runtime-paths.ts'
import { fakeProvider } from '../../../apps/server/src/runtime/__tests__/fake-provider.testkit.ts'
import { populate } from './history.mjs'
import { fileURLToPath } from 'node:url'

const { Effect, Queue, Deferred } = createRequire(new URL('../../../apps/server/package.json', import.meta.url))(
  'effect',
)
if (process.cwd() !== process.env.HOME || !process.cwd().split('/').at(-1).startsWith('f7a-replay-'))
  throw Error('Start with replay.mjs')
const paths = runtimePaths({ WORKLOOM_HOME: join(process.cwd(), 'state-home') })
const migrations = fileURLToPath(new URL('../../../apps/server/drizzle/', import.meta.url))
await populate(paths.dbPath, process.cwd(), migrations)
const provider = fakeProvider()
// Each live thread needs its own subscription: the testkit's event queue is single-consumer.
provider.adapter.openSession = (options) =>
  Effect.gen(function* () {
    const peer = fakeProvider()
    yield* Deferred.succeed(peer.gate, undefined)
    const session = yield* peer.adapter.openSession(options)
    let timer
    yield* Effect.addFinalizer(() => Effect.sync(() => clearInterval(timer)))
    return {
      ...session,
      startTurn: (input) =>
        Effect.gen(function* () {
          const providerTurnId = yield* session.startTurn(input)
          const event = (data) =>
            Effect.runSync(
              Queue.offer(peer.events, {
                ...input,
                providerSessionId: 'session',
                providerTurnId,
                at: new Date().toISOString(),
                ...data,
              }),
            )
          let count = 0
          timer = setInterval(() => {
            count++
            if (input.threadId === 'C') {
              clearInterval(timer)
              event({
                type: 'runtime_request.updated',
                scope: 'turn',
                request: {
                  id: 'review',
                  kind: 'approval',
                  status: 'pending',
                  providerSessionId: 'session',
                  providerTurnId,
                  prompt: 'Approve offline review?',
                  allowedDecisions: ['accept', 'decline'],
                },
              })
              return
            }
            const text = input.threadId + ' update ' + count + '\n\n' + 'Local replay. '.repeat(count)
            event({
              type: 'message.updated',
              message: { messageId: 'answer', role: 'assistant', text, providerTurnId },
            })
            if (count === 48) {
              clearInterval(timer)
              event({ type: 'turn.terminal', status: 'completed' })
            }
          }, 500)
          return providerTurnId
        }),
      interruptTurn: (input) => {
        clearInterval(timer)
        return session.interruptTurn(input)
      },
    }
  })

await Effect.runPromise(
  Effect.scoped(
    Effect.gen(function* () {
      const { url, instance, buildId } = yield* createHostProgram(paths, 0, provider.driver)
      console.log(JSON.stringify({ url, instance, buildId }))
      yield* Effect.promise(() => new Promise((resolve) => process.stdin.resume().once('end', resolve)))
    }),
  ),
)
