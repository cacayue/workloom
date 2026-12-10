import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { chromium, type Page } from 'playwright-core'

function readTranscript() {
  const view = document.querySelector('[data-run-id]')?.closest('.overflow-y-auto')
  if (!view) throw Error('未找到会话滚动区')
  const clip = view.getBoundingClientRect()
  const anchors = Array.from(view.querySelectorAll('[data-find-item]')).flatMap(node => {
    const rect = node.getBoundingClientRect()
    return rect.height && rect.bottom > clip.top && rect.top < clip.bottom
      ? [{item:node.getAttribute('data-find-item'), runId:node.closest('[data-run-id]')?.getAttribute('data-run-id'), top:rect.top-clip.top}] : []
  })
  return {threadId:new URL(location.href).searchParams.get('threadId'), anchors,
    distanceToBottom:view.scrollHeight-view.scrollTop-view.clientHeight, scrollTop:view.scrollTop}
}

async function hostIdentity(page: Page, url: URL, expected: string) {
  const response = await page.request.get(new URL('/healthz',url).href, {maxRedirects:0})
  const headers = response.headers()
  if (!response.ok() || headers['x-workloom-build'] !== expected || !headers['x-workloom-instance'])
    throw Error('运行 Host 未返回预期的构建标识与实例标识')
  return {build:expected, instance:headers['x-workloom-instance']}
}

export async function inspectLive(url: URL, out: string, executablePath: string | undefined, hostVersion?: string) {
  await mkdir(out, {recursive:true})
  const dir = await mkdtemp(join(out,'live-'))
  const events: {time:number;kind:string;value:unknown}[] = []
  const frames: {time:number;type:string;threadId:string;runId:string;messageId?:string}[] = []
  const stateReadback = [], artifacts: string[] = []
  const cli = createInterface({input:process.stdin, output:process.stdout})
  let browser, error, route, inspectionCheckoutSha, identity, target
  try {
    inspectionCheckoutSha = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
    if (!hostVersion?.trim() || !process.stdin.isTTY) throw Error('需要 --host-version（构建产物或启动日志中的标识）与交互终端')
    browser = await chromium.launch({headless:false, ...(executablePath && {executablePath}), chromiumSandbox:true,
      args:['--proxy-server=http://127.0.0.1:0','--proxy-bypass-list=<-loopback>;localhost;127.0.0.1']})
    const page = await browser.newPage({serviceWorkers:'block'})
    const record = (kind:string,value:unknown) => events.push({time:Date.now(),kind,value})
    page.on('console',m=>record('console',m.type()))
    page.on('pageerror',e=>record('pageerror',e.name))
    page.on('request',r=>record('request',new URL(r.url()).pathname))
    page.on('response',r=>record('response',r.status()))
    page.on('requestfailed',r=>record('requestfailed',new URL(r.url()).pathname))
    identity = await hostIdentity(page,url,hostVersion)
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Network.enable')
    const streams = new Map<string,string>()
    cdp.on('Network.responseReceived', ({requestId,response}) => {
      const endpoint = new URL(response.url)
      const thread = /^\/api\/threads\/([^/]+)\/stream$/.exec(endpoint.pathname)
      if (endpoint.origin === url.origin && thread) streams.set(requestId,decodeURIComponent(thread[1]!))
    })
    cdp.on('Network.eventSourceMessageReceived',event=>{
      if (!['live.message','live.terminal'].includes(event.eventName)) return
      let frame
      try { frame = JSON.parse(event.data) } catch { record('invalid-stream-frame',event.eventName); return }
      if (!frame) return
      if (typeof frame.threadId !== 'string' || frame.threadId !== streams.get(event.requestId) ||
          typeof frame.runId !== 'string' || frame.type !== event.eventName) return
      record('stream',{type:frame.type,threadId:frame.threadId,runId:frame.runId})
      frames.push({time:Date.now(),type:frame.type,threadId:frame.threadId,runId:frame.runId,messageId:frame.message?.messageId})
    })
    await page.goto(url.href)
    for (const [index,action] of ['打开隔离项目的长历史线程，在末尾停留','向上翻阅至旧消息','保持阅读位置，等待新流到达并结束','返回会话末尾','切换到另一条有消息的线程','返回原线程并核对终态'].entries()) {
      await cli.question(action+'后按 Enter：')
      route = page.url()
      const state = await page.evaluate(readTranscript)
      if (new URL(route).origin !== url.origin || !state.threadId || !state.anchors.length) throw Error('未读回同源线程及可见消息：'+action)
      stateReadback.push({action,route,...state,eventOffset:frames.length})
      const file = index+'.png'
      await page.screenshot({path:join(dir,file)})
      artifacts.push(file)
    }
    const [initial, older, reading, bottom, other, back] = stateReadback
    const threadId = initial!.threadId!
    if (url.searchParams.has('threadId') && url.searchParams.get('threadId') !== threadId ||
        [older,reading,bottom,back].some(s=>s!.threadId !== threadId) || other!.threadId === threadId)
      throw Error('线程切换与返回的 threadId 不符')
    const first = older!.anchors[0]!
    const retained = reading!.anchors.find(a=>a.item === first.item && a.runId === first.runId)
    if (initial!.distanceToBottom > 4 || older!.distanceToBottom <= 4 ||
        initial!.anchors[0]!.item === first.item || !retained || Math.abs(retained.top-first.top) > 4 || bottom!.distanceToBottom > 4)
      throw Error('未证明翻到旧消息、流入时保留阅读位置并返回末尾')
    const window = frames.slice(older!.eventOffset,reading!.eventOffset).filter(e => e.threadId === threadId)
    const terminal = window.findLast(e => e.type === 'live.terminal' &&
      bottom!.anchors.some(a => a.runId === e.runId) && back!.anchors.some(a => a.runId === e.runId))
    const messages = terminal && window.slice(0,window.indexOf(terminal)).filter(e => e.runId === terminal.runId && e.type === 'live.message')
    if (!terminal || !messages?.some(e=>bottom!.anchors.some(a=>a.runId === terminal.runId && a.item === 'assistant_message:'+e.messageId)) ||
        (url.searchParams.has('runId') && url.searchParams.get('runId') !== terminal.runId))
      throw Error('目标动作窗口缺少同一 Run 的消息、可见消息锚点或终态')
    const response = await page.request.get(new URL('/api/threads/'+encodeURIComponent(threadId)+'?includeHistory=false&includeInputs=false',url).href,{maxRedirects:0})
    const snapshot = await response.json()
    const status = snapshot.runs?.find((r:{id:string})=>r.id === terminal.runId)?.status
    if (!response.ok() || snapshot.thread?.id !== threadId || !['succeeded','failed','cancelled'].includes(status) ||
        (await hostIdentity(page,url,hostVersion)).instance !== identity.instance) throw Error('实例已变化或 Host 未读回对应运行终态')
    target = {threadId,runId:terminal.runId,status,messages:messages.length}
  } catch (cause) { error = String(cause) }
  finally {
    cli.close()
    await browser?.close()
    await writeFile(join(dir,'events.json'),JSON.stringify({events,frames}))
    artifacts.push('events.json')
    const summary = {status:error?'BLOCKED':'AWAITING_REVIEW',error,inspectionCheckoutSha,hostVersion:identity?.build,identity,target,
      eventWindowHealth:{events:events.length,matchedMessages:target?.messages ?? 0,complete:!error},
      route:route??url.href,stateReadback,artifacts}
    await writeFile(join(dir,'summary.json'),JSON.stringify(summary,null,2))
    console.log(join(dir,'summary.json'))
    if (error) { console.error(error); process.exitCode = 1 }
  }
}
