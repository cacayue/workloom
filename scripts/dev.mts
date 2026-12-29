import { pnpmCommand } from './lib/repo.mts'
import { signalExitCode, terminateProcessTree } from './lib/process.mts'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { get } from 'node:http'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

const launchId = randomUUID()
const host = '127.0.0.1'
const port = Number(process.env.PORT ?? 3775)
const posix = process.platform !== 'win32'
const children: ReturnType<typeof spawn>[] = []
const shutdown = new AbortController()

function stop(code: number, message?: string) {
  if (shutdown.signal.aborted) return
  if (message) console.error(`[dev] ${message}`)
  process.exitCode = code
  shutdown.abort()
}

function start(workspace: string, args: string[] = []) {
  const child = spawn(...pnpmCommand(['--filter', workspace, 'dev', ...args]), {
    env: workspace === 'server' ? { ...process.env, WORKLOOM_DEV_LAUNCH: launchId } : process.env,
    detached: posix,
    stdio: 'inherit',
  })
  children.push(child)
  child.once('error', error => stop(1, `${workspace}: ${error.message}`))
  child.once('exit', (code, signal) => {
    if (workspace === 'desktop' && code === 0) stop(0)
    else stop(code || 1, `${workspace} exited (${signal ?? code})`)
  })
}

function checkServerPort() {
  return new Promise((resolve, reject) => {
    const socket = createServer().once('error', reject)
    socket.listen(port, host, () => socket.close(resolve))
  })
}

function probeHealth(signal: AbortSignal) {
  return new Promise(resolve => {
    const request = get({
      host, port, path: '/healthz', agent: false,
      signal: AbortSignal.any([signal, AbortSignal.timeout(1_000)]),
    }, response => {
      response.resume()
      resolve(response.statusCode === 200 && response.headers['x-workloom-launch'] === launchId)
    })
    request.once('error', () => resolve(false))
  })
}

async function cleanUp() {
  for (const child of children) {
    if (!child.pid) continue
    const ok = await terminateProcessTree(child.pid, { detached: posix, child })
    if (!ok) {
      if (!posix && (child.exitCode !== null || child.signalCode !== null)) {
        console.warn('[dev] 启动进程已退出，无法确认 Windows 子进程树已清理：', child.pid)
      } else {
        console.error('[dev] 无法确认子进程树已停止：', child.pid)
        process.exitCode = 1
      }
    }
  }
}

process.on('SIGINT', () => stop(signalExitCode('SIGINT')))
process.on('SIGTERM', () => stop(signalExitCode('SIGTERM')))

try {
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('PORT must be an integer between 1 and 65535')
  }
  await checkServerPort()
  shutdown.signal.throwIfAborted()
  console.log(`[dev] starting server on ${host}:${port}`)
  start('server')

  const signal = AbortSignal.any([shutdown.signal, AbortSignal.timeout(30_000)])
  while (!(await probeHealth(signal))) await delay(100, undefined, { signal })

  signal.throwIfAborted()
  console.log('[dev] server ready; starting desktop')
  const desktopArgs = process.argv[2] === '--' ? process.argv.slice(3) : process.argv.slice(2)
  start('desktop', desktopArgs)
  await once(shutdown.signal, 'abort')
} catch (error) {
  stop(1, error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')
    ? `timed out waiting for http://${host}:${port}/healthz`
    : error instanceof Error ? error.message : String(error))
} finally {
  await cleanUp()
}
