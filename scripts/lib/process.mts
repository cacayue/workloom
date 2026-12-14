import { spawn, spawnSync, type ChildProcess, type StdioOptions } from 'node:child_process'
import { constants as osConstants } from 'node:os'
import { PassThrough } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'

type ProcessOutcome = 'succeeded' | 'failed' | 'timed_out' | 'cancelled'

export interface ProcessResult {
  readonly outcome: ProcessOutcome
  readonly code: number | null
  readonly signal: NodeJS.Signals | null
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
  readonly durationMs: number
  readonly error?: Error
}

export interface RunProcessOptions {
  readonly cwd?: string
  readonly env?: NodeJS.ProcessEnv
  readonly stdin?: 'ignore' | 'inherit' | string | Buffer
  readonly stdout?: 'pipe' | 'inherit' | 'ignore' | 'stderr'
  readonly stderr?: 'pipe' | 'inherit' | 'ignore'
  readonly timeoutMs?: number
  readonly signal?: AbortSignal
  readonly graceMs?: number
  readonly detached?: boolean
  readonly maxCaptureBytes?: number
  readonly onStdout?: (chunk: Buffer) => void
  readonly onStderr?: (chunk: Buffer) => void
}

export interface PipelineStage {
  readonly name: string
  readonly command: string
  readonly args: readonly string[]
  readonly cwd?: string
  readonly env?: NodeJS.ProcessEnv
}

export interface PipelineResult {
  readonly outcome: ProcessOutcome
  readonly exitCode: number
  readonly stdout: string
  readonly failedStage?: string
  readonly results: readonly { readonly name: string; readonly result: ProcessResult }[]
}

export function signalExitCode(signal: NodeJS.Signals | null | undefined): number {
  if (!signal) return 1
  const code = osConstants.signals[signal]
  return typeof code === 'number' && code > 0 ? 128 + code : 1
}

function abortError(signal: AbortSignal): Error {
  const reason = signal.reason
  if (reason instanceof Error) return reason
  const err = new Error(typeof reason === 'string' && reason ? reason : '操作已取消')
  err.name = 'AbortError'
  return err
}

function createAbortExitError(signalName: NodeJS.Signals): Error & { exitCode: number; signal: NodeJS.Signals } {
  const err = new Error(`已收到信号 ${signalName}，正在中止`) as Error & { exitCode: number; signal: NodeJS.Signals }
  err.name = 'AbortError'
  err.signal = signalName
  err.exitCode = signalExitCode(signalName)
  return err
}

export function createSignalAbortController(signals: readonly NodeJS.Signals[] = ['SIGINT', 'SIGTERM']) {
  const controller = new AbortController()
  let received: NodeJS.Signals | null = null
  const handlers = new Map<NodeJS.Signals, () => void>()
  for (const sig of signals) {
    const handler = () => {
      if (received === null) received = sig
      if (!controller.signal.aborted) controller.abort(createAbortExitError(sig))
    }
    handlers.set(sig, handler)
    process.on(sig, handler)
  }
  return {
    signal: controller.signal,
    abort(reason?: unknown) {
      if (!controller.signal.aborted) controller.abort(reason)
    },
    receivedSignal: () => received,
    exitCode: (fallback = 1) => {
      if (received) return signalExitCode(received)
      const reason = controller.signal.reason as { exitCode?: number } | undefined
      return typeof reason?.exitCode === 'number' ? reason.exitCode : fallback
    },
    dispose() {
      for (const [sig, handler] of handlers) process.off(sig, handler)
      handlers.clear()
    },
  }
}

function signalPid(pid: number, signal: NodeJS.Signals | 0, detached: boolean): boolean {
  try {
    process.kill(detached ? -pid : pid, signal)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException | undefined)?.code === 'ESRCH') return false
    throw error
  }
}

