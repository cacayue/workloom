import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { checkProject } from '../pm/check.mts'
import { parseJsonl, parseMilestoneMarkdown, parseWorkItemMarkdown, scanProject, serializeJsonl } from '../pm/scan.mts'
import { renderView } from '../pm/view.mts'

let root: string
const arch = 'docs/architecture/design.md'
const target = arch + '#接口'
const milestone = 'docs/milestones/M1.md'
const work = 'docs/work/adapter.md'
const stage = ['---', 'code: M1', 'title: 交付接口', 'status: active', 'order: 1', '---',
  '## 价值闭环', '运行接口', '## 本阶段不做（Non-Goals）', '- 重写引擎', '## Features',
  '### F1: adapter · 适配器', '- arch: ' + target, '- accept: 可交付',
  '### F2: core · 内核', '- arch: ' + target, '- accept: 可运行'].join('\n')
const spec = ['---', 'milestone: M1', 'feature: adapter', 'status: done', '---', '# 公开契约',
  '## 验收标准', '- [x] 接口可用', '## 执行步骤（Tasks）', '- [ ] 仅记录步骤', '## 验收证据', '实页读回通过'].join('\n')
const draft = ['---', 'code: M2', 'title: 下一期', 'status: draft', 'order: 2', '---',
  '## 价值闭环', '理解调用方', '## 架构方向', '- [接口](../architecture/design.md#接口)'].join('\n')

function put(file: string, text: string) {
  mkdirSync(dirname(join(root, file)), { recursive: true })
  writeFileSync(join(root, file), text)
}
function cli(name: string, args: string[] = [], input = '', cwd = root) {
  return spawnSync(process.execPath, [resolve(import.meta.dirname, '../pm/' + name + '.mts'), ...args],
    { cwd, encoding: 'utf8', input })
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'workloom-pm-'))
  put(arch, '# 设计\n## 接口\n## 无关章节\n')
  put(milestone, stage)
  put('docs/milestones/M2.md', draft)
  put(work, spec)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

it('parses milestone strategy, Feature source lines, draft directions and scoped AC/evidence', () => {
  const { milestone: m, features } = parseMilestoneMarkdown(stage, milestone)
  expect(m).toMatchObject({ code: 'M1', title: '交付接口', order: 1, status: 'active', goal: '运行接口', nonGoals: ['重写引擎'] })
  expect(features[0]).toMatchObject({ slug: 'adapter', line: 12, arch: [target], accept: '可交付' })
  expect(parseMilestoneMarkdown(draft, 'docs/milestones/M2.md').milestone.directions).toEqual([target])
  expect(parseWorkItemMarkdown(spec, work)).toMatchObject({ id: 'adapter', title: '公开契约', status: 'done', arch: [],
    acDone: 1, acTotal: 1, hasEvidence: true })
  const custom = spec.replace('feature: adapter', 'feature: foundation\narch:\n  - ' + arch + '\n  - ' + target + '\nref: https://example.org/1')
  expect(parseWorkItemMarkdown(custom, work)).toMatchObject({ arch: [arch, target], ref: 'https://example.org/1' })
  expect(parseWorkItemMarkdown(spec.replace('实页读回通过', '- （迁至 status: done 时必填：提交 SHA）'), work).hasEvidence).toBe(false)
})

it('inherits Feature arch and round-trips deterministic JSONL without Git metadata outside a repo', () => {
  const records = scanProject(root, { branches: true })
  expect(records.find(r => r.kind === 'work_item')).toMatchObject({ arch: [target] })
  expect(records.find(r => r.kind === 'work_item')).not.toHaveProperty('lastCommitAt')
  const text = serializeJsonl(records.toReversed())
  expect(parseJsonl(text)).toEqual(records)
  expect(cli('scan').stdout).toBe(text)
  expect(cli('check', [], text)).toMatchObject({ status: 0, stdout: '', stderr: '' })
})

