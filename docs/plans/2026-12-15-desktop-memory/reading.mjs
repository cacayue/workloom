// Diagnostic only, in a disposable renderer. Observe the actual thread-view cache and
// reading store without retaining queries, DOM nodes or any conversation content.
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

function installProbe() {
  const target = 'Alpha-000'
  const query = JSON.stringify(['thread-view', target])
  const events = []
  const nodes = new WeakMap()
  let cache,
    serial = 0
  const { get, set, delete: remove } = Map.prototype
  function reading(action, key, value) {
    if (key !== target || value?.anchorRunId === undefined || value.pinnedToBottom === undefined) return
    const { anchorRunId, offsetTop, pinnedToBottom } = value
    const last = events.at(-1)
    if (
      last?.action === action &&
      last.anchorRunId === anchorRunId &&
      last.offsetTop === offsetTop &&
      last.pinnedToBottom === pinnedToBottom
    )
      return
    events.push({ at: Date.now(), action, anchorRunId, offsetTop, pinnedToBottom })
  }
  Map.prototype.get = function (key) {
    const value = get.call(this, key)
    if (key === target) reading('read', key, value)
    return value
  }
  Map.prototype.set = function (key, value) {
    const result = set.call(this, key, value)
    if (key === query && value?.queryKey?.[0] === 'thread-view') {
      cache = this
      events.push({ at: Date.now(), action: 'cache-insert' })
    }
    if (key === target) reading('save', key, value)
    return result
  }
  Map.prototype.delete = function (key) {
    const deleted = remove.call(this, key)
    if (deleted && this === cache && key === query) events.push({ at: Date.now(), action: 'cache-delete' })
    return deleted
  }
  window.f7Reading = () => {
    const all = [...document.querySelectorAll('[data-run-id]')]
    const mounted = [...new Set(all.map((el) => el.dataset.runId.split('/')[0]))]
    const run = all.find((el) => el.dataset.runId.startsWith('run-' + target + '/'))
    const view = run?.closest('.overflow-y-auto')
    let first = null,
      node = null
    if (view) {
      if (!nodes.has(view)) nodes.set(view, ++serial)
      node = nodes.get(view)
      const box = view.getBoundingClientRect()
      const visible = all.find((el) => {
        const rect = el.getBoundingClientRect()
        return view.contains(el) && rect.bottom > box.top + 1 && rect.top < box.bottom
      })
      if (visible)
        first = { runId: visible.dataset.runId, offsetTop: visible.getBoundingClientRect().top - box.top }
    }
    return {
      at: new Date().toISOString(),
      mounted,
      node,
      first,
      cached: cache ? cache.has(query) : null,
      events: events.splice(0),
      draft: document.querySelector('[contenteditable=true]')?.innerText ?? null,
    }
  }
  window.f7Release = () => {
    Object.assign(Map.prototype, { get, set, delete: remove })
    delete window.f7Reading
    delete window.f7Release
  }
}

export async function observeReading(page, home, sampler, identity) {
  const file = join(home, 'reading.jsonl')
  appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...identity }) + '\n')
  await page.evaluate(installProbe)
  const open = async (id) => {
    await page.getByText(id, { exact: true }).first().click()
    await page.mouse.move(660, 380)
    await delay(2000)
  }
  const observe = async (trial, step, screenshot = false) => {
    const state = await page.evaluate(() => window.f7Reading())
    appendFileSync(file, JSON.stringify({ trial, step, ...state }) + '\n')
    if (screenshot) await page.screenshot({ path: join(home, trial + '-' + step + '.png') })
  }
  try {
    await open('Alpha-000')
    for (const trial of ['single', 'multi']) {
      await page.locator('[contenteditable=true]').first().fill('Resume review at line 77')
      await page.mouse.move(660, 380)
      await page.mouse.wheel(0, 100000)
      await delay(600)
      await page.mouse.wheel(0, -1700)
      await delay(1000)
      await observe(trial, 'before', true)
      sampler.mark('peak')
      await open('Beta-000')
      await observe(trial, 'Beta-000')
      if (trial === 'multi') {
        for (let i = 1; i <= 12; i++) {
          const id = 'Alpha-' + String(i).padStart(3, '0')
          await open(id)
          await observe(trial, id)
        }
      }
      await open('Alpha-000')
      await observe(trial, 'return', true)
      sampler.mark('peak')
    }
  } finally {
    await page.evaluate(() => window.f7Release())
  }
}
