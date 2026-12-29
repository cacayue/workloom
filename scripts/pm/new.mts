import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { runCli } from './files.mts'
import { scanProject } from './scan.mts'
import { tracks, workSections } from './types.mts'

export function newWorkItem(root: string, slug: string, options: {
  feature: string; milestone?: string | undefined; title?: string | undefined; ref?: string | undefined
}) {
  if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(slug)) throw Error('需要小写工作项 slug（可含 . 或 -）')
  const records = scanProject(root)
  const candidates = records.filter(r => r.kind === 'milestone').filter(m => options.milestone ? m.code === options.milestone : m.status === 'active')
  const m = candidates[0]
  if (candidates.length !== 1 || !m) throw Error('无法唯一确定里程碑：' + (options.milestone ?? 'active'))
  if (m.status === 'shipped' && m.code !== 'Governance') throw Error('已交付里程碑不接受新工作项：' + m.code)
  if (!tracks.includes(options.feature) && !records.some(r => r.kind === 'feature' && r.milestone === m.code && r.slug === options.feature))
    throw Error('未知 Feature：' + options.feature)
  const title = (options.title ?? slug).trim()
  if (!title || /[\r\n]/.test(title)) throw Error('需要单行标题')
  if (options.ref && (/\s/.test(options.ref) || !URL.canParse(options.ref))) throw Error('ref 需要有效 URL')
  const lines = ['---', 'milestone: ' + m.code, 'feature: ' + options.feature, 'status: open']
  if (options.ref) lines.push('ref: ' + options.ref)
  lines.push('---', '', '# ' + title, '', '## ' + workSections[0], '', '- [ ] 填写可核验的验收标准',
    '', '## ' + workSections[1], '', '- [ ] 填写执行步骤', '', '## ' + workSections[2], '')
  const file = 'docs/work/' + slug + '.md'
  mkdirSync(join(root, 'docs/work'), { recursive: true })
  writeFileSync(join(root, file), lines.join('\n'), { flag: 'wx' })
  return file
}

if (import.meta.main) await runCli(() => {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    feature: { type: 'string' }, milestone: { type: 'string' }, title: { type: 'string' }, ref: { type: 'string' }, root: { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false },
  } })
  if (values.help) {
    console.error('用法：pnpm pm:new <slug> --feature <slug|foundation|bugfix> [--milestone <code >] [--title <text>] [--ref <url>] [--root <dir>]')
    return
  }
  if (positionals.length !== 1 || !values.feature) throw Error('用法：pm:new <slug> --feature <slug|foundation|bugfix>')
  console.log(newWorkItem(values.root ?? process.cwd(), positionals[0]!, { ...values, feature: values.feature }))
})
