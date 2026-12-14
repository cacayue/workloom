import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { markdownHeadings } from '../lib/markdown.mts'
import { localMarkdown, markdownFiles, runCli } from './files.mts'
import { projectHistory } from './git.mts'
import { parseMilestoneMarkdown, parseWorkItemMarkdown } from './markdown.mts'
import type { ArchAnchorRecord, PmRecord } from './types.mts'

export { parseJsonl } from './jsonl.mts'
export { parseMilestoneMarkdown, parseWorkItemMarkdown }

function sortKey(record: PmRecord) {
  switch (record.kind) {
    case 'arch_anchor': return record.file + '#' + record.anchor
    case 'milestone': return record.code
    default: return record.id
  }
}
function compare(a: string, b: string) { return a === b ? 0 : a < b ? -1 : 1 }
function sorted(records: PmRecord[]) {
  return records.toSorted((a, b) => compare(a.kind, b.kind) ||
    (a.kind === 'milestone' && b.kind === 'milestone' ? a.order - b.order : 0) ||
    compare(sortKey(a), sortKey(b)))
}

export function scanProject(root = process.cwd(), options: { branches?: boolean } = {}): PmRecord[] {
  const read = (file: string) => readFileSync(resolve(root, file), 'utf8')
  const history = projectHistory(root)
  const milestones = markdownFiles(root, 'docs/milestones').map(file => parseMilestoneMarkdown(read(file), file))
  const features = milestones.flatMap(m => m.features)
  const items = markdownFiles(root, 'docs/work').map(file => {
    const item = parseWorkItemMarkdown(read(file), file)
    const date = history?.date(file)
    if (date) item.lastCommitAt = date
    return item
  })
  if (options.branches) history?.branches(items)
  for (const item of items) {
    if (!item.arch.length) item.arch = features.find(f => f.milestone === item.milestone && f.slug === item.feature)?.arch ?? []
  }
  const docs = new Set(markdownFiles(root, 'docs/architecture'))
  for (const ref of [...features, ...items].flatMap(r => r.arch).concat(milestones.flatMap(m => m.milestone.directions))) {
    docs.add(ref.split('#')[0]!)
  }
  const anchors: ArchAnchorRecord[] = []
  for (const file of docs) {
    const path = localMarkdown(root, file)
    if (!path) continue
    const headings = markdownHeadings(readFileSync(path, 'utf8'))
    headings.set('', file)
    const lastCommitAt = history?.date(file)
    for (const [anchor, heading] of headings) anchors.push({
      kind: 'arch_anchor', file, anchor, heading, ...(lastCommitAt && { lastCommitAt }),
    })
  }
  return sorted([...anchors, ...milestones.map(m => m.milestone), ...features, ...items])
}

export function serializeJsonl(records: PmRecord[]) {
  return sorted(records).map(r => JSON.stringify(r) + '\n').join('')
}

if (import.meta.main) await runCli(() => {
  const { values } = parseArgs({
    options: {
      branches: { type: 'boolean', default: false },
      root: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  })
  if (values.help) {
    console.error('用法：pnpm pm:scan [--branches] [--root <dir>]')
    return
  }
  if (values.root === '') throw Error('--root 需要非空路径')
  process.stdout.write(serializeJsonl(scanProject(values.root, { branches: values.branches })))
})
