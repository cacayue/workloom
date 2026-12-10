import { publishPlanOutputs } from './lib/plan-outputs.mts'
import { parsePlan } from './lib/plan-frontmatter.mts'
import type roadmapData from '../docs/roadmap.json'
import { execFileSync } from 'node:child_process'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const REPO = 'cacayue/workloom'
const AUTO_START = '<!-- auto:start -->'
const AUTO_END = '<!-- auto:end -->'
const STATUS_META = {
  unplanned: { icon: '🟠', label: '🟠 待拆票' },
  verified: { icon: '✅', label: '✅ 已验落地' },
  'pending-verify': { icon: '🔵', label: '🔵 待验收' },
  'in-progress': { icon: '🔄', label: '🔄 进行中' },
  parked: { icon: '⏸', label: '⏸ 已挂起' },
  planned: { icon: '📋', label: '📋 待开工' },
}

type Roadmap = typeof roadmapData
type Stage = Roadmap['milestones'][number]
type Cap = Roadmap['capabilities'][number] & {status: keyof typeof STATUS_META}
type Evidence = {issue: number; related_issues?: number[]; status?: string; code_status?: string; verify_status?: string}
type Plan = Evidence & {path: string; isActive: boolean; prs?: number[]}
type Mile = {number: number; title: string; state: string; open_issues: number; closed_issues: number}
type IssueState = {state: string; labels: {name: string}[]; milestone?: {title: string} | null}
type Issue = IssueState & {number: number; title: string; url: string}
type Remote = NonNullable<ReturnType<typeof fetchRemoteData>>
type StageRemote = {expMiles: Mile[]; open: IssueState[]}


const readText = (relPath: string) => readFileSync(resolve(ROOT, relPath), 'utf8')
const runCmd = (cmd: string, ...args: string[]) =>
  execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', timeout: 30000 }).trim()
const escapeCell = (text: unknown) => String(text).replaceAll('|', '\\|')
const issueUrl = (num: number) => `https://github.com/${REPO}/issues/${num}`
const issueChip = (num: number) => `[#${num}](${issueUrl(num)})`
const hasLabel = (issue: IssueState, name: string) => issue.labels.some(l => l.name === name)
const codeOfMilestone = (m: Mile) => m.title.match(/^(M\d+(?:\.\d+)?)(?=$|[：:\s])/i)?.[1]?.toUpperCase() ?? null
const roadmap: Roadmap = JSON.parse(readText('docs/roadmap.json'))
const stageOrder = roadmap.milestones.map(m => m.code)
const maturityLabels: Record<string, string> = { experimental: 'Experimental', beta: 'Beta', 'production-ready': 'Production-Ready', 'forward-looking': 'Forward Looking' }

function loadPlans(projection?: {source: string; target: string; text: string}) {
  return globSync('docs/plans/{active,archive}/*/PLAN.md', { cwd: ROOT }).map(path => path.replaceAll('\\','/')).sort().map(source => {
    const projected = projection?.source === source ? projection : undefined
    const path = projected?.target ?? source
    return { ...parsePlan(projected?.text ?? readText(path), path), path, isActive: path.includes('/active/') }
  })
}

function fetchRemoteData() {
  try {
    const gh = (...args: string[]) => JSON.parse(runCmd('gh', ...args))
    const miles: Mile[] = gh('api', `repos/${REPO}/milestones?state=all&per_page=100`)
    const issues: Issue[] = gh(
      'issue',
      'list',
      '-R',
      REPO,
      '--state',
      'all',
      '--limit',
      '500',
      '--json',
      'number,title,state,milestone,labels,url,updatedAt',
    )
    const prs: {number: number}[] = gh(
      'pr',
      'list',
      '-R',
      REPO,
      '--state',
      'merged',
      '--limit',
      '30',
      '--json',
      'number,title,mergedAt,headRefName,url',
    )
    const expMiles = miles
      .filter(m => /^M\d/i.test(m.title))
      .sort((a, b) => a.title.localeCompare(b.title, 'en', { numeric: true }))
    return {
      miles,
      expMiles,
      issues,
      open: issues.filter(i => i.state === 'OPEN'),
      issueMap: new Map(issues.map(i => [i.number, i])),
      prs,
    }
  } catch (error) {
    console.warn('GitHub 采集失败：', (error as NodeJS.ErrnoException).code ?? (error as {status?: number}).status ?? (error as Error).message)
    return null
  }
}

