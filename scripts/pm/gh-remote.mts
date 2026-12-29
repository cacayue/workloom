import { execFileSync } from 'node:child_process'
import type { PmRecord, WorkItemRecord } from './types.mts'

export type GhRunner = (args: string[], input?: string) => string
export function ghRunner(root: string): GhRunner {
  return (args, input) => {
    try {
      return execFileSync('gh', args, {
        cwd: root,
        encoding: 'utf8',
        input,
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: 30_000,
        env: { ...process.env, GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' },
      })
    } catch (error) {
      const err = error as NodeJS.ErrnoException & { signal?: NodeJS.Signals | null; stderr?: string }
      if (err.code === 'ETIMEDOUT' || err.signal) {
        throw new Error(`gh ${args.slice(0, 2).join(' ')} 超时或被信号中断（${err.signal ?? 'ETIMEDOUT'}），结果未知；请先查询远端状态再决定后续操作`)
      }
      throw error
    }
  }
}

export function repository(run: GhRunner, repo?: string) {
  const name = repo ?? run(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']).trim()
  if (!/^[\w.-]+\/[\w.-]+$/.test(name) || name.split('/').some(s => s === '.' || s === '..')) throw Error('无效 GitHub 仓库：' + name)
  const base = 'repos/' + name + '/'
  return {
    name,
    query: <T,>(query: string): T => JSON.parse(run(['api', 'graphql', '-f', 'query=' + query])).data.repository,
    view: <T,>(kind: 'issue' | 'pr', number: string, fields: string): T =>
      JSON.parse(run([kind, 'view', number, '--repo', name, '--json', fields])),
    get: <T,>(path: string): T => JSON.parse(run(['api', base + path])),
    pages: <T,>(path: string): T[] => (JSON.parse(run(['api', base + path, '--paginate', '--slurp'])) as T[][]).flat(),
    select: (path: string, jq: string) => run(['api', base + path, '--paginate', '--jq', jq]).trim().split('\n').filter(Boolean),
    write: <T,>(path: string, method: 'POST' | 'PATCH', fields: object): T =>
      JSON.parse(run(['api', base + path, '--method', method, '--input', '-'], JSON.stringify(fields))),
  }
}
export type Repository = ReturnType<typeof repository>

export function issueNumber(ref: string, repo: string) {
  const match = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/issues\/([1-9]\d*)\/?$/i.exec(ref)
  return match?.[1]?.toLowerCase() === repo.toLowerCase() ? match[2] : undefined
}

interface LinkedPr {
  url?: string
  repository?: { nameWithOwner: string }
  commits?: { nodes: { commit: { statusCheckRollup: { state: string } | null } }[] }
}
interface IssueSnapshot {
  state: string
  timelineItems: { nodes: { source: LinkedPr }[] }
}

export function enrichedJsonl(repo: Repository, records: PmRecord[]) {
  const ids = new Set(records.flatMap(r => r.kind === 'work_item' ? issueNumber(r.ref ?? '', repo.name) ?? [] : []))
  const facts = new Map<string, NonNullable<WorkItemRecord['external']>>()
  const [owner, name] = repo.name.split('/')
  // Refs #N creates a cross-reference even when the PR must not close the Issue.
  const selection = `state timelineItems(last: 50, itemTypes: [CROSS_REFERENCED_EVENT]) {
    nodes { ... on CrossReferencedEvent { source { ... on PullRequest {
      url repository { nameWithOwner } commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
    } } } }
  }`
  const numbers = [...ids]
  for (let i = 0; i < numbers.length; i += 25) {
    const batch = numbers.slice(i, i + 25)
    const fields = batch.map(n => 'i' + n + ': issue(number: ' + n + ') {' + selection + '}')
    const data = repo.query<Record<string, IssueSnapshot | null>>(
      'query { repository(owner: ' + JSON.stringify(owner) + ', name: ' + JSON.stringify(name) + ') {' + fields.join(' ') + '}}')
    for (const n of batch) {
      const issue = data['i' + n]
      if (!issue) continue
      const pr = issue.timelineItems.nodes.findLast(e => e.source?.repository?.nameWithOwner.toLowerCase() === repo.name.toLowerCase())?.source
      const ci = pr?.commits?.nodes[0]?.commit.statusCheckRollup?.state.toLowerCase()
      facts.set(n, { issueState: issue.state, ...(pr?.url && { prUrl: pr.url }), ...(ci && { ci }) })
    }
  }
  return records.map(r => {
    const extra = r.kind === 'work_item' && facts.get(issueNumber(r.ref ?? '', repo.name) ?? '')
    return JSON.stringify(extra ? { ...r, external: extra } : r) + '\n'
  }).join('')
}
