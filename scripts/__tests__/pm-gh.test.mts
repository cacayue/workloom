import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { pmGh } from '../pm/gh.mts'
import type { GhRunner } from '../pm/gh-remote.mts'
import { parseJsonl, parseWorkItemMarkdown, scanProject, serializeJsonl } from '../pm/scan.mts'

const repo = 'fixture/pm', origin = 'https://github.com/' + repo
const file = 'docs/work/adapter.md', ref = origin + '/issues/31'
const milestone = '---\ncode: M1\ntitle: First\nstatus: active\norder: 1\n---\n## 价值闭环\n交付。\n'
const spec = '---\nmilestone: M1\nfeature: foundation\nstatus: open\n---\n# Adapter\n## 验收标准\n- [x] 可运行\n## 执行步骤（Tasks）\n- [x] 实现\n## 验收证据\n已核对实页 A。\n'
const marker = '<!-- arch-pm-id: adapter -->'
const bound = spec.replace('status: open\n', 'status: open\nref: ' + ref + '\n')
const prefix = '用户的文字 $&  \r\n', suffix = '\n\n尾注。\n'
let root: string
const read = (f = file) => readFileSync(join(root, f), 'utf8')
const put = (s: string, f = file) => writeFileSync(join(root, f), s)
const log = vi.fn<(s: string) => void>()
function invoke(args: string[], run: GhRunner, input?: string) {
  return pmGh([...args, '--root', root, '--repo', repo], input, run, log)
}
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'pm-gh-'))
  mkdirSync(join(root, 'docs/work'), { recursive: true })
  mkdirSync(join(root, 'docs/milestones'))
  put(spec)
  put(milestone, 'docs/milestones/M1.md')
  log.mockClear()
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

function github() {
  const issue = { number: 31, body: '', title: 'Adapter', state: 'open', state_reason: null as string | null,
    labels: [] as { name: string }[], milestone: null as { number: number } | null }
  const milestones: { number: number; title: string; description: string; state: string }[] = []
  const writes: string[] = []
  const pulls: { head: string; body: string }[] = []
  let exists = false
  const run: GhRunner = (args, input) => {
    const path = args[1]?.replace('repos/' + repo + '/', '')
    if (args[0] === 'api' && args[1] === 'repos/' + repo + '/' + path) {
      if (path === 'pulls?state=open&per_page=100' && args.includes('--paginate')) return pulls.map(p => JSON.stringify(p)).join('\n')
      if (path === 'milestones?state=all&per_page=100' && args.includes('--paginate')) return JSON.stringify([milestones])
      if (path === 'issues?state=all&per_page=100' && args.includes('--paginate') && args.at(-1)?.includes(marker))
        return exists && issue.body.includes(marker) ? '31\n' : ''
      if (input && args.includes('--method')) {
        const data = JSON.parse(input)
        writes.push(args[args.indexOf('--method') + 1] + ' ' + path)
        if (path === 'milestones') { milestones.push({ ...data, number: 9 }); return JSON.stringify(milestones[0]) }
        if (path === 'milestones/9') return JSON.stringify(Object.assign(milestones[0]!, data))
        if (path === 'issues' || path === 'issues/31') {
          if (path === 'issues' && exists) throw Error('duplicate issue creation')
          exists = true
          Object.assign(issue, data)
          if (data.labels) issue.labels = data.labels.map((name: string) => ({ name }))
          if (data.milestone) issue.milestone = { number: data.milestone }
          return JSON.stringify(issue)
        }
      }
      if (!input && path === 'issues/31' && exists) return JSON.stringify(issue)
    }
    throw Error('Unexpected gh command: ' + args.join(' '))
  }
  return { issue, milestones, pulls, writes, run, seed(body: string) { exists = true; issue.body = body } }
}

it('creates once, binds only ref preserving CRLF, and finds the existing marker after a lost writeback', () => {
  const gh = github()
  const initial = spec.replaceAll('\n', '\r\n')
  put(initial)
  invoke(['sync'], gh.run)
  expect(read()).toBe(bound.replaceAll('\n', '\r\n'))
  expect(gh.writes).toEqual(['POST milestones', 'POST issues'])
  expect(gh.issue).toMatchObject({ milestone: { number: 9 }, labels: [{ name: 'state:ready' }] })
  expect(gh.issue.body).toContain(marker)
  put(initial)
  invoke(['sync', 'adapter'], gh.run)
  expect(read()).toBe(bound.replaceAll('\n', '\r\n'))
  invoke(['sync'], gh.run)
  expect(gh.writes).toHaveLength(2)
})

