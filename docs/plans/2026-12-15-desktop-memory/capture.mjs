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
  return { pid, start: Number(fields[19]), cpuTicks: Number(fields[11]) + Number(fields[12]) }
}

function metric(source, name) {
  const value = source.match(new RegExp('^' + name + ':\\s*(\\d+)', 'm'))
  if (!value) throw Error('Missing ' + name)
  return Number(value[1])
}

function measure(pid, classify) {
  const stat = identity(pid)
  const root = '/proc/' + pid
  const role = classify(readlinkSync(root + '/exe'), read(root + '/cmdline').split('\0'))
  const memory = read(root + '/smaps_rollup')
  const readBytes = metric(read(root + '/io'), 'read_bytes')
  if (identity(pid).start !== stat.start) throw Error('PID reused')
  return { ...stat, role, pss: metric(memory, 'Pss'), swap: metric(memory, 'SwapPss'), readBytes }
}

function classifier({ desktop, host, external = [] }) {
  const app = desktop && realpathSync(desktop)
  const tools = new Set(external.map((path) => realpathSync(path)))
  return (exe, args) => {
    if (args.includes('--desktop-host') && exe === app) return 'host'
    if (host && args.includes(host)) return 'host'
    if (tools.has(exe)) return 'external'
    if (exe !== app) return 'unknown'
    const kind = args.join(' ').match(/(?:^|\s)(--type=[^\s]+)/)?.[1]
    if (kind === '--type=renderer') return 'renderer'
    if (kind === '--type=gpu-process') return 'gpu'
    return kind ? 'helper' : 'main'
  }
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
  const root = scopePath(config.scope)
  const classify = classifier(config)
  const additional = (config.externalScopes ?? []).map(scopePath)
  const inventory = () => {
    const app = members(root)
    const external = new Set()
    for (const path of additional) members(path, external)
    if ([...external].some((pid) => app.has(pid))) throw Error('Overlapping scopes')
    const roles = new Map()
    for (const pid of app) roles.set(pid, classify)
    for (const pid of external) roles.set(pid, () => 'external')
    return roles
  }
  const required = config.desktop ? ['main', 'renderer', 'host'] : ['host']
  const history = new Map()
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
      const before = inventory()
      for (const [pid, roleOf] of before) {
        try {
          const proc = measure(pid, roleOf)
          row.processes.push(proc)
          if (proc.role === 'unknown') row.errors.push('unclassified:' + pid)
        } catch (error) {
          row.errors.push(pid + ':' + (error.code ?? error.message))
        }
      }
      const after = inventory()
      if (before.size !== after.size || [...before.keys()].some((pid) => !after.has(pid)))
        row.errors.push('scope changed')
    } catch (error) {
      row.errors.push('scope:' + (error.code ?? error.message))
    }

    for (const role of required) {
      const ids = row.processes
        .filter((p) => p.role === role)
        .map((p) => p.pid + ':' + p.start)
        .sort()
        .join(',')
      if (!ids) row.errors.push('missing:' + role)
      else {
        if (history.has(role) && history.get(role) !== ids) row.errors.push('changed:' + role)
        history.set(role, ids)
      }
    }
    if (phase === 'active' && config.desktop && !row.processes.some((p) => p.role === 'external')) {
      row.errors.push('missing:external')
    }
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
      emit({ type: 'summary', unit: 'MiB', report: summarize(samples) })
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