export function isVerifiedStatus(verifyStatus: unknown) {
  return (
    typeof verifyStatus === 'string' &&
    /^verified(?:-[a-z0-9][a-z0-9-]*)?$/i.test(verifyStatus.trim())
  )
}

const covers = (p: Evidence, issue: number) => p.issue === issue || p.related_issues?.includes(issue)

function hasVerifiedPlanEvidence(slotArchived: Evidence[]) {
  return slotArchived.length > 0 && slotArchived.every(p => isVerifiedStatus(p.verify_status))
}

export function deriveOfflineSlotStatus(slot: Pick<Cap, "issues">, activePlans: Evidence[], archivedPlans: Evidence[]): keyof typeof STATUS_META {
  const slotActive = activePlans.filter(p => p.status !== 'draft' && slot.issues.some(n => covers(p, n)))
  if (slotActive.some(p => p.code_status === 'merged')) return 'pending-verify'
  if (slotActive.length > 0) return 'in-progress'
  const slotArchived = archivedPlans.filter(p => slot.issues.some(n => covers(p, n)))
  if (slotArchived.length === 0) return 'planned'
  const allArchived = slot.issues.every(n => slotArchived.some(p => covers(p, n)))
  if (allArchived && hasVerifiedPlanEvidence(slotArchived)) return 'verified'
  return allArchived || slotArchived.some(p => !isVerifiedStatus(p.verify_status))
    ? 'pending-verify'
    : 'planned'
}

function deriveOpenSlotStatus(openIssues: IssueState[], slotActive: Evidence[]) {
  const pendingVerify =
    openIssues.some(i => hasLabel(i, 'state:pending-verify')) ||
    slotActive.some(p => p.code_status === 'merged')
  if (pendingVerify) return 'pending-verify'
  if (openIssues.some(i => hasLabel(i, 'state:in-progress')) || slotActive.length > 0) return 'in-progress'
  if (openIssues.length > 0 && openIssues.every(i => hasLabel(i, 'state:parked'))) return 'parked'
  return 'planned'
}

export function deriveSlotStatus(slot: Pick<Cap, "issues">, remote: {issueMap: ReadonlyMap<number, IssueState>} | null, activePlans: Evidence[], archivedPlans: Evidence[]): keyof typeof STATUS_META {
  if (slot.issues.length === 0) return 'unplanned'
  const local = deriveOfflineSlotStatus(slot, activePlans, archivedPlans)
  if (!remote) return local
  const slotActive = activePlans.filter(p => p.status !== 'draft' && slot.issues.some(n => covers(p, n)))
  const bound = slot.issues.map(n => remote.issueMap.get(n)).filter(i => i !== undefined)
  const openIssues = bound.filter(i => i.state === 'OPEN')
  const allClosed = bound.length === slot.issues.length && bound.every(i => i.state === 'CLOSED')
  if (allClosed && slotActive.length === 0) {
    const slotArchived = archivedPlans.filter(p => slot.issues.some(n => covers(p, n)))
    return hasVerifiedPlanEvidence(slotArchived) ? 'verified' : 'pending-verify'
  }
  if (!openIssues.length) return local
  return deriveOpenSlotStatus(openIssues, slotActive)
}

function matchRemoteMilestone(stageCode: string, expMiles: Mile[]) {
  if (!stageCode) return null
  const exact = expMiles.find(m => codeOfMilestone(m) === stageCode)
  if (exact) return exact
  const major = stageCode.split('.')[0]
  return expMiles.find(m => codeOfMilestone(m) === major) ?? null
}