it('keeps outside text and non-state labels byte-for-byte, progresses to verifying, then closes with evidence', () => {
  const gh = github()
  put(bound)
  gh.seed(prefix + '<!-- arch-pm:begin -->\n' + marker + '\n<!-- arch-pm:end -->' + suffix)
  gh.issue.labels = [{ name: 'team:core' }]
  const records = scanProject(root)
  records.find(r => r.kind === 'work_item')!.activeBranch = 'feat/issue-31-adapter'
  invoke(['sync'], gh.run, serializeJsonl(records))
  expect(gh.issue.labels.map(l => l.name)).toEqual(['team:core', 'state:in-progress'])
  put(bound.replace('status: open', 'status: verifying'))
  invoke(['sync'], gh.run)
  expect(gh.issue).toMatchObject({ state: 'open', state_reason: null, labels: [{ name: 'team:core' }, { name: 'state:pending-verify' }] })
  put(bound.replace('status: open', 'status: done'))
  invoke(['sync'], gh.run)
  expect(gh.issue).toMatchObject({ state: 'closed', state_reason: 'completed', labels: [{ name: 'team:core' }] })
  expect(gh.issue.body).toContain('## 验收证据\n已核对实页 A。')
  expect(gh.issue.body.startsWith(prefix + '<!-- arch-pm:begin -->')).toBe(true)
  expect(gh.issue.body.endsWith(marker + '\n\n<!-- arch-pm:end -->' + suffix)).toBe(true)
  expect(read()).toBe(bound.replace('status: open', 'status: done'))
})

it.each(['open', 'verifying'])('skips a closed remote while local is %s; only --force can reopen it', status => {
  const gh = github()
  put(bound.replace('status: open', 'status: ' + status))
  gh.seed('Human intro')
  gh.issue.state = 'closed'
  invoke(['sync'], gh.run)
  expect(log).toHaveBeenCalledWith(expect.stringContaining('远端已关闭'))
  expect(gh.issue.body).toBe('Human intro')
  expect(gh.writes).not.toContain('PATCH issues/31')
  invoke(['sync', '--force'], gh.run)
  expect(gh.issue.state).toBe('open')
  expect(gh.issue.body.startsWith('Human intro\n\n<!-- arch-pm:begin -->')).toBe(true)
})

it('keeps an open item in progress on CI when the PR uses Refs rather than Closes', () => {
  const gh = github()
  put(bound)
  gh.seed('Proposal')
  gh.pulls.push({ head: 'topic', body: 'Refs #31' })
  invoke(['sync'], gh.run)
  expect(gh.issue.labels).toEqual([{ name: 'state:in-progress' }])
  expect(gh.issue.state).toBe('open')
})

it('detects an independent human state-label change on a managed issue', () => {
  const gh = github()
  invoke(['sync'], gh.run)
  gh.writes.length = 0
  gh.issue.labels = [{ name: 'state:parked' }]

  invoke(['sync'], gh.run)
  expect(log).toHaveBeenCalledWith(expect.stringContaining('远端状态标签已改变'))
  expect(gh.writes).not.toContain('PATCH issues/31')
  expect(gh.issue.labels).toEqual([{ name: 'state:parked' }])
})

it('does not write local bindings or mutate GitHub on dry-run, including the forced update path', () => {
  const gh = github()
  invoke(['sync', '--dry-run'], gh.run)
  expect(gh.writes).toEqual([])
  expect(read()).toBe(spec)
  gh.seed('<!-- arch-pm:begin -->\n' + marker + '\n<!-- arch-pm:end -->')
  gh.issue.state = 'closed'
  invoke(['sync', '--force', '--dry-run'], gh.run)
  expect(gh.writes).toEqual([])
  expect(gh.issue.state).toBe('closed')
  expect(read()).toBe(spec)
})