export async function terminateProcessTree(
  pid: number | undefined,
  options: { readonly detached?: boolean; readonly graceMs?: number | undefined; readonly child?: ChildProcess } = {},
): Promise<boolean> {
  if (!pid) return true
  const graceMs = options.graceMs ?? 2000
  if (process.platform !== 'win32') {
    const detached = options.detached ?? false
    let alive = signalPid(pid, 'SIGTERM', detached)
    if (!alive && detached) alive = signalPid(pid, 'SIGTERM', false)
    const deadline = Date.now() + graceMs
    while (alive && Date.now() < deadline) {
      await delay(50)
      alive = signalPid(pid, 0, detached) || (detached && signalPid(pid, 0, false))
    }
    if (alive) {
      signalPid(pid, 'SIGKILL', detached)
      if (detached) signalPid(pid, 'SIGKILL', false)
    }
    return true
  }

  const child = options.child
  if (child && (child.exitCode !== null || child.signalCode !== null)) {
    return false
  }
  const result = spawnSync('taskkill', ['/pid', String(pid), '/t', '/f'], { stdio: 'inherit' })
  return result.status === 0
}

class BoundedBuffer {
  private readonly maxBytes: number | undefined
  private readonly headLimit: number
  private readonly tailLimit: number
  private totalBytes = 0
  private readonly fullChunks: Buffer[] = []
  private headBytes = 0
  private readonly headChunks: Buffer[] = []
  private tailBuffer = Buffer.alloc(0)
  private truncatedBytes = 0

  constructor(maxCaptureBytes?: number) {
    this.maxBytes = maxCaptureBytes !== undefined && maxCaptureBytes > 0 ? maxCaptureBytes : undefined
    this.headLimit = this.maxBytes ? Math.floor(this.maxBytes * 0.4) : 0
    this.tailLimit = this.maxBytes ? Math.max(1, this.maxBytes - this.headLimit) : 0
  }

  push(chunk: Buffer) {
    if (!chunk.length) return
    this.totalBytes += chunk.length
    if (!this.maxBytes) {
      this.fullChunks.push(chunk)
      return
    }
    if (this.headBytes < this.headLimit && this.truncatedBytes === 0 && this.tailBuffer.length === 0) {
      const remainingHead = this.headLimit - this.headBytes
      if (chunk.length <= remainingHead) {
        this.headChunks.push(chunk)
        this.headBytes += chunk.length
        return
      }
      this.headChunks.push(chunk.subarray(0, remainingHead))
      this.headBytes += remainingHead
      chunk = chunk.subarray(remainingHead)
    }
    const combined = Buffer.concat([this.tailBuffer, chunk])
    if (combined.length > this.tailLimit) {
      const drop = combined.length - this.tailLimit
      this.truncatedBytes += drop
      this.tailBuffer = combined.subarray(drop)
    } else {
      this.tailBuffer = combined
    }
  }

  toString(): string {
    if (!this.maxBytes) return Buffer.concat(this.fullChunks).toString('utf8')
    const head = Buffer.concat(this.headChunks).toString('utf8')
    if (this.truncatedBytes === 0) return head + this.tailBuffer.toString('utf8')
    return `${head}\n... [已截断 ${this.truncatedBytes} 字节，共 ${this.totalBytes} 字节] ...\n${this.tailBuffer.toString('utf8')}`
  }
}

