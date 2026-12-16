// Host-only account. Browser and Vite run outside the measured scope.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { appendFileSync, mkdtempSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { post, readFrames } from '../../../apps/server/src/runtime/__tests__/host-harness.testkit.ts'
import { observeReading } from './reading.mjs'
import { capture } from './capture.mjs'

const home = mkdtempSync(join(tmpdir(), 'f7a-replay-'))
const scope = 'f7a-' + process.pid + '-replay.scope'
const host = join(import.meta.dirname, 'replay-host.mjs')
console.log(home)
const child = spawn(
  'systemd-run',
  [
    '--user',
    '--scope',
    '--unit=' + scope,
    '--',
    'env',
    '-i',
    'HOME=' + home,
    'TMPDIR=' + home,
    'PATH=/usr/bin:/bin',
    'LANG=C.UTF-8',
    process.execPath,
    host,
  ],
  { cwd: home, stdio: ['pipe', 'pipe', 'inherit'] },
)
const exited = once(child, 'exit')
const streams = new AbortController()
let browser, server, sampler, db

async function observe({ url, instance, buildId }) {
  const root = fileURLToPath(new URL('../../../apps/desktop/', import.meta.url))
  const { preview } = createRequire(root + 'package.json')('vite')
  server = await preview({
    configFile: false,
    root,
    preview: { host: '127.0.0.1', port: 0, proxy: { '/api': url, '/healthz': url } },
  })
  browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    chromiumSandbox: true,
    env: { HOME: home, PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', TMPDIR: home },
  })
  const page = await browser.newPage({ viewport: { width: 1320, height: 880 } })
  page.setDefaultTimeout(10000)
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port)
  for (const base of [url, page.url()]) {
    const result = await fetch(new URL('/healthz', base))
    if (
      result.headers.get('x-workloom-instance') !== instance ||
      result.headers.get('x-workloom-build') !== buildId ||
      (await result.json()).status !== 'ok'
    )
      throw Error('Wrong Host identity')
  }
  db = new DatabaseSync(join(home, 'state-home/state/host-state.db'), { readOnly: true })
  console.log(buildId, db.prepare('PRAGMA user_version').get())
  const record = (event) =>
    appendFileSync(
      join(home, 'actions.jsonl'),
      JSON.stringify({ at: new Date().toISOString(), ...event }) + '\n',
    )
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname
    if (path.endsWith('/respond') || path.endsWith('/cancel')) record({ path, status: response.status() })
  })
  const readRuns = db.prepare(
    "SELECT thread_id,id,status,awaiting_request FROM runs WHERE thread_id IN ('A','B','C') ORDER BY thread_id",
  )
  const latest = {}
  const runIds = {}
  const snapshot = (name) => {
    record({ name, runs: readRuns.all(), latest })
  }
  const inspect = async (name) => {
    await page.screenshot({ path: join(home, name + '.png') })
    const text = (await page.locator('body').innerText()).match(
      /(?:A|B) update \d+|Approve offline review\?|Resume review[^\n]*/g,
    )
    record({ name, runs: readRuns.all(), latest, text })
  }
  const open = async (title) => {
    await page.getByText(title, { exact: true }).first().click()
    await page.mouse.move(660, 380)
    await delay(1100)
  }
  await page.getByText('Alpha-000', { exact: true }).first().waitFor()
  await delay(1500)
  sampler = capture({ scope, host }, 'history', (row) =>
    appendFileSync(join(home, 'host.jsonl'), JSON.stringify(row) + '\n'),
  )
  await observeReading(page, home, sampler, { buildId, instance })
  sampler.mark('transition')
  for (const threadId of ['A', 'B', 'C']) {
    const projectId = threadId === 'B' ? 'Beta' : 'Alpha'
    const result = await post(url, '/api/threads/launch', {
      threadId,
      commandId: 'start-' + threadId,
      prompt: 'Offline ' + threadId,
      policy: { runtimeMode: 'auto' },
      selection: { instanceId: 'codex', model: 'test' },
      binding:
        threadId === 'C'
          ? { projectId: null, worktreeId: null }
          : { projectId, worktreeId: projectId + '-slot' },
    })
    runIds[threadId] = result.receipt.runId
  }
  record({ name: 'launch', runIds })
  const channels = ['A', 'B']
  const terminal = new Set()
  const updates = { A: 0, B: 0 }
  let failure
  async function follow(id) {
    const next = await readFrames(url + '/api/threads/' + id + '/stream', streams.signal)
    for (;;) {
      const frame = await next()
      if (frame.type === 'live.terminal') {
        if (frame.runId !== runIds[id] || frame.threadId !== id) throw Error('Wrong terminal: ' + id)
        terminal.add(id)
        record({ name: frame.type, threadId: id, runId: frame.runId })
        return
      }
      if (frame.type !== 'live.message') continue
      const seq = Number(frame.message.text.match(/^([AB]) update (\d+)\n/)?.[2])
      if (
        frame.threadId !== id ||
        frame.runId !== runIds[id] ||
        !frame.message.text.startsWith(id + ' ') ||
        !seq ||
        (latest[id] && seq !== latest[id].seq + 1)
      )
        throw Error('Invalid stream: ' + id)
      updates[id]++
      latest[id] = { runId: frame.runId, seq, at: new Date().toISOString() }
      record({ name: frame.type, threadId: id, ...latest[id] })
    }
  }
  const readers = channels.map((id) =>
    follow(id).catch((error) => {
      failure = error
    }),
  )
  function pending() {
    const runs = readRuns.all()
    return (
      runs.length === 3 &&
      runs.every(
        (r) =>
          r.id === runIds[r.thread_id] &&
          r.status === 'running' &&
          r.awaiting_request === Number(r.thread_id === 'C'),
      )
    )
  }
  const readyBy = Date.now() + 10000
  while (!pending()) {
    if (Date.now() > readyBy) throw Error('No simultaneous A/B with pending C')
    await delay(100)
  }
  snapshot('window-start')
  const start = Date.now()
  const fresh = () => channels.every((id) => latest[id] && Date.now() - Date.parse(latest[id].at) < 1500)
  const base = { ...updates }
  for (;;) {
    if (failure) throw failure
    if (!pending() || Date.now() > start + 4000) throw Error('No continuous A/B output with pending C')
    if (fresh() && channels.every((id) => updates[id] - base[id] >= 2)) break
    await delay(100)
  }
  function requireActive() {
    if (failure) throw failure
    if (!pending() || !fresh()) throw Error('Lost concurrent window')
  }
  snapshot('active-start')
  sampler.mark('active')
  await open('Offline B')
  await inspect('stream')
  const activeUntil = performance.now() + 30000
  while (performance.now() < activeUntil) {
    requireActive()
    snapshot('concurrent')
    await delay(1000)
  }
  await open('Offline C')
  await inspect('request')
  requireActive()
  sampler.mark('transition')
  await page.getByRole('button', { name: 'Allow once', exact: true }).click()
  await delay(500)
  await inspect('answered')
  await open('Offline A')
  await inspect('before-stop')
  snapshot('stop-click')
  await page.getByRole('button', { name: 'Stop run', exact: true }).click()
  snapshot('stop-dispatched')
  await delay(600)
  await inspect('stopped')
  const cancel = await fetch(url + '/api/threads/C/runs/' + runIds.C + '/cancel', { method: 'POST' })
  record({ name: 'end-C', runId: runIds.C, status: cancel.status })
  await open('Offline B')
  await inspect('after-stop')
  sampler.mark('peak')
  const running = db.prepare("SELECT count(*) AS n FROM runs WHERE status IN ('queued','running')")
  const deadline = Date.now() + 15000
  while (running.get().n) {
    if (Date.now() > deadline) throw Error('Tasks still active')
    await delay(200)
  }
  while (!failure && terminal.size !== channels.length) {
    if (Date.now() > deadline) throw Error('Missing terminal frame')
    await delay(100)
  }
  if (failure) throw failure
  await Promise.all(readers)
  await inspect('terminal')
  sampler.mark('rest')
  await delay(31000)
  sampler.mark('transition')
  await page.reload()
  await delay(2500)
  await open('Offline B')
  await inspect('reopen')
}

try {
  const lines = createInterface({ input: child.stdout })
  let ready
  for await (const line of lines) {
    if (line.startsWith('{"url":')) {
      ready = JSON.parse(line)
      break
    }
  }
  if (!ready) throw Error('Host did not start')
  await observe(ready)
} finally {
  streams.abort()
  sampler?.finish()
  db?.close()
  child.stdin.end()
  await browser?.close()
  await server?.close()
  await exited
}
