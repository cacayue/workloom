import type { CDPSession } from 'playwright-core'

type Connection = {threadId:string; connection:number}
type Stream = Connection & {ordinal:number}
type Payload =
  | {type:'sync.ready'; throughSeq:number}
  | {type:'sync.resync_required'; reason:string}
  | {type:'sync.event'; seq:number}
  | {type:'live.snapshot'; runId:string|null; attemptId:string|null}
  | {type:'live.message'|'live.terminal'; runId:string; attemptId:string; messageId?:string}

type StreamEnd = {type:'finished'} | {type:'failed'; canceled:boolean}
export type TransportFrame = Connection & {time:number; monotonicSeconds:number} & (
  | ({ordinal:number} & Payload)
  | ({lastOrdinal:number} & StreamEnd)
)

// Project protocol fields only: never persist a full frame or an arbitrary error string.
function project(type:string, raw:string, threadId:string):Payload|undefined {
  const data = JSON.parse(raw)
  if (data?.type !== type) return
  switch (type) {
    case 'sync.ready':
      if (Number.isSafeInteger(data.throughSeq) && data.throughSeq >= 0) return {type,throughSeq:data.throughSeq}
      return
    case 'sync.event':
      if (data.entry?.threadId === threadId && Number.isSafeInteger(data.entry.seq) && data.entry.seq > 0)
        return {type,seq:data.entry.seq}
      return
    case 'sync.resync_required':
      if (['cursor_ahead','replay_limit_exceeded','input_hydration_unavailable'].includes(data.reason))
        return {type,reason:data.reason}
      return
    case 'live.snapshot':
    case 'live.message':
    case 'live.terminal': {
      const item = type === 'live.snapshot' ? data.snapshot : data
      if (type === 'live.snapshot' && item === null) return {type,runId:null,attemptId:null}
      if (item?.threadId !== threadId || typeof item.runId !== 'string' || typeof item.attemptId !== 'string') return
      const {runId,attemptId} = item
      if (type === 'live.message') {
        if (typeof item.message?.messageId !== 'string') return
        return {type,runId,attemptId,messageId:item.message.messageId}
      }
      return {type,runId,attemptId}
    }
  }
}

// CDP confirms transport to Chromium, not invocation of the application's listener.
export async function observeTransport(cdp:CDPSession, origin:string, capture:(frame:TransportFrame)=>void, invalid:(name:string)=>void) {
  const streams = new Map<string,Stream>()
  const pending = new Set<string>()
  let generation = 0
  const threadPath = /^\/api\/threads\/([^/]+)\/stream$/
  cdp.on('Network.requestWillBeSent', ({requestId,request})=>{
    const endpoint = new URL(request.url)
    if (endpoint.origin === origin && threadPath.test(endpoint.pathname)) pending.add(requestId)
  })
  cdp.on('Network.responseReceived', ({requestId,response}) => {
    const endpoint = new URL(response.url)
    const thread = threadPath.exec(endpoint.pathname)
    const expected = pending.delete(requestId)
    if (endpoint.origin !== origin || !thread) {
      if (expected) invalid('stream-redirect')
      return
    }
    const mime = Object.entries(response.headers).find(([key])=>key.toLowerCase()==='content-type')?.[1]
    if (response.status !== 200 || mime?.split(';')[0]?.trim().toLowerCase() !== 'text/event-stream') {
      invalid('stream-response')
      return
    }
    try {
      streams.set(requestId,{threadId:decodeURIComponent(thread[1]!),connection:++generation,ordinal:0})
    } catch { invalid('thread-path') }
  })
  function end(requestId:string,monotonicSeconds:number,event:StreamEnd) {
    if (pending.delete(requestId)) invalid('stream-request-failed')
    const stream = streams.get(requestId)
    if (!stream) return
    streams.delete(requestId)
    const {ordinal:lastOrdinal,...connection} = stream
    capture({...connection,...event,lastOrdinal,time:Date.now(),monotonicSeconds})
  }
  cdp.on('Network.loadingFinished',e=>end(e.requestId,e.timestamp,{type:'finished'}))
  cdp.on('Network.loadingFailed',e=>end(e.requestId,e.timestamp,{type:'failed',canceled:Boolean(e.canceled)}))
  cdp.on('Network.eventSourceMessageReceived', e=>{
    const stream = streams.get(e.requestId)
    if (!stream) return
    stream.ordinal++
    if (!['sync.ready','sync.event','sync.resync_required','live.snapshot','live.message','live.terminal'].includes(e.eventName)) return
    let payload
    try { payload = project(e.eventName,e.data,stream.threadId) } catch { invalid(e.eventName); return }
    if (!payload) { invalid(e.eventName); return }
    capture({...stream,time:Date.now(),monotonicSeconds:e.timestamp,...payload})
  })
  await cdp.send('Network.enable')
}
