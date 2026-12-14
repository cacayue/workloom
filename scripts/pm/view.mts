import { existsSync, readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { readStdin, writeFileAtomic } from '../lib/inputs.mts'
import { fail } from '../lib/repo.mts'
import { anchorKey, checkProject } from './check.mts'
import { runCli } from './files.mts'
import { featureProgress, indexProject } from './project.mts'
import { parseJsonl } from './scan.mts'
import { tracks } from './types.mts'
import type { MilestoneRecord, PmRecord, WorkItemRecord } from './types.mts'

const mdLink = (label: string, target: string) => '[' + label + '](' + target + ')'
const milestoneLink = (m: MilestoneRecord) => mdLink(m.code + ' · ' + m.title, m.file)
const cell = (s: string) => s.replaceAll('|', '\\|').replaceAll('\n', ' ')

function roadmap(records: PmRecord[]) {
  const { milestones, features, children } = indexProject(records)
  const headings = new Map(records.filter(r => r.kind === 'arch_anchor').map(a => [a.file + '#' + a.anchor, a.heading]))
  const archLink = (ref: string) => mdLink(headings.get(anchorKey(ref)) ?? ref, ref)
  const product = milestones.filter(m => m.code !== 'Governance')
  const lines = ['# 产品路线图', '', '## Now', '']
  for (const m of product.filter(m => m.status === 'active')) {
    lines.push('### ' + milestoneLink(m), '', m.goal, '')
    if (m.nonGoals.length) lines.push('范围边界：' + m.nonGoals.join(' '), '')
    lines.push('| Feature | 架构 | 已完成工作项 | 状态 |', '| --- | --- | ---: | --- |')
    for (const f of features.filter(f => f.milestone === m.code)) {
      const work = children(m.code, f.slug)
      const { done, state } = featureProgress(work)
      lines.push('| ' + [cell(f.title), cell(f.arch.map(archLink).join('、')), done + '/' + work.length, state].join(' | ') + ' |')
    }
    lines.push('')
  }
  const [next, ...later] = product.filter(m => m.status === 'draft')
  lines.push('## Next', '')
  if (next) lines.push('### ' + milestoneLink(next), '', next.goal, '', '待当前里程碑验收后头脑风暴校准。', '')
  lines.push('## Later', '')
  for (const m of later) lines.push('- ' + milestoneLink(m) + (m.directions.length ? '：' + m.directions.map(archLink).join('、') : ''))
  lines.push('', '## Shipped', '')
  for (const m of product.filter(m => m.status === 'shipped'))
    lines.push('- ' + milestoneLink(m) + (m.releasedTag ? ' (' + m.releasedTag + ')' : '') + '：' + m.goal.replaceAll('\n', ' '))
  const governance = milestones.find(m => m.code === 'Governance')
  if (governance) lines.push('', '[工程治理档案](' + governance.file + ')')
  return lines.join('\n') + '\n'
}

function status(records: PmRecord[]) {
  const { milestones, features, items, children } = indexProject(records)
  const label = (i: WorkItemRecord) => {
    const issue = /\/issues\/(\d+)\/?$/.exec(i.ref ?? '')?.[1]
    return (issue ? '#' + issue : i.id) + ' ' + i.title
  }
  const verifying = items.filter(i => i.status === 'verifying')
  const lines = ['🔵 待验收（verifying） · ' + verifying.length, ...verifying.map(i => '  ' + label(i))]
  const issues = checkProject(records)
  for (const item of items) {
    const state = item.external?.issueState
    if (state === 'CLOSED' && item.status !== 'done' || state === 'OPEN' && item.status === 'done')
      issues.push({ file: item.file, line: 1, severity: 'warning', reason: label(item) + '：本地 ' + item.status + '，远端 ' + state })
  }
  lines.push('', '⚠️ 告警 · ' + issues.length, ...issues.map(i => '  ' + i.file + ':' + i.line + ': ' + i.reason))
  for (const m of milestones.filter(m => m.status === 'active')) {
    lines.push('', m.code + ' · ' + m.title)
    const groups = features.filter(f => f.milestone === m.code).map(f => ({ slug: f.slug, title: f.title }))
    for (const { slug, title } of [...groups, ...tracks.map(track => ({ slug: track, title: track }))]) {
      const work = children(m.code, slug)
      lines.push('  ' + title + (!work.length ? (tracks.includes(slug) ? ' · 无工作项' : ' · 待拆解') : ''))
      for (const i of work) {
        const mark = i.status === 'done' ? 'x' : i.status === 'verifying' ? '~' : i.activeBranch ? '>' : ' '
        const extra = [i.activeBranch, i.external?.prUrl, i.external?.ci && 'CI: ' + i.external.ci].filter(Boolean)
        lines.push('    [' + mark + '] ' + label(i) + (extra.length ? ' · ' + extra.join(' · ') : ''))
      }
    }
  }
  return lines.join('\n') + '\n'
}

function coverage(records: PmRecord[]) {
  const { items, features } = indexProject(records)
  const lines = ['| 架构章节 | Feature | done | verifying | open |', '| --- | --- | ---: | ---: | ---: |']
  for (const a of records.filter(r => r.kind === 'arch_anchor')) {
    const key = a.file + '#' + a.anchor
    const work = items.filter(i => i.arch.some(ref => anchorKey(ref) === key))
    const planned = features.filter(f => f.arch.some(ref => anchorKey(ref) === key))
    if (!a.anchor && !work.length && !planned.length) continue
    const label = planned.length ? planned.map(f => f.id).join('、') : work.length ? '—' : '未覆盖'
    lines.push('| ' + [cell(a.file + (a.anchor ? '#' + a.anchor : '')), cell(label),
      ...(['done', 'verifying', 'open'] as const).map(s => work.filter(i => i.status === s).length)].join(' | ') + ' |')
  }
  return lines.join('\n') + '\n'
}

export function renderView(records: PmRecord[], format: string) {
  switch (format) {
    case 'roadmap': return roadmap(records)
    case 'status': return status(records)
    case 'coverage': return coverage(records)
    case 'json': return JSON.stringify(records, null, 2) + '\n'
    default: throw Error('未知视图：' + format)
  }
}

if (import.meta.main) await runCli(async (signal) => {
  const { values } = parseArgs({
    options: {
      format: { type: 'string', default: 'status' },
      write: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  })
  const usage = '用法：pnpm pm:scan | pnpm pm:view [--format status|roadmap|coverage|json] [--write <file>]'
  if (values.help) {
    console.error(usage)
    return
  }
  if (values.write === '') fail('--write 需要非空路径', 2)
  if (process.stdin.isTTY) fail(usage, 2)
  const content = renderView(parseJsonl(await readStdin(signal)), values.format)
  if (!values.write) process.stdout.write(content)
  else if (!existsSync(values.write) || readFileSync(values.write, 'utf8') !== content) writeFileAtomic(values.write, content)
})
