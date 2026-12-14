import { chmod, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createInterface } from 'node:readline/promises'
import type { Page } from 'playwright-core'
import { git } from './lib/repo.mts'
import { hostIdentity, launchInspectBrowser } from './ui-inspect-live.mts'
import { observeTransport, type TransportFrame } from './ui-inspect-transport.mts'

async function readAnswer(page:Page, origin:string) {
  const route = new URL(page.url())
  const threadId = route.searchParams.get('threadId')
  if (route.origin !== origin || !threadId) throw Error('未选中同源线程')
  const endpoint = new URL('/api/threads/'+encodeURIComponent(threadId),origin)
  endpoint.searchParams.set('includeHistory','true')
  const response = await page.request.get(endpoint.href,{maxRedirects:0})
  if (!response.ok()) throw Error('线程读回失败')
  const {thread,inputs,runs,history} = await response.json()
  const run = runs?.[0]
  if (thread?.id !== threadId || inputs?.length !== 1 || runs?.length !== 1 ||
      !run?.id || !run.inputId || run.threadId !== threadId || run.inputId !== inputs[0].id || run.status !== 'succeeded' || run.firstContext?.policy?.runtimeMode !== 'read-only')
    throw Error('需要唯一输入及其只读成功 Run')
  const messages:{messageId:string;role:string;text:string}[] = history?.[0]?.value?.messages
  if (history?.length !== 1 || history[0].status !== 'available' || !Array.isArray(messages) || messages.length < 2 ||
      !messages.every((m,i)=>m.role === (i ? 'assistant':'user') && typeof m.messageId === 'string' && m.messageId &&
        typeof m.text === 'string' && m.text.trim()))
    throw Error('无法读回完整的一问一答，请检查历史源')
  return {threadId,inputId:run.inputId,runId:run.id,mode:run.firstContext.policy.runtimeMode,status:run.status,
    messageIds:messages.map(m=>m.messageId),texts:messages.map(m=>m.text)}
}

type Answer = Awaited<ReturnType<typeof readAnswer>>

async function visibleMessages(page:Page,answer:Answer) {
  return page.locator('[data-run-id]').evaluateAll((nodes,{runId,messageIds})=>{
    const run = nodes.find(node=>node.getAttribute('data-run-id') === runId)
    const clip = run?.closest('.overflow-y-auto')?.getBoundingClientRect()
    if (!run || !clip) return false
    const items = Array.from(run.querySelectorAll<HTMLElement>('[data-find-item]'))
    // TurnProcessFold can hide intermediate messages; readAnswer still compares all of them.
    const anchors = ['user_message:'+messageIds[0],'assistant_message:'+messageIds.at(-1)]
    return anchors.every(key=>{
      return items.some(item=>{
        if (item.dataset.findItem !== key || !item.checkVisibility({opacityProperty:true,visibilityProperty:true})) return false
        const r = item.getBoundingClientRect()
        return Math.min(r.bottom,clip.bottom,innerHeight) > Math.max(r.top,clip.top,0) &&
          Math.min(r.right,clip.right,innerWidth) > Math.max(r.left,clip.left,0) && item.innerText.trim().length > 0
      })
    })
  },{runId:answer.runId,messageIds:answer.messageIds})
}

