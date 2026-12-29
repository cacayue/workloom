import { runProcess, type ProcessResult } from './process.mts'

export const QUERY_TIMEOUT_MS = 30_000
export const WRITE_TIMEOUT_MS = 60_000

const nonInteractiveEnv = () => ({
  ...process.env,
  GIT_TERMINAL_PROMPT: '0',
  GH_PROMPT_DISABLED: '1',
})

export function processError(command: string, res: ProcessResult): Error & { exitCode?: number } {
  const detail = res.stderr.trim() || res.error?.message || `${command} 失败 (${res.exitCode})`
  const err = new Error(detail) as Error & { exitCode?: number }
  if (res.outcome === 'cancelled' || res.outcome === 'timed_out') err.exitCode = res.exitCode
  return err
}

export async function runGitRemote(args: string[], timeoutMs: number, signal?: AbortSignal) {
  const res = await runProcess('git', args, {
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    env: nonInteractiveEnv(),
    timeoutMs,
    ...(signal ? { signal } : {}),
  })
  if (res.outcome !== 'succeeded') throw { result: res, error: processError('git', res) }
  return res.stdout.trimEnd()
}

export async function runGhCmd(args: string[], timeoutMs: number, signal?: AbortSignal) {
  const res = await runProcess('gh', args, {
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    env: nonInteractiveEnv(),
    timeoutMs,
    ...(signal ? { signal } : {}),
  })
  if (res.outcome !== 'succeeded') throw { result: res, error: processError('gh', res) }
  return res.stdout.trimEnd()
}

export async function runGhJson<T = unknown>(args: string[], timeoutMs: number, signal?: AbortSignal): Promise<T> {
  const out = await runGhCmd(args, timeoutMs, signal)
  return JSON.parse(out) as T
}

export function isProcessFailure(err: unknown): err is { result: ProcessResult; error: Error & { exitCode?: number } } {
  return Boolean(err && typeof err === 'object' && 'result' in err && 'error' in err)
}

export async function readbackPr(ref: string, signal?: AbortSignal) {
  try {
    return await runGhJson<{ url?: string; state?: string; headRefName?: string; baseRefName?: string; mergeCommit?: { oid?: string } }>(
      ['pr', 'view', ref, '--json', 'url,state,headRefName,baseRefName,mergeCommit'],
      15_000,
      signal,
    )
  } catch {
    return null
  }
}
