import type { AcceptSendResult, ThreadSnapshot, ThreadChangesPage, ThreadSummary } from "@workloom/contracts";

type History = { binding: {instanceId:string}; status:"unavailable"; message:string } | { binding:{instanceId:string}; status:"available"; value:{messages:readonly {messageId:string;role:string;text:string}[]} };
async function request<T>(path:string, body?:unknown, signal?:AbortSignal):Promise<T> {
  const response = await fetch("/api/threads"+path, {signal:signal ?? null,...(body === undefined ? {} : {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? data.kind ?? String(response.status));
  return data;
}
export const threads = {
  list: () => request<ThreadSummary[]>(""),
  create: () => request<ThreadSummary>("",{}),
  snapshot: (id:string, signal:AbortSignal) => request<ThreadSnapshot & {history:History[]}>("/"+encodeURIComponent(id)+"?includeHistory=true",undefined,signal),
  changes: (id:string, seq:number, signal:AbortSignal) => request<ThreadChangesPage>("/"+encodeURIComponent(id)+"/changes?afterSeq="+seq,undefined,signal),
  send: (id:string, commandId:string,prompt:string) => request<AcceptSendResult>("/"+encodeURIComponent(id)+"/send",{commandId,prompt}),
  release: (id:string, attempt:string) => request("/"+encodeURIComponent(id)+"/attempts/"+encodeURIComponent(attempt)+"/release",{confirmed:true}),
};
