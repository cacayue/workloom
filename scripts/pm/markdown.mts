import { posix } from 'node:path'
import { relativeMarkdownLinks } from '../lib/markdown.mts'
import { isMilestoneStatus, isWorkStatus } from './jsonl.mts'
import { workSections } from './types.mts'
import type { FeatureRecord, MilestoneRecord, WorkItemRecord } from './types.mts'

function document(text: string, file: string) {
  const lines = text.replaceAll('\r\n', '\n').split('\n')
  const end = lines.indexOf('---', 1)
  if (lines[0] !== '---' || end < 0) throw Error(file + ':1: 缺少 frontmatter')
  const fields = new Map<string, string>()
  const arch: string[] = []
  let key = ''
  for (let i = 1; i < end; i++) {
    const rawLine = lines[i]!
    if (/^\s*#/.test(rawLine)) continue
    const line = /^\s*title:/.test(rawLine) ? rawLine.trimEnd() : rawLine.replace(/\s+#.*$/, '').trimEnd()
    if (!line) continue
    const field = /^(\w+):[ \t]*(.*)$/.exec(line)
    if (field && !fields.has(field[1]!)) {
      key = field[1]!
      fields.set(key, field[2]!)
    } else if (key === 'arch' && /^\s*-\s+/.test(line)) {
      arch.push(line.replace(/^\s*-\s+/, ''))
    } else throw Error(file + ':' + (i + 1) + ': 无效或重复字段')
  }
  const get = (name: string) => fields.get(name) ?? ''
  if (get('arch')) arch.push(get('arch'))
  const sections = new Map<string, { line: number; body: string[] }>()
  let section = { line: end + 1, body: [] as string[] }
  let fence = '', title = '', inComment = false
  for (const [i, raw] of lines.slice(end + 1).entries()) {
    const mark = !inComment ? /^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(raw) : null
    if (mark && (!fence || (mark[1]!.startsWith(fence) && !mark[2]!.trim()))) {
      fence = fence ? '' : mark[1]!
      section.body.push('')
    } else if (fence) {
      // Fenced command output can be evidence but cannot declare sections or checklist items.
      section.body.push('    ' + raw)
    } else {
      let line = raw
      if (inComment) {
        const close = line.indexOf('-->')
        if (close < 0) { section.body.push(''); continue }
        line = line.slice(close + 3)
        inComment = false
      }
      line = line.replace(/<!--[\s\S]*?-->/g, '')
      const open = line.indexOf('<!--')
      if (open >= 0) { line = line.slice(0, open); inComment = true }
      if (line.startsWith('## ')) {
        section = { line: end + i + 2, body: [] }
        sections.set(line.slice(3).trim(), section)
      } else {
        if (line.startsWith('# ') && !title) title = line.slice(2).trim()
        section.body.push(line)
      }
    }
  }
  const part = (name: string) => sections.get(name)?.body ?? []
  return { get, title, arch, sections, part }
}

export function parseMilestoneMarkdown(text: string, file: string) {
  const { get, sections, part } = document(text, file)
  const code = get('code'), status = get('status'), order = Number(get('order'))
  if (!code || !get('title') || !get('order') || !Number.isSafeInteger(order) || order < 0) throw Error(file + ':1: 需要 code/title/order')
  if (!isMilestoneStatus(status)) throw Error(file + ':1: 无效里程碑 status: ' + status)
  const milestone: MilestoneRecord = {
    kind: 'milestone', file, code, title: get('title'), status, order,
    ...(get('released_tag') && { releasedTag: get('released_tag') }),
    goal: part('价值闭环').join('\n').trim(),
    nonGoals: part('本阶段不做（Non-Goals）').map(s => s.trim().replace(/^[-*] /, '')).filter(Boolean),
    directions: relativeMarkdownLinks(part('架构方向').join('\n')).map(link => posix.join(posix.dirname(file), link)),
  }
  const features: FeatureRecord[] = []
  let current: FeatureRecord | undefined
  for (const [i, line] of part('Features').entries()) {
    const number = sections.get('Features')!.line + i + 1
    if (line.startsWith('### ')) {
      const heading = /^### F\d+:\s+(\S+)\s+·\s+(.+)$/.exec(line)
      if (!heading) throw Error(file + ':' + number + ': 无效 Feature 标题')
      const slug = heading[1]!
      current = { kind: 'feature', id: code + '/' + slug, milestone: code, file, line: number,
        slug, title: heading[2]!.trim(), arch: [], accept: '' }
      features.push(current)
    } else if (current && line.startsWith('- arch:')) current.arch.push(line.slice(7).trim())
    else if (current && line.startsWith('- accept:')) current.accept = line.slice(9).trim()
  }
  return { milestone, features }
}

function isEvidence(line: string) {
  const value = line.trim().replace(/^[-*]\s*/, '').replace(/^[（(]|[）)。.]$/g, '').trim()
  return /[\p{L}\p{N}]/u.test(value) &&
    !/^(?:todo\b|tbd\b|n\/a$|none$|pending\b|待(?:补|填|验收|提供|验证|完成)|暂无|无$|占位|迁至\s*[\x60]?status:\s*done)/i.test(value)
}

export function parseWorkItemMarkdown(text: string, file: string): WorkItemRecord {
  const { get, arch, title, part, sections } = document(text, file)
  const status = get('status')
  if (!title) throw Error(file + ':1: 缺少工作项 H1 标题')
  if (!isWorkStatus(status)) throw Error(file + ':1: 无效工作项 status: ' + status)
  const ac = part(workSections[0]).flatMap(line => /^ {0,3}[-*+] \[([ xX])\]/.exec(line)?.[1] ?? [])
  return { kind: 'work_item', id: posix.basename(file, '.md'), file, title,
    milestone: get('milestone'), feature: get('feature'), arch, status,
    ...(get('ref') && { ref: get('ref') }), acDone: ac.filter(v => v !== ' ').length, acTotal: ac.length,
    hasEvidence: part(workSections[2]).some(isEvidence), sections: [...sections.keys()] }
}