function hasExactOpenIssues(stageCode: string, remote: StageRemote | null) {
  if (!remote) return false
  const rm = matchRemoteMilestone(stageCode, remote.expMiles)
  if (!rm || codeOfMilestone(rm) !== stageCode) return false
  return remote.open.some(i => i.milestone?.title === rm.title && !hasLabel(i, 'state:parked'))
}

function isExactClosedMilestone(stageCode: string, remote: StageRemote | null) {
  if (!remote) return false
  const rm = matchRemoteMilestone(stageCode, remote.expMiles)
  return !!rm && codeOfMilestone(rm) === stageCode && rm.state === 'closed'
}

export function resolveActiveStageCode(enrichedCaps: Pick<Cap, 'milestone' | 'status'>[], remote: StageRemote | null) {
  if (!remote) {
    const branch = collectLocalTrees().trees[0]?.branch
    const code = branch?.match(/^milestone\/(m\d+\.\d+)$/i)?.[1]?.toUpperCase()
    if (code && stageOrder.includes(code)) return stageOrder.slice(0,stageOrder.indexOf(code))
      .find(stage => enrichedCaps.some(c => c.milestone === stage && c.status === 'pending-verify')) ?? code
  }
  const incomplete = stageOrder.find(code => {
    if (isExactClosedMilestone(code, remote)) return false
    const stageCaps = enrichedCaps.filter(c => c.milestone === code)
    return stageCaps.some(c => c.status !== 'verified') || hasExactOpenIssues(code, remote)
  })
  return incomplete ?? stageOrder.at(-1)!
}

function computeHorizonMap(activeStageCode: string) {
  const activeIdx = stageOrder.indexOf(activeStageCode)
  return new Map(roadmap.milestones.map((m, idx) => {
    if (m.horizonMode === 'forward-looking') return [m.code, 'Forward Looking']
    if (idx < activeIdx) return [m.code, 'Shipped']
    return [m.code, idx === activeIdx ? 'Current (Now)' : 'Next']
  }))
}

function renderStageSummaryTable(roadmap: Roadmap, enrichedCaps: Cap[], horizonMap: Map<string, string>) {
  const rows = roadmap.milestones.map(m => {
    const caps = enrichedCaps.filter(c => c.milestone === m.code)
    const verified = caps.filter(c => c.status === 'verified').length
    const unplanned = caps.filter(c => c.status === 'unplanned').length
    const horizon = horizonMap.get(m.code)
    return `| [${m.code} · ${escapeCell(m.title)}](${m.archRef}) | ${horizon} | ${verified} / ${caps.length} | ${unplanned} | ${escapeCell(m.goal)} | ${escapeCell(m.nonGoals.join('；'))} |`
  })
  return [
    '## 1. 版本周期与成熟度总览',
    '',
    '| 阶段 | 定位 | 能力槽完成度 | 待拆票 | 目标闭环摘要 | 本阶段不做（Non-Goals） |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows,
  ]
}

function renderWaves(enrichedCaps: Cap[], horizonMap: Map<string, string>) {
  const laneNames = new Map(roadmap.lanes.map(lane => [lane.id, lane.name]))
  const trackRank = (track: string) => (track === 'foundation' ? 0 : 1)
  const trackTag = (track: string) => (track === 'foundation' ? '底座' : '功能')
  const lines = ['## 2. 按里程碑查看功能路线']
  for (const wave of ['Current (Now)', 'Next', 'Forward Looking', 'Shipped']) {
    const waveStages = roadmap.milestones.filter(m => horizonMap.get(m.code) === wave)
    if (!waveStages.length) continue
    lines.push('', '### ' + wave)
    for (const stage of waveStages) {
      const cards = enrichedCaps
        .filter(c => c.milestone === stage.code)
        .sort((a, b) => trackRank(a.track) - trackRank(b.track))
      if (!cards.length) continue
      lines.push('', `#### ${stage.code} · ${stage.title}`, '')
      for (const c of cards) {
        const lane = laneNames.get(c.lane) ?? c.lane
        lines.push(`- **[${trackTag(c.track)}] ${c.title}** · ${lane} · ${maturityLabels[c.maturity]} · ${STATUS_META[c.status].label} — ${c.summary} ${c.issues.map(issueChip).join(' ')}`.trimEnd())
      }
    }
  }
  return lines
}

