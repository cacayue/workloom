// Linux cgroup v2. Read only the experiment's scopes; never scan the user's process list.
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, readlinkSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { release, arch } from 'node:os'

const read = (file) => readFileSync(file, 'utf8')
const period = 5000
const phases = ['blank', 'history', 'active', 'rest', 'transition']
const mib = (kib) => Number((kib / 1024).toFixed(2))

function scopePath(name) {
  if (!/^f7a-[a-z0-9-]+\.scope$/.test(name)) throw Error('Expected an isolated f7a-*.scope')
  const path = execFileSync('systemctl', ['--user', 'show', '-p', 'ControlGroup', '--value', name], {
    encoding: 'utf8',
  }).trim()
  if (!path.endsWith('/' + name)) throw Error('Inactive scope: ' + name)
  return join('/sys/fs/cgroup', path)
}

function members(dir, result = new Set()) {
  for (const pid of read(join(dir, 'cgroup.procs')).split(/\s+/)) if (pid) result.add(Number(pid))
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) members(join(dir, entry.name), result)
  }
  return result
}

function identity(pid) {
  const stat = read('/proc/' + pid + '/stat')
  // comm can contain spaces and parentheses; fields after it start with state (3).
  const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
  return {
    pid,
    ppid: Number(fields[1]),
    start: Number(fields[19]),
    cpuTicks: Number(fields[11]) + Number(fields[12]),
  }
}

function metric(source, name) {
  const value = source.match(new RegExp('^' + name + ':\\s*(\\d+)', 'm'))
  if (!value) throw Error('Missing ' + name)
  return Number(value[1])
}

function measure(pid, scope, classify) {
  const stat = identity(pid)
  const root = '/proc/' + pid
  const attribution = classify(scope, readlinkSync(root + '/exe'), read(root + '/cmdline').split('\0'))
  const memory = read(root + '/smaps_rollup')
  const readBytes = metric(read(root + '/io'), 'read_bytes')
  if (identity(pid).start !== stat.start) throw Error('PID reused')
  return {
    ...stat,
    scope,
    ...attribution,
    pss: metric(memory, 'Pss'),
    swap: metric(memory, 'SwapPss'),
    readBytes,
  }
}

function classifier({ scope, desktop, host, external = [] }) {
  const app = desktop && realpathSync(desktop)
  const tools = external.map((path) => realpathSync(path))
  return (unit, exe, args) => {
    // Emit only the matched rule, not argv, paths, or arbitrary --type values.
    if (unit !== scope) return { role: 'external', basis: 'external-scope' }
    if (args.includes('--desktop-host') && exe === app)
      return { role: 'host', basis: 'desktop:--desktop-host' }
    if (host && args.includes(host)) return { role: 'host', basis: 'configured-host-arg' }
    const tool = tools.indexOf(exe)
    if (tool >= 0) return { role: 'external', basis: 'external-exe:' + tool }
    if (exe !== app) return { role: 'unknown', basis: 'unmatched' }
    // Electron rewrites child argv into a single space-separated process title.
    const kind = args.join(' ').match(/(?:^|\s)--type=([^\s]+)/)?.[1]
    if (!kind) return { role: 'main', basis: 'desktop:no-type' }
    if (kind === 'renderer') return { role: 'renderer', basis: 'desktop:renderer' }
    if (kind === 'gpu-process') return { role: 'gpu', basis: 'desktop:gpu-process' }
    return {
      role: 'helper',
      basis: 'desktop:' + (['zygote', 'utility'].includes(kind) ? kind : 'other-type'),
    }
  }
}

// Check direct children of every thread without inspecting unrelated processes.
function children(pid) {
  const tasks = '/proc/' + pid + '/task'
  const result = new Set()
  for (const tid of readdirSync(tasks)) {
    for (const child of read(join(tasks, tid, 'children')).split(/\s+/)) if (child) result.add(Number(child))
  }
  return result
}

function distribution(rows, key) {
  const values = rows.map((row) => row[key]).sort((a, b) => a - b)
  if (!values.length) return null
  const at = (p) => mib(values[Math.ceil(values.length * p) - 1])
  return { p50: at(0.5), p95: at(0.95), max: at(1) }
}

export function summarize(samples) {
  const report = {}
  for (const phase of ['all', ...phases]) {
    const section = samples.filter((row) => phase === 'all' || row.phase === phase)
    const valid = section.filter((row) => row.app != null)
    const grid = valid.filter((row) => row.kind === 'grid')
    report[phase] = {
      n: grid.length,
      gaps: section.filter((row) => row.app == null).length,
      app: distribution(grid, 'app'),
      total: distribution(grid, 'total'),
      swap: distribution(grid, 'swap'),
      peakWithMarks: distribution(valid, 'app')?.max ?? null,
    }
  }
  return report
}