it('fails closed on missing JSONL evidence counts and checks the input stream against --root', () => {
  const records = scanProject(root)
  const item = records.find(r => r.kind === 'work_item')!
  const input = serializeJsonl(records)
  const incomplete = {...item} as Partial<typeof item>
  delete incomplete.acDone
  const invalid = records.map(r => JSON.stringify(r === item ? incomplete : r)).join('\n') + '\n'
  expect(cli('check', [], invalid).status).toBe(1)
  const cwd = join(root,'empty')
  mkdirSync(cwd)
  expect(cli('check', [], input, cwd).status).toBe(0)
  expect(cli('check', ['--root',cwd], input, cwd)).toMatchObject({
    status:1, stderr:expect.stringContaining('架构引用不存在'),
  })
  expect(cli('check', ['--root',root], input, cwd).status).toBe(0)
  item.branchConflict = true
  expect(cli('check', ['--root', root], serializeJsonl(records), cwd)).toMatchObject({
    status: 1, stderr: expect.stringContaining('跨分支状态冲突'),
  })
})

it.each([
  [work, spec.replace('实页读回通过', '<!-- later -->\n- TBD'), '缺少验收证据'],
  [work, spec.replace('- [x]', '- [ ]'), '未勾选'],
  [work, spec.replace('## 执行步骤（Tasks）', '## Tasks'), '缺少 ## 执行步骤'],
  [work, spec.replace('feature: adapter', 'feature: other'), '未知 Feature'],
  [work, spec.replace('milestone: M1', 'milestone: M9'), '未知里程碑'],
  [work, spec.replace('status: done', 'status: merged'), '无效工作项 status'],
  [milestone, stage.replace(target, arch + '#错字'), '架构引用不存在'],
  ['docs/milestones/M2.md', draft.replace('#接口)', '#错字)'), '架构引用不存在'],
  ['docs/milestones/M2.md', draft.replace('status: draft', 'status: active'), '多个 active'],
])('rejects invalid source %# in %s', (file, content, reason) => {
  put(file, content)
  const result = cli('check', ['--scan'])
  expect(result.status).toBe(1)
  expect(result.stdout).toBe('')
  expect(result.stderr).toContain(file + ':')
  expect(result.stderr).toContain(reason)
})

it('freezes shipped product milestones and permits the Governance track', () => {
  put(milestone, stage.replace('status: active', 'status: shipped\nreleased_tag: v1'))
  put(work, spec.replace('status: done', 'status: verifying'))
  expect(cli('check', ['--scan']).stderr).toContain('已交付里程碑仍有未完成')
  put('docs/milestones/Governance.md', stage.replace('code: M1', 'code: Governance').replace('status: active', 'status: shipped'))
  put(work, spec.replace('milestone: M1', 'milestone: Governance').replace('status: done', 'status: open'))
  expect(cli('check', ['--scan']).status).toBe(0)
  const roadmap = renderView(scanProject(root), 'roadmap')
  expect(roadmap).toContain('(v1)')
  expect(roadmap.match(/docs\/milestones\/Governance\.md/g)).toHaveLength(1)
})

it('shows work-item counts without promoting unsplit or fully ticketed Features to accepted', () => {
  const records = scanProject(root)
  const roadmap = renderView(records, 'roadmap')
  expect(roadmap).toMatch(/内核[^\n]+0\/0 \| 待拆解/)
  expect(roadmap).toMatch(/适配器[^\n]+1\/1 \| 工作项已完成/)
  expect(roadmap).not.toContain(root)
  expect(roadmap).not.toContain('updated_at')
})

function verifyingRecords() {
  const records = scanProject(root)
  const item = records.find(r => r.kind === 'work_item')!
  item.status = 'verifying'
  item.external = { prUrl: 'https://example.org/pr/1', ci: 'green' }
  return records
}

it('shows verifying counts, linked PR and CI in status', () => {
  const output = renderView(verifyingRecords(), 'status')
  expect(output).toContain('🔵 待验收（verifying） · 1')
  expect(output).toContain('[~] adapter 公开契约 · https://example.org/pr/1 · CI: green')
  expect(output).toContain('⚠️ 告警 · 0')
})

