import {
  errorEnvelopeSchema,
  type AcceptSendResult,
  type ConfirmReleaseSuccess,
  type ThreadChangesPage,
  type ThreadSnapshotWithHistory,
  type ThreadSummary,
} from "@workloom/contracts";

async function request<T>(path:string, body?:unknown, signal?:AbortSignal):Promise<T> {
  const response = await fetch("/api/threads"+path, {signal:signal ?? null,...(body === undefined ? {} : {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});
  const data = await response.json();
  if (!response.ok) {
    const parsed = errorEnvelopeSchema.safeParse(data);
    throw new Error(parsed.success ? parsed.data.error.message : String(response.status));
  }
  return data;
}
export const threads = {
  list: () => request<ThreadSummary[]>(""),
  create: () => request<ThreadSummary>("",{}),
  snapshot: (id:string, signal:AbortSignal) => request<ThreadSnapshotWithHistory>("/"+encodeURIComponent(id)+"?includeHistory=true",undefined,signal),
  changes: (id:string, seq:number, signal:AbortSignal) => request<ThreadChangesPage>("/"+encodeURIComponent(id)+"/changes?afterSeq="+seq,undefined,signal),
  send: (id:string, commandId:string,prompt:string) => request<AcceptSendResult>("/"+encodeURIComponent(id)+"/send",{commandId,prompt}),
  release: (id:string, attempt:string) => request<ConfirmReleaseSuccess>("/"+encodeURIComponent(id)+"/attempts/"+encodeURIComponent(attempt)+"/release",{confirmed:true}),
};