export async function runProcess(
  command: string,
  args: readonly string[],
  options: RunProcessOptions = {},
): Promise<ProcessResult> {
  const startedAt = performance.now()
  if (options.signal?.aborted) {
    const err = abortError(options.signal)
    const reason = options.signal.reason as { exitCode?: number; signal?: NodeJS.Signals } | undefined
    return {
      outcome: 'cancelled',
      code: null,
      signal: reason?.signal ?? null,
      exitCode: typeof reason?.exitCode === 'number' ? reason.exitCode : 1,
      stdout: '',
      stderr: '',
      durationMs: 0,
      error: err,
    }
  }
  if (options.timeoutMs !== undefined && options.timeoutMs <= 0) {
    return {
      outcome: 'timed_out',
      code: null,
      signal: null,
      exitCode: 124,
      stdout: '',
      stderr: '',
      durationMs: 0,
      error: new Error(`${command} 等待超时（0ms）`),
    }
  }

  const stdinMode = options.stdin ?? 'ignore'
  const stdoutMode = options.stdout ?? 'pipe'
  const stderrMode = options.stderr ?? 'pipe'
  const detached = options.detached ?? (process.platform !== 'win32' && stdinMode !== 'inherit')
  const stdio: StdioOptions = [
    stdinMode === 'inherit' ? 'inherit' : stdinMode === 'ignore' ? 'ignore' : 'pipe',
    stdoutMode === 'inherit' ? 'inherit' : stdoutMode === 'ignore' ? 'ignore' : stdoutMode === 'stderr' ? 2 : 'pipe',
    stderrMode === 'inherit' ? 'inherit' : stderrMode === 'ignore' ? 'ignore' : 'pipe',
  ]

  const child = spawn(command, [...args], {
    cwd: options.cwd,
    env: options.env,
    detached,
    stdio,
  })

  const stdoutCapture = new BoundedBuffer(options.maxCaptureBytes)
  const stderrCapture = new BoundedBuffer(options.maxCaptureBytes)

  if (child.stdout) {
    child.stdout.on('data', (chunk: Buffer) => {
      stdoutCapture.push(chunk)
      options.onStdout?.(chunk)
    })
  }
  if (child.stderr) {
    child.stderr.on('data', (chunk: Buffer) => {
      stderrCapture.push(chunk)
      options.onStderr?.(chunk)
    })
  }
  if (child.stdin) {
    child.stdin.on('error', () => {
      // Child may exit before consuming all piped stdin.
    })
    if (typeof stdinMode === 'string' || Buffer.isBuffer(stdinMode)) {
      child.stdin.end(stdinMode)
    }
  }

  let spawnError: Error | undefined
  let stopReason: 'cancelled' | 'timed_out' | undefined
  let terminating: Promise<void> | undefined

  const triggerStop = (reason: 'cancelled' | 'timed_out') => {
    if (stopReason) return
    stopReason = reason
    terminating ??= terminateProcessTree(child.pid, { detached, graceMs: options.graceMs, child }).then(() => undefined)
  }

  const onAbort = () => triggerStop('cancelled')
  options.signal?.addEventListener('abort', onAbort, { once: true })

  let timer: ReturnType<typeof setTimeout> | undefined
  if (options.timeoutMs !== undefined && Number.isFinite(options.timeoutMs)) {
    timer = setTimeout(() => triggerStop('timed_out'), options.timeoutMs)
    timer.unref?.()
  }

  const closed = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
    let settled = false
    let forceDestroyTimer: ReturnType<typeof setTimeout> | undefined
    const finish = (code: number | null, signal: NodeJS.Signals | null) => {
      if (settled) return
      settled = true
      if (forceDestroyTimer) clearTimeout(forceDestroyTimer)
      resolve({ code, signal })
    }
    child.once('error', (error) => {
      spawnError = error
      finish(null, null)
    })
    child.once('close', (code, signal) => finish(code, signal))
    child.once('exit', (code, signal) => {
      if (!child.stdout && !child.stderr) {
        finish(code, signal)
        return
      }
      // If a grandchild leaked a stdio descriptor, wait briefly after exit/kill then close streams.
      forceDestroyTimer = setTimeout(() => {
        child.stdout?.destroy()
        child.stderr?.destroy()
        finish(code, signal)
      }, 500)
      forceDestroyTimer.unref?.()
    })
  })

  if (timer) clearTimeout(timer)
  options.signal?.removeEventListener('abort', onAbort)
  if (terminating) await terminating

  const durationMs = Math.round(performance.now() - startedAt)
  const stdout = stdoutCapture.toString()
  const stderr = stderrCapture.toString()

  if (stopReason === 'cancelled') {
    const err = options.signal ? abortError(options.signal) : new Error('操作已取消')
    const reason = options.signal?.reason as { exitCode?: number; signal?: NodeJS.Signals } | undefined
    return {
      outcome: 'cancelled',
      code: closed.code,
      signal: closed.signal ?? reason?.signal ?? null,
      exitCode: typeof reason?.exitCode === 'number' ? reason.exitCode : signalExitCode(closed.signal),
      stdout,
      stderr,
      durationMs,
      error: err,
    }
  }
  if (stopReason === 'timed_out') {
    return {
      outcome: 'timed_out',
      code: closed.code,
      signal: closed.signal,
      exitCode: 124,
      stdout,
      stderr,
      durationMs,
      error: new Error(`${command} 执行超时（${options.timeoutMs}ms）`),
    }
  }
  if (spawnError) {
    return {
      outcome: 'failed',
      code: null,
      signal: null,
      exitCode: 1,
      stdout,
      stderr,
      durationMs,
      error: spawnError,
    }
  }
  if (closed.signal !== null) {
    return {
      outcome: 'failed',
      code: closed.code,
      signal: closed.signal,
      exitCode: signalExitCode(closed.signal),
      stdout,
      stderr,
      durationMs,
      error: new Error(`${command} 被信号 ${closed.signal} 终止`),
    }
  }
  if (closed.code !== 0) {
    return {
      outcome: 'failed',
      code: closed.code,
      signal: null,
      exitCode: closed.code ?? 1,
      stdout,
      stderr,
      durationMs,
    }
  }
  return {
    outcome: 'succeeded',
    code: 0,
    signal: null,
    exitCode: 0,
    stdout,
    stderr,
    durationMs,
  }
}

