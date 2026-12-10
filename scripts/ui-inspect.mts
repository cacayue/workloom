import { inspectLive } from './ui-inspect-live.mts'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'
import { readPageState } from './ui-inspect-state.mts'
import type { AddressInfo } from 'node:net'
import type { Page, Browser, Request } from 'playwright-core'
declare global { interface Window { __STORYBOOK_PREVIEW__?: { currentRender?: { phase: string } }; __STORYBOOK_ADDONS_CHANNEL__: { emit(event: string, data: unknown): void }; workbenchFixture?: { requests: unknown[] } } }
import { chromium } from 'playwright-core'

const { values: opts } = parseArgs({ options: {
  mode: { type: 'string' }, help: { type: 'boolean' }, 'host-version': { type: 'string' },
  story: { type: 'string' }, stories: { type: 'string' }, locale: { type: 'string' }, url: { type: 'string' }, 'base-url': { type: 'string' },
  theme: { type: 'string', default: 'both' }, viewport: { type: 'string', default: '1440x900' },
  out: { type: 'string', default: '.local/ui-inspect' }, snap: { type: 'boolean' },
  tree: { type: 'boolean' }, script: { type: 'string' },
} })
if (opts.help) {
  console.log('真实 Host 长对话取证：--mode live-thread --url <隔离项目本机地址> --host-version <dist/build-id 或开发 Host 启动日志标识>；按终端提示操作。Story 观测：--story <id> --snap')
  process.exit(0)
}
if (opts.mode !== undefined) {
  if (opts.mode !== 'live-thread' || !opts.url) throw Error('live-thread 需要 --url')
  const url = new URL(opts.url)
  if (!['http:', 'https:'].includes(url.protocol) || !['localhost','127.0.0.1'].includes(url.hostname)) throw Error('仅允许本机 Host')
  const chrome = [process.env.CHROME_PATH, chromium.executablePath(), '/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p && existsSync(p))
  await inspectLive(url,opts.out,chrome,opts['host-version'])
  process.exit(process.exitCode ?? 0)
}
if (opts.url === '' || [opts.story, opts.stories, opts.url].filter(v => v !== undefined).length !== 1 || (opts.url && opts['base-url'])) {
  throw new Error('指定 --story <id>、--stories <id1,id2,...> 或 --url <url> 之一')
}
if (!opts.snap && !opts.tree && !opts.script) throw new Error('选择 --snap、--tree 或 --script <file-or-json>')
const stories = opts.url ? [null] : opts.stories !== undefined ? opts.stories.split(',') : [opts.story!]
if (!opts.url && stories.some(id => !/^[a-z0-9_-]+$/i.test(id!))) throw new Error('Story ID 须来自 Storybook index.json')
if (opts.locale !== undefined && !['both', 'zh-Hans', 'en'].includes(opts.locale)) throw new Error('--locale zh-Hans|en|both')
const locales = opts.locale === 'both' ? ['zh-Hans', 'en'] : [opts.locale ?? (opts.url ? null : 'zh-Hans')]
if (!['both', 'dark', 'light'].includes(opts.theme)) throw new Error('--theme dark|light|both')
const themes = opts.theme === 'both' ? ['dark', 'light'] : [opts.theme]
const viewports = opts.viewport.split(',').map(value => {
  if (!/^[1-9]\d*x[1-9]\d*$/.test(value)) throw new Error('--viewport 1440x900,400x900')
  const [width, height] = value.split('x').map(Number)
  return { width: width!, height: height! }
})
const steps = !opts.script ? [] : JSON.parse(opts.script.trimStart().startsWith('[') ? opts.script : await readFile(opts.script, 'utf8'))
const required: Record<string, string[]> = { click: ['selector'], focus: ['selector'], press: ['key'], waitText: ['text'], type: ['selector', 'text'],
  select: ['selector', 'value'], setLocale: ['locale'], reload: [] }
if (!Array.isArray(steps) || steps.some(s => !s || !Object.hasOwn(required, s.action) ||
  required[s.action]!.some((key) => typeof s[key] !== 'string' || (!s[key] && key !== 'text' && key !== 'value')) ||
  (s.action === 'type' && s.clear !== undefined && typeof s.clear !== 'boolean') ||
  (s.action === 'setLocale' && !['zh-Hans', 'en'].includes(s.locale)))) throw new Error('无效观测动作或参数：' + JSON.stringify(steps))

const loopback = (url: URL) => ['127.0.0.1', 'localhost'].includes(url.hostname)
const localHttp = (url: URL) => ['http:', 'https:'].includes(url.protocol) && loopback(url)
const allowed = (url: URL) => localHttp(url) || ['data:', 'blob:'].includes(url.protocol)
const supplied = opts.url || opts['base-url']
if (supplied && !localHttp(new URL(supplied))) throw new Error('仅允许 localhost 或 127.0.0.1 的 HTTP(S) 地址')

async function hostStorybook() {
  const output = resolve('apps/desktop/storybook-static')
  if (!existsSync(join(output, 'iframe.html'))) throw new Error('请先运行 pnpm storybook:build')
  const root = await realpath(output)
  const mime: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
    '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' }
  const server = createServer(async (req, res) => {
    try {
      if (req.headers.host !== `127.0.0.1:${(server!.address() as AddressInfo).port}`) { res.writeHead(403).end(); return }
      const pathname = decodeURIComponent(new URL(req.url!, 'http://localhost').pathname)
      const file = await realpath(join(root, pathname))
      if (!file.startsWith(root + sep)) throw new Error('outside static root')
      const data = await readFile(file)
      res.writeHead(200, { 'content-type': mime[extname(file)] ?? 'application/octet-stream' }).end(data)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise<void>((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
  return server
}

async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
  })
}

async function storyReady(page: Page) {
  await page.waitForFunction(() => ['finished', 'errored'].includes(window.__STORYBOOK_PREVIEW__?.currentRender?.phase ?? '') ||
    document.body.matches('.sb-show-errordisplay,.sb-show-nopreview'))
  if (!await page.evaluate(() => document.body.classList.contains('sb-show-main') &&
    window.__STORYBOOK_PREVIEW__?.currentRender?.phase === 'finished')) throw new Error('Story 未能渲染，请核对 ID 和页面错误')
}

async function setLocale(page: Page, story: string | null, locale: string) {
  if (story) {
    await page.evaluate((language) => {
      const url = new URL(location.href)
      url.searchParams.set('globals', url.searchParams.get('globals')!.replace(/locale:[^;]+/, 'locale:' + language))
      history.replaceState(history.state, '', url)
      window.__STORYBOOK_ADDONS_CHANNEL__.emit('updateGlobals', { globals: { locale: language } })
    }, locale)
    await storyReady(page)
  } else {
    const select = page.locator('#ui-language')
    const opened = !await select.isVisible()
    if (opened) await page.locator('#workbench-settings-trigger').click()
    await select.selectOption(locale)
    if (opened) await page.keyboard.press('Escape')
  }
  await page.waitForFunction((value) => document.documentElement.lang === value, locale)
}

async function observe(browser: Browser, target: URL, viewport: typeof viewports[number], theme: "light" | "dark", story: string | null, locale: string | null) {
  const context = await browser.newContext({ viewport, colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block' })
  const file = `${story ?? 'page'}-${theme}${opts.locale ? '-' + locale : ''}-${viewport.width}x${viewport.height}`
  const stem = join(out, file)
  const blocked = new Set<string>()
  const report: Partial<ReturnType<typeof readPageState>> & {url: string; story: typeof story; viewport: typeof viewport; requestedTheme: string; requestedLocale: typeof locale; consoleErrors: string[]; pageErrors: string[]; steps: unknown[]; tree?: string; inspectionError?: string; blockedExternalUrls?: string[]} = { url: target.href, story, viewport, requestedTheme: theme, requestedLocale: locale, consoleErrors: [], pageErrors: [], steps: [] }
  try {
    await context.route('**/*', route => {
      const url = new URL(route.request().url())
      if (allowed(url)) return route.continue()
      blocked.add(url.href)
      return route.abort('blockedbyclient')
    })
    context.on('requestfailed', request => {
      const url = new URL(request.url())
      if (!allowed(url)) blocked.add(url.href)
    })
    await context.routeWebSocket(/.*/, ws => {
      if (loopback(new URL(ws.url()))) ws.connectToServer()
      else { blocked.add(ws.url()); ws.close() }
    })
    if (opts.url) await context.addInitScript(({ origin, theme, locale }) => {
      if (location.origin !== origin || sessionStorage.getItem('ui-inspect:initialized')) return
      sessionStorage.setItem('ui-inspect:initialized', '1')
      localStorage.setItem('workloom-theme', theme)
      if (locale) localStorage.setItem('workloom:locale-preference', locale)
    }, { origin: target.origin, theme, locale })
    const page = await context.newPage()
    const requests: unknown[] = []
    const network = new Map<Request, {status: number | null}>()
    let fixtureOffset = 0
    page.on('request', req => {
      const url = new URL(req.url())
      if (url.origin !== target.origin) return
      let payload = req.postData()
      if (payload !== null && req.headers()['content-type']?.includes('json')) {
        try { payload = JSON.parse(payload) } catch { /* Keep malformed payloads verbatim. */ }
      }
      const entry = { method: req.method(), path: url.pathname + url.search, status: null, payload }
      requests.push(entry)
      network.set(req, entry)
    })
    page.on('response', res => { const entry = network.get(res.request()); if (entry) entry.status = res.status() })
    async function collectRequests() {
      const delta = await page.evaluate(offset => window.workbenchFixture?.requests.slice(offset) ?? [], fixtureOffset)
      fixtureOffset += delta.length
      requests.push(...delta)
    }
    page.setDefaultTimeout(10_000)
    page.on('console', msg => { if (msg.type() === 'error') report.consoleErrors.push(msg.text()) })
    page.on('pageerror', error => report.pageErrors.push(error.message))
    const response = await page.goto(target.href, { waitUntil: 'load' })
    if (!response?.ok()) throw new Error(`页面响应 HTTP ${response?.status()}`)
    if (story) await storyReady(page)
    await settle(page)
    await collectRequests()
    for (const step of steps) {
      const from = requests.length
      switch (step.action) {
        case 'click': await page.locator(step.selector).click(); break
        case 'type': {
          const field = page.locator(step.selector)
          if (step.clear) await field.fill('')
          await field.pressSequentially(step.text)
          break
        }
        case 'select': {
          const control = page.locator(step.selector)
          if (await control.evaluate(el => el instanceof HTMLSelectElement)) await control.selectOption(step.value)
          else {
            await control.click()
            const list = page.getByRole('listbox')
            await list.getByRole('option', { name: step.value, exact: true }).click()
          }
          break
        }
        case 'setLocale': await setLocale(page, story, step.locale); break
        case 'reload': {
          if (new URL(page.url()).origin !== target.origin) throw new Error('Cannot reload a different origin')
          const response = await page.reload()
          if (!response?.ok() || new URL(page.url()).origin !== target.origin) throw new Error('Same-origin reload failed')
          fixtureOffset = 0
          if (story) await storyReady(page)
          break
        }
        case 'focus': await page.locator(step.selector).focus(); break
        case 'press': await page.keyboard.press(step.key); break
        case 'waitText': await page.getByText(step.text, { exact: false }).first().waitFor({ state: 'visible' }); break
      }
      await settle(page)
      await collectRequests()
      report.steps.push({ ...step, requestsDelta: requests.slice(from), ...await page.evaluate(readPageState), tree: await page.locator('body').ariaSnapshot() })
    }
    Object.assign(report, await page.evaluate(readPageState), { requests })
    if (opts.tree) report.tree = await page.locator('body').ariaSnapshot()
    if (opts.snap) await page.screenshot({ path: stem + '.png' })
  } catch (error) {
    report.inspectionError = (error as Error).message
    process.exitCode = 1
  } finally {
    report.blockedExternalUrls = [...blocked]
    await context.close()
    await writeFile(stem + '.json', JSON.stringify(report, null, 2) + '\n')
    console.log(stem + '.json', JSON.stringify({ overflowX: report.overflowX, consoleErrors: report.consoleErrors,
      pageErrors: report.pageErrors, blockedExternalUrls: report.blockedExternalUrls, inspectionError: report.inspectionError }))
  }
  return { file: file + '.json', ...(opts.snap && !report.inspectionError && { screenshot: file + '.png' }), story, theme, locale, viewport,
    observedTheme: report.theme, observedLocale: report.locale, inspectionError: report.inspectionError, consoleErrors: report.consoleErrors,
    pageErrors: report.pageErrors, blockedExternalUrls: report.blockedExternalUrls, overflowX: report.overflowX,
    cjk: report.cjk, truncated: report.truncated, wrapped: report.wrapped }
}

await mkdir(opts.out, { recursive: true })
const out = await mkdtemp(join(opts.out, 'run-'))
console.log('本轮取证目录:',out)
const server = supplied ? null : await hostStorybook()
let browser
try {
  const executablePath = [process.env.CHROME_PATH, chromium.executablePath(), '/usr/bin/google-chrome',
    '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(path => path && existsSync(path))
  if (!executablePath) throw new Error('找不到本机 Chromium / Chrome；请设置 CHROME_PATH')
  // Chromium handles redirect hops without invoking the Playwright route again. Fail closed at the proxy too.
  browser = await chromium.launch({ executablePath, chromiumSandbox: true, args: [
    '--proxy-server=http://127.0.0.1:0', '--proxy-bypass-list=<-loopback>;localhost;127.0.0.1',
  ] })
  const results = []
  for (const story of stories) for (const theme of themes) for (const locale of locales) {
    const target = opts.url ? new URL(opts.url) : new URL('iframe.html', (supplied ?? `http://127.0.0.1:${(server!.address() as AddressInfo).port}`).replace(/\/?$/, '/'))
    if (story) {
      target.searchParams.set('id', story)
      target.searchParams.set('globals', `theme:${theme};locale:${locale}`)
    }
    for (const viewport of viewports) results.push(await observe(browser, target, viewport, theme as "light" | "dark", story, locale))
  }
  if (opts.stories) await writeFile(join(out, 'summary.json'), JSON.stringify({ results }, null, 2) + '\n')
} finally {
  await browser?.close()
  server?.close()
}
