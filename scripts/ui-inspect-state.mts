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
    const rectCount = el.getClientRects().length
    let maxTextRects = 0
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue
      const value = node.textContent.trim()
      if (root.lang === 'en' && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(value) &&
        !el.closest('[data-i18n-preserve]')) cjk.push({ ...info, text: value })
      if (singleLine) {
        const range = document.createRange()
        range.selectNodeContents(node)
        maxTextRects = Math.max(maxTextRects, new Set(Array.from(range.getClientRects(), r => r.top)).size)
      }
    }
    if (singleLine && (rectCount > 1 || maxTextRects > 1)) wrapped.push({ ...info, text: el.innerText.trim(), rectCount, textLines: maxTextRects })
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