it('renames and ships the same milestone; excludes drafts and the Governance archive', () => {
  const gh = github()
  invoke(['sync'], gh.run)
  put(milestone.replace('First', 'Shipped').replace('active', 'shipped'), 'docs/milestones/M1.md')
  put(milestone.replace('M1', 'M2').replace('active', 'draft'), 'docs/milestones/M2.md')
  put(milestone.replace('M1', 'Governance').replace('active', 'shipped'), 'docs/milestones/Governance.md')
  put(bound.replace('status: open', 'status: done'))
  invoke(['sync'], gh.run)
  expect(gh.milestones).toEqual([{ number: 9, title: 'M1: Shipped', state: 'closed', description: expect.stringContaining('交付。') }])
})

it('rejects a malformed managed block without replacing human text', () => {
  const gh = github()
  put(bound)
  gh.seed(prefix + '<!-- arch-pm:begin -->')
  expect(() => invoke(['sync'], gh.run)).toThrow(/托管区/)
  expect(gh.issue.body).toBe(prefix + '<!-- arch-pm:begin -->')
  expect(gh.writes.filter(w => w.includes(' issues'))).toEqual([])
})

it('refuses done without evidence even with a valid managed block', () => {
  const gh = github()
  gh.seed(prefix + '<!-- arch-pm:begin -->\n' + marker + '\n<!-- arch-pm:end -->' + suffix)
  put(bound.replace('status: open', 'status: done').replace('已核对实页 A。', ''))
  expect(() => invoke(['sync'], gh.run)).toThrow(/验收/)
  expect(gh.issue.state).toBe('open')
  expect(gh.writes.filter(w => w.includes(' issues'))).toEqual([])
})

it('imports a bound open contract once and never overwrites an existing file', () => {
  const run: GhRunner = args => {
    if (args[0] !== 'issue' || args[1] !== 'view' || args[2] !== '31') throw Error('unexpected gh write')
    return JSON.stringify({ url: ref, title: 'Imported' })
  }
  expect(() => invoke(['import', '31', '--slug', 'adapter'], run)).toThrow(/EEXIST/)
  expect(read()).toBe(spec)
  const path = invoke(['import', '31', '--slug', 'report', '--milestone', 'M1', '--feature', 'bugfix'], run).trim()
  expect(parseWorkItemMarkdown(read(path), path)).toMatchObject({ id: 'report', title: 'Imported', status: 'open', milestone: 'M1',
    feature: 'bugfix', ref, sections: ['验收标准', '执行步骤（Tasks）', '验收证据'] })
  expect(() => invoke(['import', '31'], run)).toThrow(/已绑定/)
})

it.each(['FAILURE', 'SUCCESS', 'PENDING'])('enriches linked PR and CI (%s) without modifying the source', state => {
  put(bound)
  const input = serializeJsonl(scanProject(root)), pr = origin + '/pull/44'
  const run: GhRunner = args => {
    expect(args.slice(0, 2)).toEqual(['api', 'graphql'])
    const query = args.find((arg, i) => args[i - 1] === '-f' && arg.startsWith('query=')) ?? ''
    expect(query).toContain('CROSS_REFERENCED_EVENT')
    expect(query).toContain('nameWithOwner')
    expect(query).toContain('statusCheckRollup')
    const fields = [...query.matchAll(/(\w+)\s*:\s*issue\s*\(\s*number\s*:\s*(\d+)\s*\)/g)]
    expect(fields.map(match => match[2])).toEqual(['31'])
    const source = { url: pr, repository: { nameWithOwner: repo }, commits: { nodes: [{ commit: { statusCheckRollup: { state } } }] } }
    const foreign = { url:'https://github.com/other/project/pull/45', repository:{nameWithOwner:'other/project'} }
    const nodes = [{source:foreign},{source},{source:foreign}]
    const repository = Object.fromEntries(fields.map(([,alias]) => [alias,{state:'OPEN',timelineItems:{nodes}}]))
    return JSON.stringify({ data: { repository } })
  }
  const output = parseJsonl(invoke(['enrich'], run, input))
  expect(output.find(r => r.kind === 'work_item')?.external).toEqual({ prUrl: pr, issueState: 'OPEN', ci: state.toLowerCase() })
  expect(read()).toBe(bound)
})

it('passes offline JSONL through byte-for-byte without swallowing invalid input', () => {
  put(bound)
  const input = serializeJsonl(scanProject(root)).replaceAll('\n', '\r\n')
  const offline: GhRunner = () => { throw Error('offline') }
  expect(invoke(['enrich'], offline, input)).toBe(input)
  expect(read()).toBe(bound)
  expect(() => invoke(['enrich'], offline, 'bad')).toThrow(/stdin:1/)
})