function prepareAutoDocument(relPath: string, defaultTemplate: (today: string, code: string) => string, autoLines: string[], activeCode: string, normalizeFooter?: (tail: string) => string) {
  const file = resolve(ROOT, relPath)
  const today = new Date().toISOString().slice(0, 10)
  const original = existsSync(file) ? readText(relPath) : defaultTemplate(today, activeCode)
  const validMarkers =
    original.split(AUTO_START).length === 2 &&
    original.split(AUTO_END).length === 2 &&
    original.indexOf(AUTO_START) < original.indexOf(AUTO_END)
  if (!validMarkers) throw new Error(`${relPath} 自动区标记异常，保留原文件`)
  const rawTail = original.slice(original.indexOf(AUTO_END))
  const tail = normalizeFooter ? normalizeFooter(rawTail) : rawTail
  const bodyNext =
    original.slice(0, original.indexOf(AUTO_START) + AUTO_START.length) +
    '\n\n' +
    autoLines.join('\n') +
    '\n\n' +
    tail
  const next = activeCode ? bodyNext.replace(/^(milestone:[^\S\n]*).+$/m, `$1${activeCode}`) : bodyNext
  if (next !== original) return {file, text: next.replace(/^(updated_at:\s*).+$/m, `$1${today}`) }
}

function syncRoadmapDoc(roadmap: Roadmap, enrichedCaps: Cap[], remote: Remote | null, activeStageCode: string) {
  const horizonMap = computeHorizonMap(activeStageCode)
  const lines = []
  if (!remote) {
    lines.push(
      '> [!warning]',
      '> GitHub 在线数据不可用，当前为离线退化模式（仅依据 `docs/roadmap.json` 与本地 `PLAN.md` 推导状态）。',
      '',
    )
  }
  lines.push(
    ...renderStageSummaryTable(roadmap, enrichedCaps, horizonMap),
    '',
    ...renderWaves(enrichedCaps, horizonMap),
  )
  const template = (today: string, code: string) =>
    `---\ntype: roadmap\nmilestone: ${code ?? 'M1.3'}\nupdated_at: ${today}\n---\n\n# Workloom 全局路线图（领域 × 体验里程碑）\n\n派生只读视图，由 \`pnpm progress:sync\` 从 [docs/roadmap.json](docs/roadmap.json)、[开发实施计划](docs/plans/README.md) 与 GitHub Issues/Milestones 同源生成；不手写实时完成状态。\n\n${AUTO_START}\n${AUTO_END}\n\n[当前进度](PROGRESS.md) · [目标架构](docs/architecture/README.md) · [计划索引](docs/plans/README.md) · [延迟事项](TODOS.md)\n`
  return prepareAutoDocument('ROADMAP.md', template, lines, activeStageCode)
}

function describeMergedVerifyHint(verifyStatus: unknown) {
  if (verifyStatus === 'pending-e2e') return '待实机验收后归档'
  return isVerifiedStatus(verifyStatus) ? '已验待归档' : '请核对验收要求后归档'
}

function planArchiveWarning(plan: Plan, remote: Remote | null) {
  if (remote?.issues.some(i => i.number === plan.issue && i.state === 'CLOSED')) {
    return `[#${plan.issue}](${plan.path}) 对应 Issue 已关闭，请运行 pnpm run plan:archive ${plan.issue} 归档。`
  }
  return null
}

function planMergeWarning(plan: Plan, remote: Remote | null) {
  if (plan.code_status === 'merged') {
    return `[#${plan.issue}](${plan.path}) 已合入，${describeMergedVerifyHint(plan.verify_status)}。`
  }
  if (plan.prs?.length && plan.prs.every(n => remote?.prs.some(pr => pr.number === n))) {
    return `[#${plan.issue}](${plan.path}) 关联 PR 均已合入，请更新 code_status。`
  }
  return null
}