export async function inspectJourney(url:URL,out:string,build:string,instance:string,mode:'journey-preflight'|'journey-reopen',signal?:AbortSignal) {
  const interactive = mode === 'journey-reopen'
  if (interactive && !process.stdin.isTTY) throw Error('手选重开需要交互终端')
  await mkdir(out,{recursive:true,mode:0o700})
  const dir = await mkdtemp(join(out,mode+'-'))
  await chmod(dir,0o700)
  const events: {time:number;alias:string;kind:string;value:unknown}[] = []
  const contexts = new Set<string>()
  const checkout = git('rev-parse','HEAD')
  let baseline:Answer|undefined
  let automaticMatch:boolean|undefined
  const readyPages = new Set<string>()
  let interrupted = false
  let error, browser
  const cli = interactive ? createInterface({input:process.stdin,output:process.stdout}) : undefined
  try {
    browser = await launchInspectBrowser(interactive)
    for (const alias of ['A','B']) {
      if (error) break
      const record = (kind:string,value:unknown=null)=>events.push({time:Date.now(),alias,kind,value})
      const context = await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:800}})
      try {
        const page = await context.newPage()
        const cdp = await context.newCDPSession(page)
        const {targetInfo} = await cdp.send('Target.getTargetInfo')
        const id = targetInfo.browserContextId
        if (!id || contexts.has(id)) throw Error('无法确认独立配置')
        contexts.add(id)
        const storage = await context.storageState({indexedDB:true})
        if (storage.cookies.length || storage.origins.length) throw Error('新配置已有站点数据')
        record('created',{engine:browser.version(),context:'non-persistent',uniqueContext:true,emptyStorage:true})
        const check = async()=>{
          const identity = await hostIdentity(page,url,build)
          if (identity.instance !== instance) throw Error('不是指定隔离实例')
          record('identity',identity)
        }
        await check()
        let onReady:()=>void
        const ready = new Promise<void>(resolve=>{onReady=resolve})
        const capture = (frame:TransportFrame)=>{
          record('transport',frame)
          if (frame.type === 'sync.ready') {
            readyPages.add(alias)
            onReady()
          }
          if (frame.type === 'failed' || frame.type === 'finished' || frame.type === 'sync.resync_required') interrupted = true
        }
        await observeTransport(cdp,url.origin,capture,name=>record('invalid-frame',name))
        const response = await page.goto(url.href)
        if (!response?.ok() || new URL(page.url()).origin !== url.origin) throw Error('工作台入口不可用')
        if (!cli) {
          // An empty workbench may legitimately have no thread stream.
          await Promise.race([ready,delay(5000,undefined,{ref:false})])
          if (new URL(page.url()).origin !== url.origin) throw Error('页面已离开工作台')
          await check()
          let automatic:Answer|undefined
          if (new URL(page.url()).searchParams.has('threadId')) {
            // Optional automatic restoration is not the manual selection journey.
            try {
              const answer = await readAnswer(page,url.origin)
              const {texts:_texts,...ids} = answer
              record('automatic',{...ids,visible:await visibleMessages(page,answer)})
              automatic = answer
            } catch { record('automaticUnavailable') }
            await check()
          }
          if (baseline) {
            automaticMatch = !!automatic && JSON.stringify(baseline) === JSON.stringify(automatic)
            record('automaticMatch',automaticMatch)
            if (!automatic) throw Error('配置 B 未能读回配置 A 的历史')
            if (!automaticMatch) throw Error('两次自动读回不一致')
          }
          baseline = automatic
          continue
        }
        const snap = async(name:string,prompt:string)=>{
          await cli.question(prompt+'后按 Enter：', signal ? { signal } : {})
          const route = new URL(page.url())
          if (route.origin !== url.origin) throw Error('页面已离开工作台')
          const threadId = route.searchParams.get('threadId')
          const empty = name === 'initial' || name === 'empty'
          const validate = async()=>{
            if (page.url() !== route.href) throw Error('取证时页面已切换')
            if ((name === 'answer' || name === 'manual') && !threadId) throw Error('未选中同源线程')
            if (empty && (threadId || await page.locator('[data-run-id]').count()))
              throw Error('请从新对话空态开始')
            if (baseline && threadId && threadId !== baseline.threadId) throw Error('未选中原线程')
          }
          await check()
          await validate()
          const file = name+'.png'
          const image = await page.screenshot()
          await validate()
          await writeFile(join(dir,file),image,{mode:0o600})
          record(name,{file,threadId})
        }
        if (alias === 'A') {
          await snap('initial','准备空白对话并确认 Read only，仅在已授权时继续')
          await snap('answer','仅发送一次，确认已成功且完整问答无遮挡')
        } else {
          await snap('entry','记录新配置首次进入时的页面')
          await snap('empty','切至空白新对话，确认原线程在历史列表')
          await snap('manual','手选原线程并移开指针，确认完整问答无遮挡')
        }
        const answer = await readAnswer(page,url.origin)
        if (!await visibleMessages(page,answer)) throw Error('未同时看到原问题和回答正文，请复核画面')
        const {texts:_texts,...ids} = answer
        record('readback',ids)
        if (baseline && JSON.stringify(baseline) !== JSON.stringify(answer))
          throw Error('重开前后输入、Run 或消息不一致，请按卡复核')
        baseline = answer
        await check()
      } finally {
        try {
          await context.close()
          record('closed',{ok:true})
        } catch {
          record('closed',{ok:false})
          error = '配置未正常关闭'
          process.exitCode = 1
        }
      }
    }
  } catch (cause) {
    error = cause instanceof Error ? cause.message.split('\n')[0] : '采集失败'
    process.exitCode = 1
  } finally {
    cli?.close()
    try { await browser?.close() } catch {
      error ??= '浏览器未正常关闭'
      process.exitCode = 1
    }
    const summary = {mode,checkout,origin:url.origin,build,instance,events,error,
      isolation:error?'INCOMPLETE':'DISTINCT_CONTEXTS',
      reopen:!interactive?'NOT_RUN':error?'INCOMPLETE':'AWAITING_REVIEW',
      automaticMatch,
      transport:error || interrupted || events.some(e=>e.kind==='invalid-frame') ? 'INCOMPLETE' :
        readyPages.size===2 ? 'OBSERVED':'UNVERIFIED',
      lateTerminal:{status:'BLOCKED',reason:'仅有传输层观测，缺少原页回调处理或忽略记录与录像对时；不得为迟到验证发送'}}
    const file = join(dir,'summary.json')
    await writeFile(file,JSON.stringify(summary,null,2),{mode:0o600})
    console.log(file,summary.isolation,summary.reopen,summary.lateTerminal)
    if (error) console.error(error)
  }
}