it('distinguishes verifying and uncovered anchors in coverage', () => {
  const output = renderView(verifyingRecords(), 'coverage')
  expect(output).toMatch(/#接口[^\n]+0 \| 1 \| 0/)
  expect(output).toContain('#无关章节 | 未覆盖')
})

it('preserves verifying records in JSON', () => {
  const records = verifyingRecords()
  expect(JSON.parse(renderView(records, 'json'))).toEqual(records)
})

it('writes the rendered roadmap once for identical input', () => {
  const records = verifyingRecords()
  const output = renderView(records, 'roadmap')
  const args = ['--format', 'roadmap', '--write', 'roadmap.md']
  const input = serializeJsonl(records)
  expect(cli('view', args, input).status).toBe(0)
  const out = join(root, 'roadmap.md')
  expect(readFileSync(out,'utf8')).toBe(output)
  utimesSync(out, 1, 1)
  expect(cli('view', args, input).status).toBe(0)
  expect(statSync(out).mtimeMs).toBe(1000)
})

it('scaffolds a checkable, inheriting item, never overwrites and rejects unbound features', () => {
  const args = ['m1.5-new', '--feature', 'core', '--title', '验证内核', '--ref', 'https://example.org/2']
  expect(cli('new', args).status).toBe(0)
  const file = 'docs/work/m1.5-new.md'
  const text = readFileSync(join(root, file), 'utf8')
  expect(scanProject(root).find(r => r.file === file)).toMatchObject({ milestone: 'M1', feature: 'core',
    arch: [target], title: '验证内核', status: 'open', acTotal: 1, hasEvidence: false })
  expect(cli('check', ['--scan']).status).toBe(0)
  expect(cli('new', [...args.slice(0, 3), '--title', '覆盖']).status).toBe(1)
  expect(readFileSync(join(root, file), 'utf8')).toBe(text)
  expect(cli('new', ['another', '--feature', 'missing']).status).toBe(1)
  expect(cli('new', ['../escape', '--feature', 'bugfix']).status).toBe(1)
})

it('rejects retired --strict-drift', () => {
  const retired = cli('check', ['--strict-drift'], serializeJsonl(scanProject(root)))
  expect(retired.status).toBe(1)
  expect(retired.stderr).toContain('--strict-drift')
})

it('ignores newer architecture commits but detects branch conflicts and uncommitted worktree items', () => {
  const git = (...args: string[]) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' })
  git('init', '-q', '-b', 'main')
  const entry = (path: string, text: string) => 'M 100644 inline ' + path + '\ndata ' + Buffer.byteLength(text) + '\n' + text + '\n'
  // Import fixed local history; the fixture needs neither a user identity nor a live branch switch.
  const commit = (ref: string, time: number) => 'commit refs/heads/' + ref + '\ncommitter PM <pm@example.org> ' + time + ' +0000\ndata 2\npm\n'
  const initial = commit('main', 100) + entry(work, spec) + entry(arch, '# 设计\n## 接口\n')
  const later = commit('main', 200) + entry(arch, '# 设计变更\n## 接口\n')
  const other = commit('review', 300) + entry(work, spec.replace('status: done', 'status: verifying'))
  execFileSync('git', ['-C', root, 'fast-import', '--quiet'], { input: initial + '\n' + later + '\n' + other + '\ndone\n' })
  const plain = serializeJsonl(scanProject(root))
  expect(plain).not.toContain('"lastCommitAt"')
  expect(cli('check', [], plain)).toMatchObject({ status: 0, stderr: '' })
  expect(checkProject(scanProject(root, { branches: true }))).toContainEqual(expect.objectContaining({ reason: '跨分支状态冲突：adapter' }))
  const tree = join(root, 'review-tree')
  git('worktree', 'add', '-q', tree, 'review')
  writeFileSync(join(tree, work), spec)
  writeFileSync(join(tree, 'docs/work/other.md'), spec.replace('status: done', 'status: open'))
  const cross = scanProject(root, { branches: true })
  expect(checkProject(cross).some(issue => issue.reason.includes('跨分支状态冲突'))).toBe(false)
  expect(cross.find(r => r.file === 'docs/work/other.md')).toMatchObject({ activeBranch: 'review', status: 'open' })
})