function collectPlanWarnings(activePlans: Plan[], remote: Remote | null) {
  return activePlans.flatMap(p => [planArchiveWarning(p, remote), planMergeWarning(p, remote)].filter(w => w !== null))
}

function resolveBranchStageCode(branchCode: string | null, activeStageCode: string) {
  if (!branchCode) return activeStageCode
  if (stageOrder.includes(branchCode)) return branchCode
  return stageOrder.find((c) => c.startsWith(branchCode + '.')) ?? activeStageCode
}

function isActiveOpenInMile(issue: Issue, mile: Mile | null) {
  return Boolean(mile && issue.milestone?.title === mile.title && !hasLabel(issue, 'state:parked'))
}

function isUnboundExperienceIssue(issue: Issue, boundSet: Set<number>) {
  if (!issue.milestone?.title || !/^M\d/i.test(issue.milestone.title)) return false
  return !hasLabel(issue, 'type:bug') && !boundSet.has(issue.number)
}

function collectRoadmapDriftWarnings(roadmap: Roadmap, enrichedCaps: Cap[], stageCode: string, mile: Mile | null, remote: Remote) {
  const warnings = []
  const unplanned = enrichedCaps.filter(c => c.milestone === stageCode && c.status === 'unplanned')
  const hasOpenActive = remote.open.some(i => isActiveOpenInMile(i, mile))
  if (!hasOpenActive && unplanned.length > 0) {
    warnings.push(
      `当前里程碑存在 ${unplanned.length} 项未拆票能力槽（${unplanned.map(s => s.id).join('、')}），请对照 ROADMAP.md 拆票后再判定收口。`,
    )
  }
  const boundSet = new Set(roadmap.capabilities.flatMap(c => c.issues))
  for (const issue of remote.issues.filter(i => isUnboundExperienceIssue(i, boundSet))) {
    warnings.push(`[#${issue.number}](${issue.url}) 未绑定 docs/roadmap.json 能力槽，请核对范围归属或移入 TODOS.md。`)
  }
  collectHistoricalMileWarnings(enrichedCaps, stageCode, remote, warnings)
  return warnings
}

function isReadyToCloseMile(rm: Mile | null, seenMiles: Set<number>, curIdx: number, enrichedCaps: Cap[], expMiles: Mile[]) {
  if (!rm || seenMiles.has(rm.number) || rm.state !== 'open' || rm.open_issues !== 0) return false
  const mappedStages = stageOrder.filter(s => matchRemoteMilestone(s, expMiles)?.number === rm.number)
  return mappedStages.every(
    s => stageOrder.indexOf(s) < curIdx && enrichedCaps.filter(c => c.milestone === s).every(c => c.status === 'verified'),
  )
}

function collectHistoricalMileWarnings(enrichedCaps: Cap[], stageCode: string, remote: StageRemote, warnings: string[]) {
  const { expMiles } = remote
  const curIdx = stageOrder.indexOf(stageCode)
  const seenMiles = new Set<number>()
  for (const code of stageOrder.slice(0, Math.max(0, curIdx))) {
    if (isExactClosedMilestone(code, remote)) {
      const pending = enrichedCaps.filter(c => c.milestone === code && c.status === 'pending-verify')
      if (pending.length > 0) {
        warnings.push(`远端里程碑 ${code} 已关闭，但仍有待验收能力槽（${pending.map(c => c.id).join('、')}）。`)
      }
    }
    const rm = matchRemoteMilestone(code, expMiles)
    if (rm && isReadyToCloseMile(rm, seenMiles, curIdx, enrichedCaps, expMiles)) {
      seenMiles.add(rm.number)
      warnings.push(`远端里程碑 ${rm.title} 已无未关事项但仍为 Open，请核对后关闭。`)
    }
  }
}