export async function runPipeline(
  stages: readonly PipelineStage[],
  options: {
    readonly stdin?: 'ignore' | string | Buffer
    readonly signal?: AbortSignal
    readonly timeoutMs?: number
    readonly graceMs?: number
  } = {},
): Promise<PipelineResult> {
  if (!stages.length) {
    return { outcome: 'succeeded', exitCode: 0, stdout: '', results: [] }
  }
  if (options.signal?.aborted) {
    const reason = options.signal.reason as { exitCode?: number } | undefined
    return {
      outcome: 'cancelled',
      exitCode: typeof reason?.exitCode === 'number' ? reason.exitCode : 1,
      stdout: '',
      results: [],
    }
  }

  const batchController = new AbortController()
  let firstFailure: { name: string; result: ProcessResult } | undefined
  const onParentAbort = () => batchController.abort(options.signal?.reason)
  options.signal?.addEventListener('abort', onParentAbort, { once: true })

  let timeoutTimer: ReturnType<typeof setTimeout> | undefined
  let timedOut = false
  if (options.timeoutMs !== undefined && Number.isFinite(options.timeoutMs)) {
    timeoutTimer = setTimeout(() => {
      timedOut = true
      batchController.abort(new Error(`管道执行超时（${options.timeoutMs}ms）`))
    }, options.timeoutMs)
    timeoutTimer.unref?.()
  }

  const detached = process.platform !== 'win32'
  const children: ChildProcess[] = []
  const pipes: PassThrough[] = []

  try {
    const stagePromises = stages.map((stage, index) => {
      const startedAt = performance.now()
      const isFirst = index === 0
      const isLast = index === stages.length - 1
      const stdinOpt = isFirst ? (options.stdin === undefined || options.stdin === 'ignore' ? 'ignore' : 'pipe') : 'pipe'
      const child = spawn(stage.command, [...stage.args], {
        cwd: stage.cwd,
        env: stage.env,
        detached,
        stdio: [stdinOpt, 'pipe', 'inherit'],
      })
      children.push(child)

      if (isFirst && child.stdin && (typeof options.stdin === 'string' || Buffer.isBuffer(options.stdin))) {
        child.stdin.on('error', () => {})
        child.stdin.end(options.stdin)
      }

      if (!isLast) {
        const bridge = new PassThrough()
        pipes.push(bridge)
        child.stdout?.pipe(bridge)
        bridge.on('error', () => {})
      }

      const stdoutCapture = new BoundedBuffer(undefined)
      if (isLast && child.stdout) {
        child.stdout.on('data', (chunk: Buffer) => stdoutCapture.push(chunk))
      }

      let spawnError: Error | undefined
      const promise = new Promise<{ name: string; result: ProcessResult }>((resolve) => {
        let settled = false
        let forceDestroyTimer: ReturnType<typeof setTimeout> | undefined
        const finish = (code: number | null, signal: NodeJS.Signals | null) => {
          if (settled) return
          settled = true
          if (forceDestroyTimer) clearTimeout(forceDestroyTimer)
          const durationMs = Math.round(performance.now() - startedAt)
          const stdout = isLast ? stdoutCapture.toString() : ''
          let result: ProcessResult
          if (options.signal?.aborted) {
            const reason = options.signal.reason as { exitCode?: number; signal?: NodeJS.Signals } | undefined
            result = {
              outcome: 'cancelled',
              code,
              signal: signal ?? reason?.signal ?? null,
              exitCode: typeof reason?.exitCode === 'number' ? reason.exitCode : signalExitCode(signal),
              stdout,
              stderr: '',
              durationMs,
              error: abortError(options.signal),
            }
          } else if (timedOut) {
            result = {
              outcome: 'timed_out',
              code,
              signal,
              exitCode: 124,
              stdout,
              stderr: '',
              durationMs,
              error: new Error(`管道执行超时（${options.timeoutMs}ms）`),
            }
          } else if (spawnError) {
            result = { outcome: 'failed', code: null, signal: null, exitCode: 1, stdout, stderr: '', durationMs, error: spawnError }
          } else if (signal !== null) {
            result = {
              outcome: 'failed',
              code,
              signal,
              exitCode: signalExitCode(signal),
              stdout,
              stderr: '',
              durationMs,
              error: new Error(`${stage.name} 被信号 ${signal} 终止`),
            }
          } else if (code !== 0) {
            result = { outcome: 'failed', code, signal: null, exitCode: code ?? 1, stdout, stderr: '', durationMs }
          } else {
            result = { outcome: 'succeeded', code: 0, signal: null, exitCode: 0, stdout, stderr: '', durationMs }
          }
          if (result.outcome !== 'succeeded' && !batchController.signal.aborted) {
            firstFailure = { name: stage.name, result }
            batchController.abort(result.error ?? new Error(`${stage.name} failed (${result.exitCode})`))
          }
          resolve({ name: stage.name, result })
        }
        child.once('error', (error) => {
          spawnError = error
          finish(null, null)
        })
        child.once('close', (code, signal) => finish(code, signal))
        child.once('exit', (code, signal) => {
          if (!child.stdout) {
            finish(code, signal)
            return
          }
          forceDestroyTimer = setTimeout(() => {
            child.stdout?.destroy()
            finish(code, signal)
          }, 500)
          forceDestroyTimer.unref?.()
        })
      })

      return { child, promise, index }
    })

    for (let i = 0; i < stagePromises.length - 1; i++) {
      const nextChild = stagePromises[i + 1]!.child
      const bridge = pipes[i]!
      if (nextChild.stdin) {
        nextChild.stdin.on('error', () => {})
        bridge.pipe(nextChild.stdin)
      }
    }

    let terminatingAll: Promise<void> | undefined
    const stopAllChildren = () => {
      terminatingAll ??= Promise.all(
        children.map((child) => terminateProcessTree(child.pid, { detached, graceMs: options.graceMs, child })),
      ).then(() => undefined)
    }
    if (batchController.signal.aborted) stopAllChildren()
    else batchController.signal.addEventListener('abort', stopAllChildren, { once: true })

    const results = await Promise.all(stagePromises.map((entry) => entry.promise))
    if (terminatingAll) await terminatingAll

    const failed = firstFailure ?? results.find((entry) => entry.result.outcome !== 'succeeded')
    if (failed) {
      return {
        outcome: options.signal?.aborted ? 'cancelled' : timedOut ? 'timed_out' : failed.result.outcome,
        exitCode: options.signal?.aborted
          ? ((options.signal.reason as { exitCode?: number } | undefined)?.exitCode ?? failed.result.exitCode)
          : timedOut
            ? 124
            : failed.result.exitCode,
        stdout: '',
        failedStage: failed.name,
        results,
      }
    }
    return {
      outcome: 'succeeded',
      exitCode: 0,
      stdout: results.at(-1)?.result.stdout ?? '',
      results,
    }
  } finally {
    if (timeoutTimer) clearTimeout(timeoutTimer)
    options.signal?.removeEventListener('abort', onParentAbort)
    for (const pipe of pipes) pipe.destroy()
  }
}
