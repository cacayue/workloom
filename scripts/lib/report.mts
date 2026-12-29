export type Message = {level:'log'|'warn'|'error'; text:string}
let recording: Message[] | undefined
export function collectMessages(messages?: Message[]) { recording = messages }
export function report(level: Message['level'], ...parts: unknown[]) {
  if (recording) recording.push({level, text:parts.join(' ')})
  else { console[level](...parts); if (level === 'error') process.exitCode = 1 }
}

type FileEntry = {key:string; messages:Message[]}
export type FileCache = Record<string,FileEntry>
let fileCache:FileCache | undefined
export function useFileCache(cache?:FileCache) { fileCache = cache }
// Only checks whose extra inputs are included in context may reuse file diagnostics.
export function fileDiagnostics(rule:string, path:string, key:string, check:()=>void) {
  if (!fileCache || !recording) return check()
  const id = rule+':'+path
  let entry = fileCache[id]
  if (entry?.key !== key) {
    const parent = recording
    recording = []
    try { check(); entry = fileCache[id] = {key,messages:recording} }
    finally { recording = parent }
  }
  recording.push(...entry.messages)
}