function renderTrackProgress(mile: Mile, remote: Remote) {
  const formatIssue = (i: Issue) => `[#${i.number}](${i.url}) ${i.title.replace(/[<>]/g, '')}`
  const lines = []
  const mermaidTracks = []
  for (const [label, step] of [['foundation', 'Step 1 · 基础代码架构'], ['flow', 'Step 2 · 核心体验链路']] as const) {
    const track = remote.issues.filter(i => i.milestone?.title === mile.title && hasLabel(i, 'track:' + label))
    const closedCount = track.filter(i => i.state === 'CLOSED').length
    mermaidTracks.push([label, `${closedCount}/${track.length}`])
    const openLinks = track.filter(i => i.state === 'OPEN').map(formatIssue).join('、') || '无'
    lines.push(`### ${step}（track:${label}）`, '', `${closedCount} / ${track.length} 已关闭；未关闭：${openLinks}`, '')
  }
  return { lines, mermaidTracks }
}

function renderActiveMilestoneSection(mile: Mile | null, stageMeta: Stage, stageCaps: Cap[], remote: Remote) {
  const verifiedCount = stageCaps.filter(c => c.status === 'verified').length
  const unplannedSlots = stageCaps.filter(c => c.status === 'unplanned')
  const title = mile?.title ?? `${stageMeta.code}: ${stageMeta.title}`
  const lines = ['', `## ${title}`, '']
  if (mile) lines.push(`总进度：${mile.closed_issues} / ${mile.closed_issues + mile.open_issues} 已关闭`)
  lines.push(`架构能力槽：${verifiedCount} / ${stageCaps.length} 已验落地（待拆票 ${unplannedSlots.length} 项）`, '')
  const trackData = mile ? renderTrackProgress(mile, remote) : { lines: [], mermaidTracks: [] }
  lines.push(...trackData.lines)
  if (unplannedSlots.length > 0) {
    lines.push(
      '### 待拆票能力槽（docs/roadmap.json）',
      '',
      ...unplannedSlots.map(s => `- \`${s.id}\`（${s.lane} · track:${s.track}）：${s.title} · [架构参考](${s.archRef})`),
      '',
    )
  }
  return { lines, mermaidTracks: trackData.mermaidTracks, verifiedCount }
}

function renderFocusSections(mile: Mile | null, remote: Remote) {
  const isCurrent = (i: Issue) => !!mile && i.milestone?.title === mile.title
  const isGov = (i: Issue) => i.milestone?.title === 'Governance'
  const formatIssue = (i: Issue) => `[#${i.number}](${i.url}) ${i.title.replace(/[<>]/g, '')}`
  const lines = []
  for (const [state, title, limit] of [['pending-verify', '待我验收', 8], ['in-progress', '进行中', 5], ['ready', '前沿可开工', 5]] as const) {
    const focus = remote.open
      .filter(i => (isCurrent(i) || isGov(i)) && hasLabel(i, 'state:' + state))
      .sort((a, b) => Number(isCurrent(b)) - Number(isCurrent(a)) || a.number - b.number)
      .slice(0, limit)
    lines.push('', `### ${title}（state:${state}）`, '', ...(focus.length > 0 ? focus.map(i => '- ' + formatIssue(i)) : ['暂无。']))
  }
  return lines
}

function renderExperienceMermaid(footer: ReturnType<typeof buildProgressFooter>) {
  const nodeId = (code: string) => 'S_' + code.replace('.', '_')
  const curIdx = stageOrder.indexOf(footer.stageCode)
  const chain = stageOrder.map((code, idx) => {
    const label = idx === curIdx ? footer.mileTag : idx < curIdx ? `${code} · 已达成` : code
    return `${nodeId(code)}["${label}"]`
  }).join(' --> ')
  const curId = curIdx >= 0 ? nodeId(footer.stageCode) : null
  const trackEdges = curId
    ? [`  F["基础代码架构 ${footer.fRatio}"] --> ${curId}`, `  E["核心体验链路 ${footer.eRatio}"] --> ${curId}`]
    : []
  return ['', '## 体验路线', '', '```mermaid', 'flowchart LR', ...trackEdges, `  ${chain}`, '```', '', footer.summary]
}

