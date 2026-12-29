import { report } from './lib/report.mts'
import { evaluateCommitGuard } from './flow-context.mts'
import { classifySkillRequest, loadSkillInvocations } from './skill-invocation.mts'
import { linkProblems, frontmatter } from './lib/markdown.mts'
import { createSignalAbortController, runProcess } from './lib/process.mts'
import { cliOptions } from './lib/repo.mts'
import { cpSync, lstatSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const root = fileURLToPath(new URL('../', import.meta.url))
const skillRoot = join(root, '.agents/skills')
const archive = join(root, 'SourceProject/skills/README.md')
const rootSkills = new Set(['plan', 'build', 'verify', 'evolve', 'debug'])
const themes = new Set(['workloom', 'tools'])
const preservedNonSkillDirs = new Map([['delivery-operations','pi-agent-cli']])
const rootFiles = ['AGENTS.md', 'README.md', 'SKILLS_INDEX.md', 'CATALOG.md', 'sources.json']
const blockedTerms = /66cafe|docs2\/|\.gos\/|CONSTITUTION\.md|openspec|rd-harness/i
import { entries, exists as existsSync, read, writeFileAtomic } from './lib/inputs.mts'

function files(path: string): string[] {
  return entries(path).flatMap((entry) => {
    const child = join(path, entry.name)
    if (entry.isSymbolicLink()) throw new Error(`Unexpected symbolic link: ${child}`)
    if (entry.isDirectory() && entry.name === 'node_modules') {
      throw new Error(`Unexpected dependency directory in skills: ${child}（自维护技能脚本优先零依赖纯 .mts，禁止残留 node_modules）`)
    }
    return entry.isDirectory() ? files(child) : [child]
  })
}

function catalog(paths: string[], directory: string) {
  const row = (path: string) => {
    const header = frontmatter(read(join(directory, path)))?.[1] ?? ''
    const name = header.match(/^name:\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, '')
    const raw = header.match(/^description:[ \t]*(.*(?:\n[ \t]+[^\n]*)*)/m)?.[1]
    if (!name || !raw) throw new Error(`Missing skill metadata: ${path}`)
    const summary = raw.replace(/^[>|][-+]?\s*/, '').replace(/\s+/g, ' ').trim().replaceAll('|', '\\|')
    return `| \`${name}\` | ${summary} | [入口](${path}) |`
  }
  const sections = [
    ['verbs', [...rootSkills].map(skill => skill+'/SKILL.md')] as const,
    ...[...themes].map(theme => [theme,paths.filter(p => p.startsWith(theme+'/'))] as const),
  ].map(([title,entries]) => [`## ${title}`, '', '| Skill | 用途 | 入口 |', '| --- | --- | --- |', ...entries.map(row)].join('\n'))
  return '# Workloom 活动技能目录\n\n按[任务索引](SKILLS_INDEX.md)选入口。使用 `pnpm skills:check --write-catalog` 更新本目录。\n\n' + sections.join('\n\n') + '\n'
}

type Source = { id: string; repo: string; ref: string; license: string; mappings: { from: string; to: string; mode?: 'reference-stub' | 'locked' }[] }

function loadSources(directory: string) {
  const data: Source[] = JSON.parse(read(join(directory, 'sources.json')))
  const ids = new Set()
  const targets = new Set()
  for (const source of data) {
    if (!/^[\w-]+$/.test(source.id) || ids.has(source.id) ||
        !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(source.repo) ||
        !/^[a-f0-9]{40}$/.test(source.ref) || !source.license || !source.mappings.length) {
      throw new Error(`Invalid source: ${source.id}`)
    }
    ids.add(source.id)
    for (const { from, to, mode } of source.mappings) {
      const [theme, skill, ...extra] = to.split('/')
      if (!theme || !skill || !themes.has(theme) || !/^[\w-]+$/.test(skill) || extra.length || targets.has(to) ||
          (mode !== undefined && mode !== 'locked' && mode !== 'reference-stub') ||
          !existsSync(join(directory, to, 'SKILL.md')) ||
          !(from === '.' || /^[\w.-]+(?:\/[\w.-]+)*$/.test(from) && !from.split('/').some((part: string) => part === '.' || part === '..' || part === '.git'))) {
        throw new Error(`Invalid mapping: ${source.id}: ${from} → ${to}`)
      }
      targets.add(to)
    }
  }
  return data
}

function checkRoutes(directory: string, expectedCatalog: string, sources: Source[]) {
  const errors: string[] = []
  const catalog = loadSkillInvocations(directory, expectedCatalog, sources)
  type Target = { primary_path: string }
  const graph: { lanes: Record<string, { skills: Record<string, Target> }>; orthogonal_addons: Record<string, Target>; next: Record<string, string[]> } =
    JSON.parse(read(join(root, '.agents/servers/decision-router/routing-graph.json')))
  const lanes = Object.values(graph.lanes)
  for (const [name, target] of [...lanes.flatMap(lane => Object.entries(lane.skills)), ...Object.entries(graph.orthogonal_addons)]) {
    if (!catalog.some(entry => !entry.stub && entry.primary_path === target.primary_path && [entry.skill, entry.shortName].includes(name)))
      errors.push('Invalid routing-graph target: ' + name + ' → ' + target.primary_path)
  }
  const reachablePaths = new Set([...lanes.flatMap(lane => Object.values(lane.skills)), ...Object.values(graph.orthogonal_addons)].map(target => target.primary_path))
  for (const entry of catalog) if (!reachablePaths.has(entry.primary_path)) errors.push('Unreachable skill: ' + entry.skill)
  type BenchCase = { id: string; text: string; stage?: string; context?: { branch: string; files: string[] }; expect: { lane?: string; skill?: string; addon?: string; action?: string } }
  const cases: BenchCase[] = JSON.parse(read(join(root, '.agents/servers/decision-router/bench-cases.json')))
  for (const { id, text, stage, context, expect: { lane, skill, addon, action } } of cases) {
    if (stage) {
      if (lane || skill || addon || (action && !Object.hasOwn(graph.next, action))) errors.push(id + ': unreachable stage expectation')
      continue
    }
    if (action) errors.push(id + ': action requires a stage')
    if (!lane && !skill && !addon) continue
    const directFix = context && context.files.length > 0 && evaluateCommitGuard(context.branch, context.files, []).track === 'DIRECT_FIX'
    const { direct, interrupted, bypass, excluded, gates } = classifySkillRequest(text, catalog, directFix)
    if (interrupted || bypass) {
      if (interrupted || lane || addon || direct?.skill !== skill) errors.push(id + ': unreachable direct route')
      continue
    }
    const candidates = lane ? [graph.lanes[lane]] : lanes
    const reachable = candidates.some(l => l && Object.entries(l.skills).some(([key, target]) =>
      (!skill || key === skill) && !excluded.has(target.primary_path) &&
      (key !== 'workloom-test' || gates.test_auth) && (!gates.ui_signoff || key === 'workloom-ui-design')))
    if (!reachable) errors.push(id + ': unreachable route ' + [lane, skill].filter(Boolean).join('/'))
    if (addon && (!Object.hasOwn(graph.orthogonal_addons, addon) || excluded.has(graph.orthogonal_addons[addon]!.primary_path)))
      errors.push(id + ': unreachable addon ' + addon)
  }
  return errors
}

export function checkSkills(directory = skillRoot, writeCatalog = false) {
  const all = files(directory)
  const paths = all.filter((file: string) => basename(file) === 'SKILL.md').map((file: string) => relative(directory, file).split(sep).join('/')).sort()
  const errors = []
  const top = entries(directory)
  const unexpected = top.filter((entry) => entry.isDirectory() ? !preservedNonSkillDirs.has(entry.name) && !themes.has(entry.name) && !rootSkills.has(entry.name) : !rootFiles.includes(entry.name))
  const singles = top.filter((entry) => entry.isDirectory() && !rootSkills.has(entry.name) && paths.includes(entry.name + '/SKILL.md'))
  const zombies = top.filter((entry) => entry.isDirectory() && !preservedNonSkillDirs.has(entry.name) && !paths.some((path: string) => path.startsWith(entry.name + '/')))
  for (const [parent, child] of preservedNonSkillDirs) {
    const items = entries(join(directory,parent))
    if (items.length !== 1 || items[0]?.name !== child || !items[0].isDirectory() ||
        paths.some(path => path.startsWith(parent+'/'))) errors.push('Expected only a non-skill runtime at '+parent+'/'+child)
  }
  for (const entry of unexpected) errors.push(`Unexpected top-level entry: ${entry.name}`)
  for (const skill of rootSkills) {
    const matched = paths.filter((path: string) => path.startsWith(skill + '/'))
    if (matched.length !== 1 || matched[0] !== `${skill}/SKILL.md`) errors.push(`${skill}: expected single root SKILL.md`)
  }
  for (const theme of themes) if (!top.some(e => e.isDirectory() && e.name === theme)) errors.push('Missing theme: ' + theme)
  if (singles.length || zombies.length) errors.push(`${singles.length} unexpected top-level single skills; ${zombies.length} empty themes`)
  const expected = catalog(paths, directory)
  const catalogPath = join(directory, 'CATALOG.md')
  if (!writeCatalog && read(catalogPath) !== expected) errors.push('CATALOG.md is stale; run pnpm skills:check --write-catalog')
  const sources = loadSources(directory)
  errors.push(...checkRoutes(directory, expected, sources))
  const externalPrefixes = sources.flatMap((source) => source.mappings.map((mapping) => mapping.to + '/'))
  const locate = (target:string) => target === skillRoot || target.startsWith(skillRoot + sep)
    ? join(directory,relative(skillRoot,target)) : target
  for (const file of [...all, archive]) {
    if (/\.(?:png|webp|jpe?g|gif|ico|woff2?|ttf|zip|pdf|gz|wasm)$/i.test(file)) continue
    const content = file === catalogPath && writeCatalog ? expected : read(file)
    if (file !== archive && basename(file) !== 'LICENSE' && blockedTerms.test(content)) errors.push(`Legacy term: ${file}`)
    if (!file.endsWith('.md')) continue
    const logical = file === archive ? file : join(skillRoot, relative(directory, file))
    const relSkill = file === archive ? '' : relative(directory, file).split(sep).join('/')
    const checkAnchors = file !== archive &&
      !relSkill.includes('/resources/upstream/') &&
      !externalPrefixes.some((prefix) => relSkill.startsWith(prefix))
    for (const {kind,url} of linkProblems(logical,content,checkAnchors,locate)) {
      errors.push(`Broken ${kind}: ${relative(root,logical)} → ${url}`)
    }
  }
  if (errors.length) throw new Error(errors.join('\n'))
  if (writeCatalog) writeFileAtomic(catalogPath, expected)
  const mappings = sources.reduce((total, source) => total + source.mappings.length, 0)
  report('log', `${paths.length} SKILL.md = ${paths.length} catalog rows; ${rootSkills.size} verbs; ${themes.size} themes; 0 unexpected top-level single skills; 0 zombie directories; 0 broken links; 0 blocked project, tooling or path terms; ${mappings} mappings valid`)
}

async function sync(allSources: Source[], sources: Source[], { latest, dryRun, signal }: { latest: boolean | undefined; dryRun: boolean | undefined; signal?: AbortSignal }) {
  const temp = mkdtempSync(join(tmpdir(), 'workloom-skills-'))
  const candidate = join(temp, 'candidate')
  const git = async (directory: string, ...args: string[]) => {
    const res = await runProcess('git', ['-C', directory, ...args], {
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
      timeoutMs: 60_000,
      ...(signal ? { signal } : {}),
    })
    if (res.outcome !== 'succeeded') {
      const err = new Error(res.stderr.trim() || res.error?.message || `git ${args[0] ?? ''} 失败 (${res.exitCode})`) as Error & { exitCode?: number }
      if (res.outcome === 'cancelled' || res.outcome === 'timed_out') err.exitCode = res.exitCode
      throw err
    }
    return res.stdout.trim()
  }
  try {
    cpSync(skillRoot, candidate, { recursive: true })
    for (const source of sources) {
      for (const { to, mode } of source.mappings) if (mode) console.log('Skipped ' + source.id + ': ' + to + ' (' + mode + ')')
      if (source.mappings.every(m => m.mode)) continue
      const checkout = join(temp, source.id)
      mkdirSync(checkout)
      await git(checkout, 'init', '--quiet')
      await git(checkout, 'fetch', '--quiet', '--depth=1', '--', source.repo, latest ? 'HEAD' : source.ref)
      await git(checkout, 'checkout', '--quiet', '--detach', 'FETCH_HEAD')
      source.ref = await git(checkout, 'rev-parse', 'HEAD')
      for (const { from, to, mode } of source.mappings) {
        if (mode) continue
        const origin = join(checkout, from)
        if (!existsSync(join(origin, 'SKILL.md'))) throw new Error(`Missing upstream skill: ${source.id}:${from}`)
        const destination = join(candidate, to)
        const entry = join(destination, 'SKILL.md')
        const name = read(entry).match(/^name:[ \t]*[^\r\n]+/m)?.[0]
        cpSync(origin, destination, {
          recursive: true,
          filter: (path) => {
            if (['.git', '.github'].includes(basename(path)) || basename(path).endsWith('-adapter.md')) return false
            if (lstatSync(path).isSymbolicLink()) throw new Error(`Unexpected upstream symlink: ${path}`)
            return true
          },
        })
        const upstream = read(entry)
        const adapted = upstream.replace(/^name:[ \t]*[^\r\n]+/m, (line) => name ?? line)
        writeFileAtomic(entry, adapted)
        console.log(`${dryRun ? 'Would sync' : 'Prepared'} ${source.id}@${source.ref}: ${from} → ${to}`)
      }
    }
    writeFileAtomic(join(candidate, 'sources.json'), JSON.stringify(allSources, null, 2) + '\n')
    checkSkills(candidate, true)
    if (dryRun) return
    for (const source of sources) {
      for (const { to, mode } of source.mappings) if (!mode) cpSync(join(candidate, to), join(skillRoot, to), { recursive: true })
    }
    for (const name of ['sources.json', 'CATALOG.md']) writeFileAtomic(join(skillRoot, name), read(join(candidate, name)))
    checkSkills(skillRoot, false)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const controller = createSignalAbortController()
  const [command, ...args] = process.argv.slice(2).filter((arg) => arg !== '--')
  try {
    if (command === 'check' && args.every((arg) => arg === '--write-catalog')) {
      checkSkills(skillRoot, args.includes('--write-catalog'))
    } else if (command === 'sync') {
      const { values } = parseArgs({
        args,
        options: cliOptions(['source'], ['latest', 'dry-run']),
      })
      const allSources = loadSources(skillRoot)
      const selected = allSources.filter((source) => !values.source || values.source === source.id)
      if (!selected.length) throw new Error(`Unknown source: ${values.source}`)
      await sync(allSources, selected, { latest: values.latest, dryRun: values['dry-run'], signal: controller.signal })
    } else {
      console.error('Usage: sync-skills.mts check [--write-catalog] | sync [--source <id>] [--latest] [--dry-run]')
      process.exitCode = 2
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    const code = (error as { exitCode?: number } | undefined)?.exitCode
    process.exitCode = controller.receivedSignal()
      ? controller.exitCode(1)
      : typeof code === 'number' && code !== 0
        ? code
        : 1
  } finally {
    if (controller.receivedSignal() && (!process.exitCode || process.exitCode === 0)) {
      process.exitCode = controller.exitCode(1)
    }
    controller.dispose()
  }
}
