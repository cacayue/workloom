import { evaluateCommitGuard } from './flow-context.mts'
import { classifySkillRequest, loadSkillInvocations } from './skill-invocation.mts'
import { createAnchorChecker, relativeMarkdownLinks, sameFileMarkdownAnchors } from './markdown-links.mts'
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const root = fileURLToPath(new URL('../', import.meta.url))
const skillRoot = join(root, '.agents/skills')
const archive = join(root, 'SourceProject/skills/README.md')
const rootSkills = new Set(['workloom-guide'])
const themes = new Map(Object.entries({
  workloom: 8,
  'delivery-operations': 8,
  'thinking-and-planning': 12,
  'architecture-and-engineering': 16,
  'frontend-and-design': 6,
  'quality-and-rigor': 16,
  'skill-maintenance': 4,
}))
const rootFiles = ['AGENTS.md', 'README.md', 'SKILLS_INDEX.md', 'CATALOG.md', 'sources.json']
const legacy = /66cafe|docs2\/|\.gos\/|CONSTITUTION\.md|openspec|rd-harness/i
const read = (path: string) => readFileSync(path, 'utf8')
const entries = (path: string) => readdirSync(path, { withFileTypes: true })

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
    const frontmatter = read(join(directory, path)).split(/^---\s*$/m)[1] ?? ''
    const name = frontmatter.match(/^name:\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, '')
    const raw = frontmatter.match(/^description:[ \t]*(.*(?:\n[ \t]+[^\n]*)*)/m)?.[1]
    if (!name || !raw) throw new Error(`Missing skill metadata: ${path}`)
    const summary = raw.replace(/^[>|][-+]?\s*/, '').replace(/\s+/g, ' ').trim().replaceAll('|', '\\|')
    return `| \`${name}\` | ${summary} | [入口](${path}) |`
  }
  const rootSection = rootSkills.size
    ? [['## root-router', '', '| Skill | 用途 | 入口 |', '| --- | --- | --- |', ...[...rootSkills].map((skill) => row(`${skill}/SKILL.md`))].join('\n')]
    : []
  const sections = [
    ...rootSection,
    ...[...themes.keys()].map((theme) => {
      const rows = paths.filter((path: string) => path.startsWith(theme + '/')).map(row)
      return [`## ${theme}`, '', '| Skill | 用途 | 入口 |', '| --- | --- | --- |', ...rows].join('\n')
    }),
  ]
  return '# Workloom 活动技能目录\n\n按[任务索引](SKILLS_INDEX.md)或[自动导引总入口](workloom-guide/SKILL.md)选入口。使用 `pnpm skills:check --write-catalog` 更新本目录。\n\n' + sections.join('\n\n') + '\n'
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
  const guide = join(directory, 'workloom-guide')
  const catalog = loadSkillInvocations(directory, expectedCatalog, sources)
  const stubs = catalog.filter(entry => entry.stub)
  for (const file of [join(guide, 'SKILL.md'), ...files(join(guide, 'flows')).filter(f => f.endsWith('.md'))]) {
    const content = read(file)
    const refs = new Set([
      ...Array.from(content.matchAll(/`[$/]?([\w-]+(?::+[\w-]+)?)`/g), m => m[1]!),
      ...Array.from(content.matchAll(/(?<![\w:./$-])[$/]([\w-]+(?::+[\w-]+)?)(?![\w:-])/g), m => m[1]!),
    ])
    for (const { skill, shortName, primary_path } of stubs) {
      const stubDir = primary_path.replace(/^\.agents\/skills\//, '').replace(/\/SKILL\.md$/, '')
      if (refs.has(skill) || refs.has(shortName) || content.includes(stubDir + '/'))
        errors.push(relative(directory, file) + ': reference-stub ' + skill + ' in routing guide')
    }
  }

  type Target = { primary_path: string }
  const graph: { lanes: Record<string, { skills: Record<string, Target> }>; orthogonal_addons: Record<string, Target>; next: Record<string, string[]> } =
    JSON.parse(read(join(guide, 'routing-graph.json')))
  const lanes = Object.values(graph.lanes)
  for (const [name, target] of [...lanes.flatMap(lane => Object.entries(lane.skills)), ...Object.entries(graph.orthogonal_addons)]) {
    if (!catalog.some(entry => !entry.stub && entry.primary_path === target.primary_path && [entry.skill, entry.shortName].includes(name)))
      errors.push('Invalid routing-graph target: ' + name + ' → ' + target.primary_path)
  }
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

function check(directory: string, writeCatalog: boolean) {
  const all = files(directory)
  const paths = all.filter((file: string) => basename(file) === 'SKILL.md').map((file: string) => relative(directory, file).split(sep).join('/')).sort()
  const errors = []
  const top = entries(directory)
  const unexpected = top.filter((entry) => entry.isDirectory() ? !themes.has(entry.name) && !rootSkills.has(entry.name) : !rootFiles.includes(entry.name))
  const singles = top.filter((entry) => entry.isDirectory() && !rootSkills.has(entry.name) && paths.includes(entry.name + '/SKILL.md'))
  const zombies = top.filter((entry) => entry.isDirectory() && !paths.some((path: string) => path.startsWith(entry.name + '/')))
  for (const entry of unexpected) errors.push(`Unexpected top-level entry: ${entry.name}`)
  for (const skill of rootSkills) {
    const matched = paths.filter((path: string) => path.startsWith(skill + '/'))
    if (matched.length !== 1 || matched[0] !== `${skill}/SKILL.md`) errors.push(`${skill}: expected single root SKILL.md`)
  }
  for (const [theme, count] of themes) {
    if (paths.filter((path: string) => path.startsWith(theme + '/')).length !== count) errors.push(`${theme}: expected ${count} skills`)
  }
  if (singles.length || zombies.length) errors.push(`${singles.length} unexpected top-level single skills; ${zombies.length} empty themes`)
  const expected = catalog(paths, directory)
  const catalogPath = join(directory, 'CATALOG.md')
  if (!writeCatalog && read(catalogPath) !== expected) errors.push('CATALOG.md is stale; run pnpm skills:check --write-catalog')
  const sources = loadSources(directory)
  errors.push(...checkRoutes(directory, expected, sources))
  const externalPrefixes = sources.flatMap((source) => source.mappings.map((mapping) => mapping.to + '/'))
  const hasAnchor = createAnchorChecker(read)
  for (const file of [...all, archive]) {
    const content = file === catalogPath && writeCatalog ? expected : read(file)
    if (file !== archive && basename(file) !== 'LICENSE' && legacy.test(content)) errors.push(`Legacy term: ${file}`)
    if (!file.endsWith('.md')) continue
    const logical = file === archive ? file : join(skillRoot, relative(directory, file))
    const relSkill = file === archive ? '' : relative(directory, file).split(sep).join('/')
    const checkAnchors = file !== archive &&
      !relSkill.includes('/resources/upstream/') &&
      !relSkill.includes('/resources/standards/') &&
      !externalPrefixes.some((prefix) => relSkill.startsWith(prefix))
    for (const url of relativeMarkdownLinks(content)) {
      const hashIndex = url.indexOf('#')
      const rawPath = hashIndex === -1 ? url : url.slice(0, hashIndex)
      const fragment = hashIndex === -1 ? '' : url.slice(hashIndex + 1)
      const path = resolve(dirname(logical), decodeURIComponent(rawPath.split('?')[0]!))
      const candidate = path === skillRoot || path.startsWith(skillRoot + sep)
        ? join(directory, relative(skillRoot, path)) : path
      if (!existsSync(candidate)) {
        errors.push(`Broken link: ${relative(root, logical)} → ${url}`)
      } else if (checkAnchors && fragment && candidate.endsWith('.md') && !hasAnchor(candidate, fragment)) {
        errors.push(`Broken anchor: ${relative(root, logical)} → ${url}`)
      }
    }
    if (checkAnchors) {
      for (const fragment of sameFileMarkdownAnchors(content)) {
        if (!hasAnchor(file, fragment)) errors.push(`Broken anchor: ${relative(root, logical)} → #${fragment}`)
      }
    }
  }
  if (errors.length) throw new Error(errors.join('\n'))
  if (writeCatalog) writeFileSync(catalogPath, expected)
  const mappings = sources.reduce((total, source) => total + source.mappings.length, 0)
  console.log(`${paths.length} SKILL.md = ${paths.length} catalog rows; ${rootSkills.size} root router; ${themes.size} themes; 0 unexpected top-level single skills; 0 zombie directories; 0 broken links; 0 legacy terms; ${mappings} mappings valid`)
}

function sync(allSources: Source[], sources: Source[], { latest, dryRun }: { latest: boolean | undefined; dryRun: boolean | undefined }) {
  const temp = mkdtempSync(join(tmpdir(), 'workloom-skills-'))
  const candidate = join(temp, 'candidate')
  const git = (directory: string, ...args: string[]) => execFileSync('git', ['-C', directory, ...args], { encoding: 'utf8' }).trim()
  try {
    cpSync(skillRoot, candidate, { recursive: true })
    for (const source of sources) {
      const checkout = join(temp, source.id)
      mkdirSync(checkout)
      git(checkout, 'init', '--quiet')
      git(checkout, 'fetch', '--quiet', '--depth=1', '--', source.repo, latest ? 'HEAD' : source.ref)
      git(checkout, 'checkout', '--quiet', '--detach', 'FETCH_HEAD')
      source.ref = git(checkout, 'rev-parse', 'HEAD')
      for (const { from, to, mode } of source.mappings) {
        if (mode) {
          console.log('Skipped ' + source.id + ': ' + to + ' (' + mode + ')')
          continue
        }
        const origin = join(checkout, from)
        if (!existsSync(join(origin, 'SKILL.md'))) throw new Error(`Missing upstream skill: ${source.id}:${from}`)
        const destination = join(candidate, to)
        const entry = join(destination, 'SKILL.md')
        const name = read(entry).match(/^name:[ \t]*[^\r\n]+/m)?.[0]
        const improve = to === 'architecture-and-engineering/improve-codebase-architecture'
        cpSync(origin, destination, {
          recursive: true,
          filter: (path) => {
            if (improve && path !== origin && !['SKILL.md', 'HTML-REPORT.md'].includes(relative(origin, path))) return false
            if (['.git', '.github'].includes(basename(path)) || basename(path).endsWith('-adapter.md')) return false
            if (lstatSync(path).isSymbolicLink()) throw new Error(`Unexpected upstream symlink: ${path}`)
            return true
          },
        })
        const upstream = read(entry)
        let adapted = upstream.replace(/^name:[ \t]*[^\r\n]+/m, (line) => name ?? line)
        if (improve) adapted = adapted.replace(/^(---\r?\n[\s\S]*?\r?\n---\r?\n)/, '$1\nIn Workloom, use the [read-only review workflow](../../thinking-and-planning/mattpocock-adapter.md#只读架构体检) in place of the upstream delegation, HTML and editing steps below.\n')
        if (to === 'thinking-and-planning/wayfinder') {
          adapted = adapted.replace(/^disable-model-invocation: true\r?\n/m, '')
            .replace(/^(---\r?\n[\s\S]*?\r?\n---\r?\n)/, '$1\nIn Workloom, follow the [local adapter](../mattpocock-adapter.md#wayfinding-与-prototype-适配) before charting or resuming a map. Routing grants no authority to write or delegate.\n')
          const policy = join(destination, 'agents/openai.yaml')
          writeFileSync(policy, read(policy).replace('allow_implicit_invocation: false', 'allow_implicit_invocation: true'))
        }
        writeFileSync(entry, adapted)
        console.log(`${dryRun ? 'Would sync' : 'Prepared'} ${source.id}@${source.ref}: ${from} → ${to}`)
      }
    }
    writeFileSync(join(candidate, 'sources.json'), JSON.stringify(allSources, null, 2) + '\n')
    check(candidate, true)
    if (dryRun) return
    for (const source of sources) {
      for (const { to, mode } of source.mappings) if (!mode) cpSync(join(candidate, to), join(skillRoot, to), { recursive: true })
    }
    for (const name of ['sources.json', 'CATALOG.md']) copyFileSync(join(candidate, name), join(skillRoot, name))
    check(skillRoot, false)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

const [command, ...args] = process.argv.slice(2).filter((arg) => arg !== '--')
try {
  if (command === 'check' && args.every((arg) => arg === '--write-catalog')) {
    check(skillRoot, args.includes('--write-catalog'))
  } else if (command === 'sync') {
    const { values } = parseArgs({
      args,
      options: { source: { type: 'string' }, latest: { type: 'boolean' }, 'dry-run': { type: 'boolean' } },
    })
    const allSources = loadSources(skillRoot)
    const selected = allSources.filter((source) => !values.source || values.source === source.id)
    if (!selected.length) throw new Error(`Unknown source: ${values.source}`)
    sync(allSources, selected, { latest: values.latest, dryRun: values['dry-run'] })
  } else {
    throw new Error('Usage: sync-skills.mts check [--write-catalog] | sync [--source <id>] [--latest] [--dry-run]')
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
