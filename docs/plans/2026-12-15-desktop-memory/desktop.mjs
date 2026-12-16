// 4A diagnostic: screenshots and readback only. No model calls or UI assertions.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import { capture } from './capture.mjs'
import { populate } from './history.mjs'

const desktop = realpathSync(process.argv[2])
const home = mkdtempSync(join(tmpdir(), 'f7a-desktop-'))
console.log(home)
const runtime = join(home, 'runtime')
mkdirSync(runtime, { mode: 0o700 })
const file = join(home, '.workloom/state/host-state.db')
const expected = readFileSync(join(dirname(desktop), 'resources/host/build-id'), 'utf8').trim()

async function run(phase) {
  const scope = 'f7a-' + process.pid + '-' + phase + '.scope'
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
      'XDG_RUNTIME_DIR=' + runtime,
      'PATH=/usr/bin:/bin',
      'SHELL=/bin/sh',
      'LANG=C.UTF-8',
      'DISPLAY=' + process.env.DISPLAY,
      'XAUTHORITY=' + process.env.XAUTHORITY,
      desktop,
      '--remote-debugging-port=0',
    ],
    { cwd: home },
  )
  const exited = once(child, 'exit')
  let log = ''
  const observe = (data) => {
    log += data
  }
  child.stderr.on('data', observe)
  child.stdout.on('data', observe)
  let browser, sampler
  try {
    const start = performance.now()
    while (!log.includes('DevTools listening on ws://127.0.0.1:')) {
      if (child.exitCode !== null || child.signalCode || performance.now() - start > 15000)
        throw Error('No desktop endpoint: ' + log.slice(0, 600))
      await delay(100)
    }
    const port = log.match(/ws:\/\/127\.0\.0\.1:(\d+)/)[1]
    while (
      !(await fetch('http://127.0.0.1:' + port + '/json/list').then((r) => r.json())).some(
        (t) => t.url === 'workloom://app/',
      )
    ) {
      if (performance.now() - start > 15000) throw Error('No Workloom page')
      await delay(100)
    }
    browser = await chromium.connectOverCDP(log.match(/ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\w-]+/)[0])
    const page = browser
      .contexts()
      .flatMap((ctx) => ctx.pages())
      .find((p) => p.url().startsWith('workloom://app/'))
    page.setDefaultTimeout(8000)
    await page.waitForURL('workloom://app/**')
    const info = await page.evaluate(async () => {
      const res = await fetch('/healthz')
      return {
        build: res.headers.get('x-workloom-build'),
        instance: res.headers.get('x-workloom-instance'),
        status: (await res.json()).status,
        viewport: [innerWidth, innerHeight, devicePixelRatio],
      }
    })
    if (!info.instance || info.status !== 'ok' || info.build !== expected || !log.includes(info.instance))
      throw Error('Wrong Host identity')
    const db = new DatabaseSync(file, { readOnly: true })
    console.log(
      phase,
      info,
      db.prepare('PRAGMA user_version').get(),
      db.prepare('SELECT count(*) threads FROM threads').get(),
    )
    db.close()
    const snap = async (name) => {
      await page.screenshot({ path: join(home, name + '.png') })
      console.log(
        name,
        await page.evaluate(() => ({
          draft: document.querySelector('[contenteditable=true]')?.innerText,
          visible: [...document.querySelectorAll('p')]
            .filter((p) => p.getBoundingClientRect().top > 70 && p.getBoundingClientRect().top < 710)
            .map((p) => [p.innerText.slice(0, 16), Math.round(p.getBoundingClientRect().top)])
            .slice(0, 6),
        })),
      )
    }
    await delay(5000)
    sampler = capture({ scope, desktop }, phase, (row) => {
      appendFileSync(join(home, phase + '.jsonl'), JSON.stringify(row) + '\n')
      if (row.errors?.length || row.report) console.log(row.errors ?? row.report)
    })
    await snap(phase)
    if (phase === 'history') {
      const open = async (id) => {
        await page.getByText(id, { exact: true }).first().click()
        await page.mouse.move(660, 380)
        await delay(900)
      }
      await open('Alpha-000')
      await snap('long')
      await page.locator('[contenteditable=true]').first().fill('Resume review at line 77')
      await page.mouse.move(660, 380)
      await page.mouse.wheel(0, -1700)
      await delay(800)
      await snap('before')
      sampler.mark('peak')
      await open('Beta-000')
      await snap('other')
      for (let i = 1; i <= 12; i++) await open('Alpha-' + String(i).padStart(3, '0'))
      await open('Alpha-000')
      await delay(2000)
      await snap('return')
      sampler.mark('rest')
    }
    await delay(11000)
  } finally {
    sampler?.finish()
    await browser?.close()
    if (child.exitCode === null && !child.signalCode) child.kill('SIGTERM')
    await exited
  }
}

await run('blank')
await populate(file, home, join(dirname(desktop), 'resources/host/drizzle'))
await run('history')
