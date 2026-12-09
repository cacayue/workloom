import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { chromium } from 'playwright-core'

export async function inspectLive(url: URL, out: string, executablePath: string | undefined, hostVersion?: string) {
  const dir = join(out, new Date().toISOString().replaceAll(':','-'))
  await mkdir(dir, {recursive:true})
  const events: unknown[] = [], stateReadback = [], artifacts: string[] = []
  const cli = createInterface({input:process.stdin, output:process.stdout})
  let browser, error, route, candidateSha, streamEvents = 0, scrollEvents = 0
  try {
    candidateSha = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
    if (!hostVersion?.trim() || !process.stdin.isTTY) throw Error('需要已核对的 --host-version 与交互终端')
    browser = await chromium.launch({headless:false, ...(executablePath && {executablePath}), chromiumSandbox:true,
      args:['--proxy-server=http://127.0.0.1:0','--proxy-bypass-list=<-loopback>;localhost;127.0.0.1']})
    const page = await browser.newPage({serviceWorkers:'block'})
    const record = (kind:string, value:unknown) => events.push({time:Date.now(),kind,value})
    page.on('console',m=>record('console',m.type()))
    page.on('pageerror',e=>record('pageerror',e.name))
    page.on('request',r=>record('request',new URL(r.url()).pathname))
    page.on('response',r=>record('response',r.status()))
    page.on('requestfailed',r=>record('requestfailed',new URL(r.url()).pathname))
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Network.enable')
    let terminal: {threadId:string; runId:string} | undefined
    cdp.on('Network.eventSourceMessageReceived',event=>{
      let frame
      try { frame = JSON.parse(event.data) } catch { record('invalid-stream-frame',event.eventName); return }
      if (frame?.type === 'live.message') streamEvents++
      if (frame?.type === 'live.terminal' && typeof frame.threadId === 'string' && typeof frame.runId === 'string')
        terminal = {threadId:frame.threadId,runId:frame.runId}
      record('stream',{type:frame?.type,runId:frame?.runId})
    })
    await page.exposeFunction('inspectScroll',(top:number)=>{ scrollEvents++; record('scroll',top) })
    await page.addInitScript(() => document.addEventListener('scroll',e=>{
      if (e.target instanceof HTMLElement) (window as unknown as {inspectScroll:(n:number)=>void}).inspectScroll(e.target.scrollTop)
    },true))
    await page.goto(url.href)
    for (const [index,action] of ['打开隔离项目的长历史线程','向上翻阅至旧消息','保持阅读位置，等待新流到达并结束','返回会话末尾','切换到另一条有消息的线程','返回原线程并核对终态'].entries()) {
      await cli.question(action+'后按 Enter：')
      route = page.url()
      const anchors = await page.locator('[data-find-item]').evaluateAll(nodes=>nodes.filter(el=>{
        const rect = el.getBoundingClientRect(), clip = el.closest('.overflow-y-auto')?.getBoundingClientRect()
        return rect.height > 0 && rect.bottom > (clip?.top ?? 0) && rect.top < (clip?.bottom ?? innerHeight)
      }).map(el=>el.getAttribute('data-find-item')))
      if (!anchors.length) throw Error('未读回可见消息锚点：'+action)
      const file = index+'.png'
      await page.screenshot({path:join(dir,file)})
      artifacts.push(file)
      const latestRun = page.locator('[data-run-id]').last()
      const runId = await latestRun.getAttribute('data-run-id',{timeout:3000})
      stateReadback.push({action,route,anchors,runId,streamEvents,scrollEvents,time:Date.now()})
    }
    const observedTerminal = terminal
    if (!observedTerminal) throw Error('缺少本轮运行终态事件')
    const response = await page.request.get(new URL('/api/threads/'+encodeURIComponent(observedTerminal.threadId)+'?includeHistory=false&includeInputs=false',url).href)
    const snapshot = await response.json()
    const status = snapshot.runs?.find((r:{id:string})=>r.id === observedTerminal.runId)?.status
    if (!response.ok() || !['succeeded','failed','cancelled'].includes(status) || stateReadback.at(-1)?.runId !== observedTerminal.runId)
      throw Error('Host 与返回线程未读回同一运行终态')
    if (!scrollEvents || stateReadback[2]!.streamEvents <= stateReadback[1]!.streamEvents ||
      stateReadback[4]!.route === stateReadback[0]!.route || route !== stateReadback[0]!.route)
      throw Error('缺少滚动、新流或切线程返回的事件与路由证据')
    stateReadback.push({...observedTerminal,status})
  } catch (cause) { error = String(cause) }
  finally {
    cli.close()
    await browser?.close()
    await writeFile(join(dir,'events.json'),JSON.stringify(events))
    artifacts.push('events.json')
    const summary = {status:error?'BLOCKED':'AWAITING_REVIEW',error,candidateSha,hostVersion:hostVersion??null,
      route:route??url.href,stateReadback,eventWindowHealth:{events:events.length,complete:!error},artifacts}
    await writeFile(join(dir,'summary.json'),JSON.stringify(summary,null,2))
    console.log(join(dir,'summary.json'))
    if (error) { console.error(error); process.exitCode = 1 }
  }
}
