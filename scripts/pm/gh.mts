import { fstatSync, readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { readStdin, writeFileAtomic } from '../lib/inputs.mts'
import { fail } from '../lib/repo.mts'
import { doneErrors } from './check.mts'
import { localMarkdown, runCli } from './files.mts'
import { enrichedJsonl, ghRunner, issueNumber, repository } from './gh-remote.mts'
import type { GhRunner, Repository } from './gh-remote.mts'
import { newWorkItem } from './new.mts'
import { parseJsonl, parseWorkItemMarkdown, scanProject } from './scan.mts'
import type { MilestoneRecord, PmRecord, WorkItemRecord } from './types.mts'
import { workSections } from './types.mts'

const begin = '<!-- arch-pm:begin -->', end = '<!-- arch-pm:end -->'
const marker = (id: string) => '<!-- arch-pm-id: ' + id + ' -->'
interface Milestone { number: number; title: string; description: string | null; state: string }
interface Issue {
  number: number; title: string; body: string | null; labels: { name: string }[]
  milestone: { number: number } | null; state: string; state_reason: string | null; pull_request?: unknown
}

function syncMilestones(repo: Repository, milestones: MilestoneRecord[], dry: boolean, log: (msg: string) => void) {
  const numbers = new Map<string, number>()
  const product = milestones.filter(m => m.status !== 'draft' && m.code !== 'Governance')
  if (!product.length) return numbers
  const all = repo.pages<Milestone>('milestones?state=all&per_page=100')
  for (const m of product) {
    const title = m.code + ': ' + m.title
    const tag = '<!-- arch-pm-milestone: ' + m.code + ' -->'
    const description = [m.goal, m.releasedTag, tag].filter(Boolean).join('\n\n')
    const state = m.status === 'shipped' ? 'closed' : 'open'
    const matches = all.filter(r => r.description?.includes(tag) || r.title === m.code ||
      r.title.startsWith(m.code) && /^[\s:：·—-]/.test(r.title.slice(m.code.length)))
    if (matches.length > 1) throw Error('远端里程碑不唯一：' + m.code)
    let remote = matches[0]
    if (remote?.title !== title || remote.description !== description || remote.state !== state) {
      log((remote ? 'update' : 'create') + ' milestone ' + m.code + ' → ' + state)
      if (!dry) remote = repo.write<Milestone>(remote ? 'milestones/' + remote.number : 'milestones',
        remote ? 'PATCH' : 'POST', { title, description, state })
    }
    if (remote) numbers.set(m.code, remote.number)
  }
  return numbers
}

function source(root: string, item: WorkItemRecord) {
  if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(item.id) || item.file !== 'docs/work/' + item.id + '.md')
    throw Error('非法工作项路径：' + item.file)
  const path = localMarkdown(root, item.file)
  if (!path) throw Error('找不到本地工作项：' + item.file)
  const text = readFileSync(path, 'utf8')
  const local = parseWorkItemMarkdown(text, item.file)
  if (local.ref !== item.ref || local.status !== item.status || local.title !== item.title ||
      local.feature !== item.feature || local.milestone !== item.milestone || item.branchConflict)
    throw Error('工作项与输入记录冲突，请重新扫描：' + item.file)
  if (!workSections.every(s => local.sections.includes(s)) || doneErrors(local).length) throw Error('验收门禁未通过：' + item.file)
  const front = /^---(\r?\n)([\s\S]*?\r?\n)---(?:\r?\n|$)/.exec(text)!
  const body = text.slice(front[0].length).trim()
  if (/<!-- arch-pm(?:-id)?:/.test(body)) throw Error('本地正文包含保留的同步标记：' + item.file)
  const bind = (ref: string) => {
    if (readFileSync(path, 'utf8') !== text) throw Error('同步期间工作项已变化，请重试：' + item.file)
    const head = front[2]!
    const next = /^ref:[ \t]*(?:#.*)?$/m.test(head)
      ? head.replace(/^ref:[ \t]*(?:#.*)?$/m, 'ref: ' + ref)
      : head + 'ref: ' + ref + front[1]
    writeFileAtomic(path, '---' + front[1] + next + text.slice(3 + front[1]!.length + head.length))
  }
  return { body, bind }
}

function mergeBody(body: string, id: string, block: string) {
  const start = body.indexOf(begin), stop = body.indexOf(end)
  if (start === -1 && stop === -1) return { body: body + (body ? '\n\n' : '') + block, previous: undefined }
  if (start < 0 || stop < start || body.lastIndexOf(begin) !== start || body.lastIndexOf(end) !== stop)
    throw Error('托管区标记不完整或重复：' + id)
  const previous = body.slice(start, stop)
  if ([...previous.matchAll(/<!-- arch-pm-id: ([^\n]*?) -->/g)].some(m => m[1] !== id))
    throw Error('远端托管区绑定其他工作项：' + id)
  return { body: body.slice(0, start) + block + body.slice(stop + end.length), previous }
}

function openPullRequests(repo: Repository) {
  let pulls: { head: string; body: string }[] | undefined
  return (number: string) => {
    pulls ??= repo.select('pulls?state=open&per_page=100', '.[] | {head: .head.ref, body: (.body // "")} | @json')
      .map(line => JSON.parse(line))
    const ref = new RegExp('(?:^|\\s)(?:refs|closes|fixes|resolves)\\s+#' + number + '\\b', 'i')
    return pulls.some(pr => pr.head.split('/').at(-1)?.startsWith('issue-' + number + '-') || ref.test(pr.body))
  }
}

function syncIssue(repo: Repository, item: WorkItemRecord, local: ReturnType<typeof source>, milestone: number | undefined,
  hasOpenPr: (number: string) => boolean, dry: boolean, force: boolean, log: (msg: string) => void) {
  let number = item.ref && issueNumber(item.ref, repo.name)
  if (item.ref && !number) throw Error('ref 不属于目标仓库的 Issue：' + item.ref)
  if (!number) {
    const jq = '.[] | select(.pull_request == null and ((.body // "") | contains(' + JSON.stringify(marker(item.id)) + '))) | .number'
    const matches = repo.select('issues?state=all&per_page=100', jq)
    if (matches.length > 1) throw Error('多个 Issue 绑定同一工作项：' + item.id)
    number = matches[0]
  }
  let remote = number ? repo.get<Issue>('issues/' + number) : undefined
  if (remote?.pull_request) throw Error('ref 指向 PR 而非 Issue：' + number)
  const done = item.status === 'done'
  const label = done ? undefined : item.status === 'verifying' ? 'state:pending-verify' :
    item.activeBranch || (number && hasOpenPr(number)) ? 'state:in-progress' : 'state:ready'
  const block = [begin, item.milestone + ' / ' + item.feature, '状态：' + (label ?? 'done'), local.body, marker(item.id), end].join('\n\n')
  const merged = mergeBody(remote?.body ?? '', item.id, block)
  const labels = remote?.labels.map(l => l.name) ?? []
  const states = labels.filter(l => l.startsWith('state:'))
  const previous = merged.previous?.match(/^状态：(state:[\w-]+)/m)?.[1]
  const drift = remote?.state === 'closed' ? '远端已关闭' :
    states.some(s => s !== label && s !== previous && (previous || !['state:ready', 'state:in-progress', 'state:pending-verify'].includes(s))) ||
    (previous && !states.length) ? '远端状态标签已改变' : ''
  if (!done && drift && !force) { log('漂移：' + item.id + ' #' + number + ' ' + drift + '；已跳过，确认后可用 --force'); return }
  let fields: Record<string, unknown> = {}
  if (remote?.title !== item.title) fields.title = item.title
  if (remote?.body !== merged.body) fields.body = merged.body
  if (milestone !== undefined && remote?.milestone?.number !== milestone) fields.milestone = milestone
  if (states.length !== (label ? 1 : 0) || (label && !states.includes(label)))
    fields.labels = labels.filter(l => !l.startsWith('state:')).concat(label ?? [])
  if (!remote) {
    log('create issue ' + item.id)
    if (dry) return
    remote = repo.write<Issue>('issues', 'POST', fields)
    number = String(remote.number)
    fields = {}
  }
  if (remote.state !== (done ? 'closed' : 'open') || done && remote.state_reason !== 'completed') {
    fields.state = done ? 'closed' : 'open'
    fields.state_reason = done ? 'completed' : 'reopened'
  }
  if (Object.keys(fields).length) {
    log('update #' + number + ' ' + item.id + ' → ' + (label ?? 'completed'))
    if (!dry) repo.write('issues/' + number, 'PATCH', fields)
  }
  if (!item.ref) {
    const url = 'https://github.com/' + repo.name + '/issues/' + number
    log('bind ' + item.file + ' → ' + url)
    if (!dry) local.bind(url)
  }
}

export function pmGh(args: string[], input?: string, runner?: GhRunner, log: (s: string) => void = console.error) {
  const [command, ...rest] = args
  const common = { root: { type: 'string' }, repo: { type: 'string' } } as const
  if (command === 'enrich') {
    const { values } = parseArgs({ args: rest, options: common })
    const records = parseJsonl(input ?? '')
    if (!records.some(r => r.kind === 'work_item' && r.ref)) return input!
    try {
      const repo = repository(runner ?? ghRunner(values.root ?? process.cwd()), values.repo)
      return enrichedJsonl(repo, records)
    } catch (err) { log('GitHub 增强不可用：' + (err as Error).message); return input! }
  }
  if (command === 'import') {
    const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { ...common,
      milestone: { type: 'string' }, feature: { type: 'string' }, slug: { type: 'string' },
    } })
    const [arg] = positionals, root = values.root ?? process.cwd()
    if (positionals.length !== 1 || !/^[1-9]\d*$/.test(arg!)) throw Error('用法：pm:gh import <N>')
    const run = runner ?? ghRunner(root)
    const repo = repository(run, values.repo)
    const issue = repo.view<{title: string; url: string}>('issue', arg!, 'title,url')
    if (issueNumber(issue.url, repo.name) !== arg) throw Error('GitHub 返回的 Issue 与请求不符')
    const bound = scanProject(root).find(r => r.kind === 'work_item' && issueNumber(r.ref ?? '', repo.name) === arg)
    if (bound) throw Error('Issue 已绑定：' + bound.file)
    return newWorkItem(root, values.slug ?? 'issue-' + arg, { milestone: values.milestone,
      feature: values.feature ?? 'foundation', title: issue.title, ref: issue.url }) + '\n'
  }
  const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { ...common,
    'dry-run': { type: 'boolean' }, force: { type: 'boolean' },
  } })
  const root = values.root ?? process.cwd(), run = runner ?? ghRunner(root), [arg] = positionals
  if (command !== 'sync' || positionals.length > 1) throw Error('用法：pm:gh sync [slug] | import <N> | enrich')
  const records: PmRecord[] = input !== undefined ? parseJsonl(input) : scanProject(root)
  const items = records.filter(r => r.kind === 'work_item').filter(i => !arg || i.id === arg)
  if (arg && items.length !== 1) throw Error('找不到唯一工作项：' + arg)
  const sources = items.map(i => source(root, i))
  const repo = repository(run, values.repo)
  const milestones = records.filter(r => r.kind === 'milestone').filter(m => !arg || items[0]?.milestone === m.code)
  const numbers = syncMilestones(repo, milestones, !!values['dry-run'], log)
  const hasOpenPr = openPullRequests(repo)
  items.forEach((item, i) => syncIssue(repo, item, sources[i]!, numbers.get(item.milestone), hasOpenPr, !!values['dry-run'], !!values.force, log))
  return ''
}

if (import.meta.main) await runCli(async (signal) => {
  const args = process.argv.slice(2)
  const usage = '用法：pnpm pm:gh sync [slug] [--dry-run] [--force] | import <N> | enrich（需管道或重定向 JSONL）'
  if (!args.length) fail(usage, 2)
  if (args.includes('-h') || args.includes('--help')) {
    console.error(usage)
    return
  }
  if (args[0] === 'enrich') {
    if (process.stdin.isTTY) fail('用法：pnpm pm:scan | pnpm pm:gh enrich [--root <path>] [--repo <owner/name>]', 2)
    process.stdout.write(pmGh(args, await readStdin(signal)))
    return
  }
  const stdin = fstatSync(0)
  const piped = args[0] === 'sync' && (stdin.isFIFO() || stdin.isFile() || stdin.isSocket())
  process.stdout.write(pmGh(args, piped ? await readStdin(signal) : undefined))
})
