import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { get } from 'node:http'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

const host = '127.0.0.1'
const port = Number(process.env.PORT ?? 3775)
const posix = process.platform !== 'win32'
const npmExecPath = !posix && process.env.npm_execpath ? process.env.npm_execpath : null
const pnpmCommand = posix
  ? { cmd: 'pnpm', prefixArgs: [] }
  : npmExecPath && /\.[cm]?js$/i.test(npmExecPath)
    ? { cmd: process.execPath, prefixArgs: [npmExecPath] }
    : { cmd: npmExecPath ?? 'pnpm.exe', prefixArgs: [] }
const children: ReturnType<typeof spawn>[] = []
const shutdown = new AbortController()

function stop(code: number, message?: string) {
  if (shutdown.signal.aborted) return
  if (message) console.error(`[dev] ${message}`)
  process.exitCode = code
  shutdown.abort()
}

function start(workspace: string, args: string[] = []) {
  const child = spawn(pnpmCommand.cmd, [...pnpmCommand.prefixArgs, '--filter', workspace, 'dev', ...args], {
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
      resolve(response.statusCode !== undefined && response.statusCode >= 200 && response.statusCode < 300)
    })
    request.once('error', () => resolve(false))
  })
}

function signalGroup(pid: number, signal: NodeJS.Signals | 0) {
  try {
    process.kill(-pid, signal)
    return true
  } catch (error) {
    if (!(error instanceof Error && 'code' in error) || error.code !== 'ESRCH') throw error
    return false
  }
}

async function cleanUp() {
  const pids = children.flatMap(child => child.pid ? [child.pid] : [])
  if (!posix) {
    // shortcut: taskkill needs a live parent; use job objects if Windows tree ownership is required.
    for (const pid of pids) spawnSync('taskkill', ['/pid', String(pid), '/t', '/f'], { stdio: 'ignore' })
    return
  }

  // Watch workers can outlive their pnpm launcher, so signal its group even after an exit.
  let active = pids.filter(pid => signalGroup(pid, 'SIGTERM'))
  for (let attempt = 0; active.length && attempt < 40; attempt++) {
    await delay(50)
    active = active.filter(pid => signalGroup(pid, 0))
  }
  for (const pid of active) signalGroup(pid, 'SIGKILL')
}

process.on('SIGINT', () => stop(130))
process.on('SIGTERM', () => stop(143))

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
