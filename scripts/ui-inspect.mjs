import { existsSync } from 'node:fs'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'

const { values: opts } = parseArgs({ options: {
  story: { type: 'string' }, url: { type: 'string' }, 'base-url': { type: 'string' },
  theme: { type: 'string', default: 'both' }, viewport: { type: 'string', default: '1440x900' },
  out: { type: 'string', default: '.local/ui-inspect' }, snap: { type: 'boolean' },
  tree: { type: 'boolean' }, script: { type: 'string' },
} })
if (Boolean(opts.story) === Boolean(opts.url) || (opts.url && opts['base-url'])) {
  throw new Error('指定 --story <id> [--base-url <url>] 或 --url <url>')
}
if (!opts.snap && !opts.tree && !opts.script) throw new Error('选择 --snap、--tree 或 --script <file-or-json>')
if (opts.story && !/^[a-z0-9_-]+$/i.test(opts.story)) throw new Error('Story ID 须来自 Storybook index.json')
if (!['both', 'dark', 'light'].includes(opts.theme)) throw new Error('--theme dark|light|both')
const themes = opts.theme === 'both' ? ['dark', 'light'] : [opts.theme]
const viewports = opts.viewport.split(',').map(value => {
  if (!/^[1-9]\d*x[1-9]\d*$/.test(value)) throw new Error('--viewport 1440x900,400x900')
  const [width, height] = value.split('x').map(Number)
  return { width, height }
})
const steps = !opts.script ? [] : JSON.parse(opts.script.trimStart().startsWith('[') ? opts.script : await readFile(opts.script, 'utf8'))
const fields = { click: 'selector', focus: 'selector', press: 'key', waitText: 'text' }
if (!Array.isArray(steps) || steps.some(s => !s || !Object.hasOwn(fields, s.action) || typeof s[fields[s.action]] !== 'string' || !s[fields[s.action]])) {
  throw new Error('脚本应为数组：click/focus 指定 selector，press 指定 key，waitText 指定 text')
}

const loopback = url => ['127.0.0.1', 'localhost'].includes(url.hostname)
const localHttp = url => ['http:', 'https:'].includes(url.protocol) && loopback(url)
const allowed = url => localHttp(url) || ['data:', 'blob:'].includes(url.protocol)
const supplied = opts.url || opts['base-url']
if (supplied && !localHttp(new URL(supplied))) throw new Error('仅允许 localhost 或 127.0.0.1 的 HTTP(S) 地址')

async function hostStorybook() {
  const root = resolve('apps/desktop/storybook-static')
  if (!existsSync(join(root, 'iframe.html'))) throw new Error('请先运行 pnpm storybook:build')
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
    '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' }
  const server = createServer(async (req, res) => {
    try {
      if (req.headers.host !== `127.0.0.1:${server.address().port}`) { res.writeHead(403).end(); return }
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
      const file = await realpath(join(root, pathname))
      if (!file.startsWith(root + sep)) throw new Error('outside static root')
      const data = await readFile(file)
      res.writeHead(200, { 'content-type': mime[extname(file)] ?? 'application/octet-stream' }).end(data)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
  return server
}

async function settle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
  })
}

async function state(page) {
  return page.evaluate(() => {
    const el = document.activeElement
    const root = document.documentElement
    return {
      theme: root.dataset.theme ?? null, overflowX: root.scrollWidth > root.clientWidth,
      activeElement: el && { tag: el.localName, id: el.id, name: el.getAttribute('aria-label') ||
        (el.localName === 'body' ? '' : el.innerText?.trim() || el.getAttribute('name') || '') },
      activeOutlineStyle: el && getComputedStyle(el).outlineStyle,
    }
  })
}

async function observe(browser, target, viewport, theme) {
  const context = await browser.newContext({ viewport, colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block' })
  const stem = join(opts.out, `${opts.story ?? 'page'}-${theme}-${viewport.width}x${viewport.height}`)
  const blocked = new Set()
  const report = { url: target.href, viewport, requestedTheme: theme, consoleErrors: [], pageErrors: [], steps: [] }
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
    if (opts.url) await context.addInitScript(value => localStorage.setItem('workloom-theme', value), theme)
    const page = await context.newPage()
    page.setDefaultTimeout(10_000)
    page.on('console', msg => { if (msg.type() === 'error') report.consoleErrors.push(msg.text()) })
    page.on('pageerror', error => report.pageErrors.push(error.message))
    const response = await page.goto(target.href, { waitUntil: 'load' })
    if (!response?.ok()) throw new Error(`页面响应 HTTP ${response?.status()}`)
    if (opts.story) {
      await page.waitForFunction(() => ['finished', 'errored'].includes(window.__STORYBOOK_PREVIEW__?.currentRender?.phase) ||
        document.body.matches('.sb-show-errordisplay,.sb-show-nopreview'))
      if (!await page.evaluate(() => document.body.classList.contains('sb-show-main') &&
        window.__STORYBOOK_PREVIEW__?.currentRender?.phase === 'finished')) throw new Error('Story 未能渲染，请核对 ID 和页面错误')
    }
    await settle(page)
    for (const step of steps) {
      switch (step.action) {
        case 'click': await page.locator(step.selector).click(); break
        case 'focus': await page.locator(step.selector).focus(); break
        case 'press': await page.keyboard.press(step.key); break
        case 'waitText': await page.getByText(step.text, { exact: false }).first().waitFor({ state: 'visible' }); break
      }
      await settle(page)
      report.steps.push({ ...step, ...await state(page), tree: await page.locator('body').ariaSnapshot() })
    }
    Object.assign(report, await state(page))
    if (opts.tree) report.tree = await page.locator('body').ariaSnapshot()
    if (opts.snap) await page.screenshot({ path: stem + '.png' })
  } catch (error) {
    report.inspectionError = error.message
    process.exitCode = 1
  } finally {
    report.blockedExternalUrls = [...blocked]
    await context.close()
    await writeFile(stem + '.json', JSON.stringify(report, null, 2) + '\n')
    console.log(stem + '.json', JSON.stringify({ overflowX: report.overflowX, consoleErrors: report.consoleErrors,
      pageErrors: report.pageErrors, blockedExternalUrls: report.blockedExternalUrls, inspectionError: report.inspectionError }))
  }
}

await mkdir(opts.out, { recursive: true })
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
  for (const theme of themes) {
    const target = opts.url ? new URL(opts.url) : new URL('iframe.html', (supplied ?? `http://127.0.0.1:${server.address().port}`).replace(/\/?$/, '/'))
    if (opts.story) {
      target.searchParams.set('id', opts.story)
      target.searchParams.set('globals', 'theme:' + theme)
    }
    for (const viewport of viewports) await observe(browser, target, viewport, theme)
  }
} finally {
  await browser?.close()
  server?.close()
}
