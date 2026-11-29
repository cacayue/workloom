import { execFileSync } from 'node:child_process'
import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const read = path => readFileSync(resolve(root, path), 'utf8')
const run = (cmd, ...args) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8', timeout: 30000 }).trim()
const branch = run('git', 'branch', '--show-current') || 'detached HEAD'
const sha = run('git', 'rev-parse', '--short', 'dev')
const trees = run('git', 'worktree', 'list', '--porcelain').split('\n\n').filter(t => !/^prunable/m.test(t)).map(t => ({
  name: basename(t.match(/^worktree (.+)$/m)[1]), branch: t.match(/^branch refs\/heads\/(.+)$/m)?.[1] ?? 'detached HEAD',
}))
function scalar(raw) {
  if (raw.startsWith('[') && raw.at(-1) === ']') return raw.slice(1, -1).split(',').filter(Boolean).map(v => scalar(v.trim()))
  return /^\d+$/.test(raw) ? Number(raw) : raw.replace(/^(['"])(.*)\1$/, '$2')
}
const plans = globSync('docs/dev-plan/{active,archive}/*/PLAN.md', { cwd: root }).sort().map(path => {
  const head = read(path).match(/^---\r?\n([\s\S]*?)\r?\n---/u)?.[1] ?? ''
  return { path, ...Object.fromEntries(Array.from(head.matchAll(/^(\w+):\s*(.+)$/gm), ([, k, v]) => [k, scalar(v.trim())])) }
})
const active = plans.filter(p => p.path.includes('/active/'))
const repo = 'cacayue/workloom'
let remote
try {
  const gh = (...args) => JSON.parse(run('gh', ...args))
  remote = {
    miles: gh('api', 'repos/' + repo + '/milestones?state=all&per_page=100'),
    issues: gh('issue', 'list', '-R', repo, '--state', 'all', '--limit', '100', '--json', 'number,title,state,milestone,labels,url,updatedAt'),
    prs: gh('pr', 'list', '-R', repo, '--state', 'merged', '--limit', '30', '--json', 'number,title,mergedAt,headRefName,url'),
  }
} catch (error) { console.warn('GitHub 采集失败：', error.code ?? error.status) }

const branchCode = branch.match(/^milestone\/(m\d+(?:\.\d+)?)$/i)?.[1].toUpperCase()
if (!/^(?:milestone\/|dev$|main$)/.test(branch)) console.warn('切片 Worktree 不应提交 PROGRESS.md，请仅在里程碑集成节点刷新')
console.log('并行切片 Worktree：', trees.slice(1).map(t => `${t.name} (${t.branch})`).join('、') || '无')
const lines = ['## 本地现场', '', `主工作区：${trees[0].name} (${trees[0].branch}) · dev：${sha}`, '',
  `计划：活动 ${active.length} · 归档 ${plans.length - active.length}`,
  ...(active.length ? ['', ...active.map(p => `- [#${p.issue}](${p.path}) · ${p.code_status} / ${p.verify_status}`)] : [])]
const warnings = []
for (const p of active) {
  if (remote?.issues.some(i => i.number === p.issue && i.state === 'CLOSED')) warnings.push(`[#${p.issue}](${p.path}) 对应 Issue 已关闭，请运行 pnpm run plan:archive ${p.issue} 归档。`)
  else if (p.code_status === 'implemented' && p.verify_status === 'verified') warnings.push(`[#${p.issue}](${p.path}) 已实现并验证，请核对是否已合入，合入后运行 pnpm run plan:archive ${p.issue} 归档。`)
  if (p.code_status === 'merged') warnings.push(`[#${p.issue}](${p.path}) 已合入，${p.verify_status === 'pending-e2e' ? '待实机验收后归档' : p.verify_status === 'verified' ? '已验待归档' : '请核对验收要求后归档'}。`)
  else if (p.prs?.length && p.prs.every(n => remote?.prs.some(pr => pr.number === n))) warnings.push(`[#${p.issue}](${p.path}) 关联 PR 均已合入，请更新 code_status。`)
}
let footer
if (!remote) lines.push('', '> [!warning]', '> GitHub 在线数据不可用，当前仅展示本地 Git 与 dev-plan 视图')
else {
  const { miles, issues } = remote
  const open = issues.filter(i => i.state === 'OPEN')
  const has = (i, name) => i.labels.some(l => l.name === name)
  const expMiles = miles.filter(m => /^M\d/i.test(m.title)).sort((a,b) => a.title.localeCompare(b.title, 'en', { numeric: true }))
  const activeExp = expMiles.find(m => open.some(i => i.milestone?.title === m.title && !has(i, 'state:parked')))
  const codeOf = m => m.title.match(/^(M\d+(?:\.\d+)?)(?=$|[：:\s])/i)?.[1].toUpperCase()
  const branchMile = branchCode && expMiles.find(m => codeOf(m) === branchCode)
  const mile = branchMile ?? activeExp ?? expMiles.at(-1)
  const current = i => !!mile && i.milestone?.title === mile.title
  const gov = i => i.milestone?.title === 'Governance'
  const link = i => `[#${i.number}](${i.url}) ${i.title.replace(/[<>]/g, '')}`
  lines.push('', '## ' + (mile?.title ?? '暂无活跃体验里程碑'), '')
  const mermaidTracks = []
  if (mile) {
    lines.push(`总进度：${mile.closed_issues} / ${mile.closed_issues + mile.open_issues} 已关闭`, '')
    for (const [label, step] of [['foundation','Step 1 · 基础代码架构'], ['flow','Step 2 · 核心体验链路']]) {
      const track = issues.filter(i => current(i) && has(i, 'track:' + label))
      const closedCount = track.filter(i => i.state === 'CLOSED').length
      mermaidTracks.push([label, `${closedCount}/${track.length}`])
      lines.push(`### ${step}（track:${label}）`, '', `${closedCount} / ${track.length} 已关闭；未关闭：${track.filter(i => i.state === 'OPEN').map(link).join('、') || '无'}`, '')
    }
  }
  const mileCode = mile ? (codeOf(mile) ?? mile.title) : branchCode
  const mileTag = mile ? `${mileCode} · ${mile.closed_issues}/${mile.closed_issues + mile.open_issues}` : '待展开'
  const fRatio = mermaidTracks.find(([k]) => k === 'foundation')?.[1] ?? '-'
  const eRatio = mermaidTracks.find(([k]) => k === 'flow')?.[1] ?? '-'
  for (const [state,title,limit] of [['pending-verify','待我验收',8], ['in-progress','进行中',5], ['ready','前沿可开工',5]]) {
    const focus = open.filter(i => (current(i) || gov(i)) && has(i,'state:' + state)).sort((a,b) => Number(current(b))-Number(current(a)) || a.number-b.number).slice(0,limit)
    lines.push('', `### ${title}（state:${state}）`, '', ...(focus.length ? focus.map(i => '- ' + link(i)) : ['暂无。']))
  }
  for (const i of open.filter(current)) if (!i.labels.some(l => l.name.startsWith('state:'))) warnings.push(link(i) + ' 缺少 state:* 标签。')
  footer = {
    summary: `开放事项：Governance ${open.filter(gov).length} · state:parked ${open.filter(i => has(i,'state:parked')).length}`,
    mileCode,
    mileTag,
    fRatio,
    eRatio,
  }
  if (issues.length === 100) warnings.push('Issue 列表达到 100 条上限，分轨与焦点统计仅覆盖本次采集。')
}
lines.push('', '## 漂移检查', '', ...(warnings.length ? ['> [!warning]', ...warnings.map(w => '> - ' + w)] : ['未发现漂移。']))
if (remote) {
  const stages = ['M1.1', 'M1.2', 'M1.3', 'M2', 'M3']
  const nodeId = code => 'S_' + code.replace('.', '_')
  const chain = stages.map(code => {
    const label = code === footer.mileCode ? footer.mileTag : (stages.indexOf(code) < stages.indexOf(footer.mileCode) ? `${code} · 已达成` : code)
    return `${nodeId(code)}["${label}"]`
  }).join(' --> ')
  const curId = footer.mileCode && stages.includes(footer.mileCode) ? nodeId(footer.mileCode) : null
  lines.push('', '## 体验路线', '', '```mermaid', 'flowchart LR', ...(curId ? [`  F["基础代码架构 ${footer.fRatio}"] --> ${curId}`, `  E["核心体验链路 ${footer.eRatio}"] --> ${curId}`] : []), `  ${chain}`, '```', '', footer.summary)
}
const start = '<!-- auto:start -->', end = '<!-- auto:end -->'
const file = resolve(root,'PROGRESS.md')
const today = new Date().toISOString().slice(0,10)
const activeCode = footer?.mileCode ?? branchCode
const original = existsSync(file) ? read(file) : `---\ntype: dashboard\nmilestone: ${activeCode ?? '待展开'}\nupdated_at: ${today}\n---\n\n# Workloom 进度\n\n派生只读视图，正式合同以 GitHub Issue 为准。\n\n## 手动聚焦\n\n先验收已合入的体验，再推进下一切片。\n\n${start}\n${end}\n\n[架构路线](docs/architecture/README.md) · [计划](docs/dev-plan/README.md) · [Obsidian 视图](docs/progress.base) · [延迟事项](TODOS.md)\n`
if ([start,end].some(m => original.split(m).length !== 2) || original.indexOf(start) > original.indexOf(end)) throw new Error('PROGRESS.md 自动区标记异常，保留原文件')
const bodyNext = original.slice(0,original.indexOf(start)+start.length) + '\n\n' + lines.join('\n') + '\n\n' + original.slice(original.indexOf(end))
const next = activeCode ? bodyNext.replace(/^(milestone:[^\S\n]*).+$/m, `$1${activeCode}`) : bodyNext
if (next !== original) writeFileSync(file,next.replace(/^(updated_at:\s*).+$/m, `$1${today}`))