function collectLocalTrees() {
  const branch = runCmd('git', 'branch', '--show-current') || 'detached HEAD'
  const sha = runCmd('git', 'rev-parse', '--short', 'dev')
  const trees = runCmd('git', 'worktree', 'list', '--porcelain')
    .split('\n\n')
    .filter(t => !/^prunable/m.test(t))
    .map(t => ({
      name: basename(t.match(/^worktree (.+)$/m)![1]!),
      branch: t.match(/^branch refs\/heads\/(.+)$/m)?.[1] ?? 'detached HEAD',
    }))
  return { branch, sha, trees }
}

function ensureRoadmapInFooter(tail: string) {
  if (tail.includes('[全局路线图](ROADMAP.md)')) return tail
  return tail.replace('[架构路线](docs/architecture/README.md)', '[全局路线图](ROADMAP.md) · [架构路线](docs/architecture/README.md)')
}

function renderLocalSceneLines(trees: ReturnType<typeof collectLocalTrees>['trees'], sha: string, totalPlans: number, activePlans: Plan[]) {
  const activeLines =
    activePlans.length > 0
      ? ['', ...activePlans.map(p => `- [#${p.issue}](${p.path}) · ${p.code_status} / ${p.verify_status}`)]
      : []
  return [
    '## 本地现场',
    '',
    `主工作区：${trees[0]!.name} (${trees[0]!.branch}) · dev：${sha}`,
    '',
    `计划：活动 ${activePlans.length} · 归档 ${totalPlans - activePlans.length}`,
    ...activeLines,
  ]
}

function renderDriftLines(warnings: string[]) {
  const body = warnings.length > 0 ? ['> [!warning]', ...warnings.map((w) => '> - ' + w)] : ['未发现漂移。']
  return ['', '## 漂移检查', '', ...body]
}

function syncProgressDoc(roadmap: Roadmap, enrichedCaps: Cap[], plans: Plan[], activePlans: Plan[], remote: Remote | null, activeStageCode: string) {
  const { branch, sha, trees } = collectLocalTrees()
  const branchCode = branch.match(/^milestone\/(m\d+(?:\.\d+)?)$/i)?.[1]?.toUpperCase() ?? null
  if (!/^(?:milestone\/|dev$|main$)/.test(branch)) {
    console.warn('切片 Worktree 不应提交 PROGRESS.md，请仅在里程碑集成节点刷新')
  }
  console.log('并行切片 Worktree：', trees.slice(1).map(t => `${t.name} (${t.branch})`).join('、') || '无')
  const lines = renderLocalSceneLines(trees, sha, plans.length, activePlans)
  const warnings = collectPlanWarnings(activePlans, remote)
  const branchStage = resolveBranchStageCode(branchCode, activeStageCode)
  const stageCode = stageOrder.slice(0,stageOrder.indexOf(branchStage))
    .find(stage => !isExactClosedMilestone(stage, remote) && enrichedCaps.some(c => c.milestone === stage && c.status === 'pending-verify')) ?? branchStage
  const footer = appendRemoteProgress(roadmap, enrichedCaps, stageCode, remote, lines, warnings)
  const governance = remote?.miles.find(m => m.title === 'Governance')
  lines.push('', '## Engineering Health / 工程治理轨道', '', 'Governance 开放事项：' + (governance?.open_issues ?? '未知'), '', '### 治理主题索引', '')
  for (const item of roadmap.engineeringHealth) lines.push(`- ${item.title}：${item.issues.map(issueChip).join(' ')}`)
  if (trees.length - 1 > 3) warnings.push(`本地附加工作树 ${trees.length - 1} 个，超过盘点阈值 3；请核对活跃与已合入切片。`)
  lines.push(...renderDriftLines(warnings))
  if (footer) lines.push(...renderExperienceMermaid(footer))
  const template = (today: string, code: string) =>
    `---\ntype: dashboard\nmilestone: ${code ?? '待展开'}\nupdated_at: ${today}\n---\n\n# Workloom 进度\n\n派生只读视图，正式合同以 GitHub Issue 为准。\n\n## 手动聚焦\n\n先验收已合入的体验，再推进下一切片。\n\n${AUTO_START}\n${AUTO_END}\n\n[全局路线图](ROADMAP.md) · [架构路线](docs/architecture/README.md) · [计划](docs/plans/README.md) · [Obsidian 视图](docs/progress.base) · [延迟事项](TODOS.md)\n`
  return prepareAutoDocument('PROGRESS.md', template, lines, footer?.stageCode ?? stageCode, ensureRoadmapInFooter)
}

