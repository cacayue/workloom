// Runs in the page. Observations are raw measurements, not pass/fail rules.
export function readPageState() {
  const root = document.documentElement
  const active = document.activeElement
  const describe = (el: Element) => ({ tag: el.localName, id: el.id, name: el.getAttribute('aria-label') || el.getAttribute('name') || '' })
  const visible = (el: Element) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
    !el.closest('.sr-only, [hidden]') && el.getClientRects().length > 0
  const cjk = [], truncated = [], wrapped = []
  const controls = []
  const elements = document.body.querySelectorAll('*')
  for (const el of elements) {
    if (!(el instanceof HTMLElement) || !visible(el)) continue
    const info = describe(el)
    if (el.matches('input:not([type="password"]):not([type="hidden"]), textarea, select')) {
      const control = el as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      controls.push({ ...info, value: control.value, readOnly: 'readOnly' in control ? control.readOnly : undefined, disabled: control.disabled,
        ...(el.matches('[type="radio"],[type="checkbox"]') && { checked: (control as HTMLInputElement).checked }) })
    }
    const style = getComputedStyle(el)
    if (style.clip === 'rect(0px, 0px, 0px, 0px)' || style.clipPath === 'inset(50%)') continue
    if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth && ['hidden', 'clip'].includes(style.overflowX)) {
      truncated.push({ ...info, text: el.innerText.trim(), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, overflowX: style.overflowX })
    }
    const singleLine = el.matches('button, [role="button"], label, .whitespace-nowrap') && !el.matches('.whitespace-normal')
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue
      const value = node.textContent.trim()
      if (root.lang === 'en' && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(value) &&
        !el.closest('[data-i18n-preserve]')) cjk.push({ ...info, text: value })
    }
    if (singleLine) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      const lines: {top:number; bottom:number}[] = []
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim() || !node.parentElement || !visible(node.parentElement)) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const rect of range.getClientRects()) {
          if (!rect.width || !rect.height) continue
          if (!lines.some(line => rect.top < line.bottom && rect.bottom > line.top))
            lines.push({top:rect.top,bottom:rect.bottom})
        }
      }
      if (lines.length > 1) wrapped.push({ ...info, text:el.innerText.trim(), rectCount:el.getClientRects().length, textLines:lines.length })
    }
  }
  const storageKeys = ['workloom-theme', 'workloom:locale-preference', 'workloom:draft-sessions:v1', 'workloom:thread-visited:v1', 'workloom:pinned-threads:v1']
  return {
    theme: root.dataset.theme ?? null, locale: root.lang, overflowX: root.scrollWidth > root.clientWidth,
    activeElement: active && { ...describe(active), name: describe(active).name || (active === document.body ? '' : (active as HTMLElement).innerText?.trim() || '') },
    activeOutlineStyle: active && getComputedStyle(active).outlineStyle, controls,
    localStorage: Object.fromEntries(storageKeys.map(key => [key, localStorage.getItem(key)])),
    cjk, truncated, wrapped,
  }
}

type Frame = {type:string;threadId:string;runId:string;messageId?:string}
type Anchor = {item:string|null;runId:string|null|undefined}
export function terminalEvidence(frames:Frame[], threadId:string, bottom:Anchor[], back:Anchor[], expectedRun:string|null) {
  const window = frames.filter(e => e.threadId === threadId)
  const terminal = window.findLast(e => e.type === 'live.terminal' && bottom.some(a => a.runId === e.runId) && back.some(a => a.runId === e.runId))
  const messages = terminal && window.slice(0,window.indexOf(terminal)).filter(e => e.runId === terminal.runId && e.type === 'live.message')
  if (!terminal || !messages?.some(e => bottom.some(a => a.runId === terminal.runId && a.item === 'assistant_message:'+e.messageId)) ||
      (expectedRun !== null && expectedRun !== terminal.runId)) throw Error('目标动作窗口缺少同一 Run 的消息、可见消息锚点或终态')
  return {terminal,messages}
}
