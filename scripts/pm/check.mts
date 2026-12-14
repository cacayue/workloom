import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { readStdin } from '../lib/inputs.mts'
import { createAnchorChecker } from '../lib/markdown.mts'
import { fail } from '../lib/repo.mts'
import { localMarkdown, runCli } from './files.mts'
import { parseJsonl, scanProject } from './scan.mts'
import { isMilestoneStatus, isWorkStatus } from './jsonl.mts'
import { tracks, workSections } from './types.mts'
import type { PmCheckIssue, PmRecord, WorkItemRecord } from './types.mts'

export function anchorKey(ref: string) {
  const [file, fragment = ''] = ref.split(/#(.*)/s)
  try { return file + '#' + decodeURIComponent(fragment).trim().toLowerCase() } catch { return ref }
}

export function doneErrors(item: WorkItemRecord) {
  const errors: string[] = []
  if (item.status === 'done') {
    if (!item.hasEvidence) errors.push('done 缺少验收证据')
    if (!item.acTotal) errors.push('done 至少需要一条验收标准')
    else if (item.acDone !== item.acTotal) errors.push('done 仍有未勾选的验收标准')
  }
  return errors
}

export function checkProject(records: PmRecord[], options: { root?: string; strictDrift?: boolean } = {}) {
  const issues: PmCheckIssue[] = []
  const milestones = records.filter(r => r.kind === 'milestone')
  const features = records.filter(r => r.kind === 'feature')
  const anchors = new Map(records.filter(r => r.kind === 'arch_anchor').map(r => [r.file + '#' + r.anchor, r]))
  const hasAnchor = createAnchorChecker(path => readFileSync(path, 'utf8'))
  function report(r: PmRecord, reason: string, severity: PmCheckIssue['severity'] = 'error') {
    issues.push({ file: r.file, line: r.kind === 'feature' ? r.line : 1, reason, severity })
  }
  function refs(r: PmRecord, paths: string[]) {
    for (const ref of paths) {
      const [file, fragment = ''] = ref.split(/#(.*)/s)
      const target = options.root === undefined ? undefined : localMarkdown(options.root, file!)
      const valid = options.root === undefined ? anchors.has(anchorKey(ref)) : target && hasAnchor(target, fragment)
      if (!valid) report(r, '架构引用不存在：' + ref)
      const date = anchors.get(anchorKey(ref))?.lastCommitAt
      if (valid && date && r.kind === 'work_item' && r.status === 'done' && r.lastCommitAt &&
          Date.parse(date) > Date.parse(r.lastCommitAt)) {
        report(r, '架构漂移：' + ref + ' 在工作项验收后有新提交', options.strictDrift ? 'error' : 'warning')
      }
    }
  }
  const active = milestones.filter(m => m.status === 'active')
  for (const m of milestones) {
    if (!isMilestoneStatus(m.status)) report(m, '无效里程碑 status: ' + m.status)
    if (m.status === 'active' && active.length > 1) report(m, '同时存在多个 active 里程碑：' + active.map(a => a.code).join(', '))
    if (milestones.filter(x => x.code === m.code).length > 1) report(m, '重复里程碑：' + m.code)
    refs(m, m.directions)
  }
  for (const f of features) {
    if (!milestones.some(m => m.code === f.milestone)) report(f, '未知里程碑：' + f.milestone)
    if (features.some(x => x !== f && x.milestone === f.milestone && x.slug === f.slug)) report(f, '重复 Feature：' + f.slug)
    if (!f.arch.length || !f.accept) report(f, 'Feature 缺少 arch 或 accept')
    refs(f, f.arch)
  }
  for (const item of records.filter(r => r.kind === 'work_item')) {
    const m = milestones.find(x => x.code === item.milestone)
    if (!m) report(item, '未知里程碑：' + item.milestone)
    if (!tracks.includes(item.feature) && !features.some(f => f.milestone === item.milestone && f.slug === item.feature))
      report(item, '未知 Feature：' + item.milestone + '/' + item.feature)
    if (m?.status === 'shipped' && m.code !== 'Governance' && item.status !== 'done') report(item, '已交付里程碑仍有未完成的工作项')
    if (!isWorkStatus(item.status)) report(item, '无效工作项 status: ' + item.status)
    for (const section of workSections) if (!item.sections.includes(section)) report(item, '缺少 ## ' + section)
    for (const reason of doneErrors(item)) report(item, reason)
    if (item.branchConflict) report(item, '跨分支状态冲突：' + item.id)
    refs(item, item.arch)
  }
  return issues
}

if (import.meta.main) await runCli(async (signal) => {
  const { values } = parseArgs({
    options: {
      scan: { type: 'boolean', default: false },
      root: { type: 'string' },
      'strict-drift': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  })
  if (values.help) {
    console.error('用法：pnpm pm:check [--scan] [--root <dir>] [--strict-drift]（或从 stdin 传入 pm:scan JSONL）')
    return
  }
  if (values.root === '') fail('--root 需要非空路径', 2)
  const scanRoot = values.root ?? process.cwd()
  // --scan ignores stdin explicitly; bare TTY defaults to local scan; non-TTY pipe/file validates stdin strictly.
  const scanning = Boolean(values.scan || process.stdin.isTTY)
  const records = scanning ? scanProject(scanRoot) : parseJsonl(await readStdin(signal))
  const checkRoot = values.root ?? (scanning ? scanRoot : undefined)
  for (const issue of checkProject(records, { ...(checkRoot !== undefined && { root: checkRoot }), strictDrift: values['strict-drift'] })) {
    console.error(issue.file + ':' + issue.line + ': ' + (issue.severity === 'warning' ? 'warning: ' : '') + issue.reason)
    if (issue.severity === 'error') process.exitCode = 1
  }
})