function collectMissingStateWarnings(mile: Mile | null, remote: Remote) {
  if (!mile) return []
  return remote.open
    .filter(item => item.milestone?.title === mile.title && !item.labels.some(l => l.name.startsWith('state:')))
    .map(i => `[#${i.number}](${i.url}) ${i.title.replace(/[<>]/g, '')} 缺少 state:* 标签。`)
}

function buildProgressFooter(stageCode: string, mile: Mile | null, verifiedCount: number, totalSlots: number, mermaidTracks: string[][], remote: Remote) {
  const issueRatio = mile ? `${mile.closed_issues}/${mile.closed_issues + mile.open_issues}` : '0/0'
  const parkedOpen = remote.open.filter(i => hasLabel(i, 'state:parked')).length
  return {
    stageCode,
    mileTag: `${stageCode} · ${issueRatio} · 槽位 ${verifiedCount}/${totalSlots}`,
    fRatio: mermaidTracks.find(([k]) => k === 'foundation')?.[1] ?? '-',
    eRatio: mermaidTracks.find(([k]) => k === 'flow')?.[1] ?? '-',
    summary: `挂起事项（state:parked）：${parkedOpen}`,
  }
}

function appendRemoteProgress(roadmap: Roadmap, enrichedCaps: Cap[], stageCode: string, remote: Remote | null, lines: string[], warnings: string[]) {
  if (!remote) {
    lines.push('', '> [!warning]', '> GitHub 在线数据不可用，当前仅展示本地 Git 与 dev-plan 视图')
    return { stageCode, mileTag: stageCode, fRatio: '未知', eRatio: '未知', summary: '' }
  }
  const mile = matchRemoteMilestone(stageCode, remote.expMiles)
  const stageMeta = roadmap.milestones.find(m => m.code === stageCode)
  const stageCaps = enrichedCaps.filter(c => c.milestone === stageCode)
  const { lines: mileLines, mermaidTracks, verifiedCount } = renderActiveMilestoneSection(mile, stageMeta!, stageCaps, remote)
  lines.push(...mileLines, ...renderFocusSections(mile, remote))
  warnings.push(
    ...collectMissingStateWarnings(mile, remote),
    ...collectRoadmapDriftWarnings(roadmap, enrichedCaps, stageCode, mile, remote),
  )
  if (remote.issues.length === 500) warnings.push('Issue 列表达到 500 条上限，分轨与焦点统计仅覆盖本次采集。')
  return buildProgressFooter(stageCode, mile, verifiedCount, stageCaps.length, mermaidTracks, remote)
}

export function prepareProgress(roadmapOnly: boolean, projection?: Parameters<typeof loadPlans>[0]) {
  const plans = loadPlans(projection)
  const activePlans = plans.filter(p => p.isActive)
  const archivedPlans = plans.filter(p => !p.isActive)
  const remote = fetchRemoteData()
  const enrichedCaps = roadmap.capabilities.map(slot => ({
    ...slot,
    status: deriveSlotStatus(slot, remote, activePlans, archivedPlans),
  }))
  const activeStageCode = resolveActiveStageCode(enrichedCaps, remote)
  return [syncRoadmapDoc(roadmap, enrichedCaps, remote, activeStageCode),
    roadmapOnly ? undefined : syncProgressDoc(roadmap, enrichedCaps, plans, activePlans, remote, activeStageCode)].filter(output => output !== undefined)
}

if (import.meta.filename === resolve(process.argv[1] ?? '')) {
  publishPlanOutputs(prepareProgress(process.argv.includes('--roadmap-only')))
}