export function capture(config, phase, emit) {
  if (!phases.includes(phase)) throw Error('Missing phase')
  const externalScopes = config.externalScopes ?? []
  const scopes = [config.scope, ...externalScopes].map((name) => [name, scopePath(name)])
  const classify = classifier(config)
  const inventory = (errors) => {
    const units = new Map()
    for (const [name, path] of scopes) {
      let pids
      try {
        pids = members(path)
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
        errors.push('missing-scope:' + name)
        continue
      }
      for (const pid of pids) {
        if (units.has(pid)) throw Error('Overlapping scopes')
        units.set(pid, name)
      }
    }
    return units
  }
  const required = config.desktop ? ['main', 'renderer', 'host', 'gpu', 'helper'] : ['host']
  let previous
  const samples = []
  const begin = performance.now()
  let due = begin
  let timer
  emit({
    type: 'start',
    at: new Date().toISOString(),
    linux: release(),
    arch: arch(),
    period,
    ticksPerSecond: Number(execFileSync('getconf', ['CLK_TCK'])),
    scope: config.scope,
    externalScopes,
    externalExeCount: config.external?.length ?? 0,
    required,
  })

  function record(row) {
    samples.push({ phase: row.phase, kind: row.kind, app: row.app, total: row.total, swap: row.swap })
    emit(row)
  }

  function sample(kind) {
    const now = performance.now()
    const row = { phase, kind, ms: Math.round(now - begin), errors: [], processes: [] }
    try {
      const before = inventory(row.errors)
      row.members = Object.fromEntries(before)
      const descendants = new Set()
      for (const [pid, scope] of before) {
        try {
          const proc = measure(pid, scope, classify)
          row.processes.push(proc)
          if (proc.role === 'unknown') row.errors.push('unclassified:' + pid)
          for (const child of children(pid)) descendants.add(child)
        } catch (error) {
          row.errors.push(pid + ':' + (error.code ?? error.message))
        }
      }
      const after = inventory(row.errors)
      if (before.size !== after.size || [...before].some(([pid, scope]) => after.get(pid) !== scope))
        row.errors.push('scope changed')
      row.errors = [...new Set(row.errors)]
      row.outside = [...descendants].filter((pid) => !after.has(pid))
      if (row.outside.length) row.errors.push('child outside inventory or exited')
      if (before.size === row.processes.length) {
        const current = new Set(row.processes.map((p) => [p.role, p.scope, p.pid, p.start].join(':')))
        row.entered = [...current].filter((id) => !previous?.has(id))
        row.left = previous ? [...previous].filter((id) => !current.has(id)) : []
        if (previous && (row.entered.length || row.left.length)) row.errors.push('membership changed')
        previous = current
      }
    } catch (error) {
      row.errors.push('scope:' + (error.code ?? error.message))
    }

    for (const role of required) {
      if (!row.processes.some((p) => p.role === role)) row.errors.push('missing:' + role)
    }
    if (
      phase === 'active' &&
      (config.desktop || externalScopes.length || config.external?.length) &&
      !row.processes.some((p) => p.role === 'external')
    )
      row.errors.push('missing:external')
    if (!row.errors.length) {
      const app = row.processes.filter((p) => p.role !== 'external')
      row.app = app.reduce((n, p) => n + p.pss, 0)
      row.total = row.processes.reduce((n, p) => n + p.pss, 0)
      row.swap = app.reduce((n, p) => n + p.swap, 0)
    }
    row.duration = Math.round(performance.now() - now)
    record(row)
  }

  function tick() {
    const now = performance.now()
    if (now >= due) {
      while (now - due >= period) {
        record({ phase, kind: 'gap', ms: Math.round(due - begin), errors: ['missed interval'] })
        due += period
      }
      sample('grid')
      due += period
    }
    timer = setTimeout(tick, Math.max(1, due - performance.now()))
  }
  tick()
  return {
    mark(next) {
      if (next !== 'peak') {
        if (!phases.includes(next)) throw Error('Unknown phase: ' + next)
        phase = next
      }
      sample('mark')
    },
    finish() {
      clearTimeout(timer)
      emit({
        type: 'summary',
        ms: Math.round(performance.now() - begin),
        unit: 'MiB',
        report: summarize(samples),
      })
    },
  }
}

if (import.meta.main) {
  const [file, phase] = process.argv.slice(2)
  const input = createInterface({ input: process.stdin })
  const run = capture(JSON.parse(read(file)), phase, (row) => console.log(JSON.stringify(row)))
  try {
    for await (const line of input) {
      if (line.trim() === 'end') break
      run.mark(line.trim())
    }
  } finally {
    run.finish()
  }
}
