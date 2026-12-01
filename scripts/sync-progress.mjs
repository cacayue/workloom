import { execFileSync } from 'node:child_process'
import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'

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

const readText = relPath => readFileSync(resolve(ROOT, relPath), 'utf8')
const runCmd = (cmd, ...args) =>
  execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', timeout: 30000 }).trim()
const escapeCell = text => String(text).replaceAll('|', '\\|')
const issueUrl = num => `https://github.com/${REPO}/issues/${num}`
const issueChip = num => `[#${num}](${issueUrl(num)})`
const hasLabel = (issue, name) => issue.labels.some(l => l.name === name)
const codeOfMilestone = m => m.title.match(/^(M\d+(?:\.\d+)?)(?=$|[：:\s])/i)?.[1].toUpperCase() ?? null
const roadmap = JSON.parse(readText('docs/roadmap.json'))
const stageOrder = roadmap.milestones.map(m => m.code)
const maturityLabels = { experimental: 'Experimental', beta: 'Beta', 'production-ready': 'Production-Ready', 'forward-looking': 'Forward Looking' }

function parseScalar(raw) {
  if (raw.startsWith('[') && raw.at(-1) === ']') {
    return raw
      .slice(1, -1)
      .split(',')
      .filter(Boolean)
      .map(v => parseScalar(v.trim()))
  }
  return /^\d+$/.test(raw) ? Number(raw) : raw.replace(/^(['"])(.*)\1$/, '$2')
}

function loadPlans() {
  return globSync('docs/dev-plan/{active,archive}/*/PLAN.md', { cwd: ROOT })
    .sort()
    .map(path => {
      const head = readText(path).match(/^---\r?\n([\s\S]*?)\r?\n---/u)?.[1] ?? ''
      const meta = Object.fromEntries(
        Array.from(head.matchAll(/^(\w+):\s*(.+)$/gm), ([, k, v]) => [k, parseScalar(v.trim())]),
      )
      const folder = basename(dirname(path))
      const folderMatch = folder.match(/^\d{4}-\d{2}-\d{2}-issue-(\d+)-(.+)$/)
      return {
        path,
        isActive: path.includes('/active/'),
        topic: folderMatch?.[2] ?? folder,
        ...meta,
        issue: meta.issue ?? Number(folderMatch?.[1] ?? 0),
      }
    })
}

const ACTIVE_RFC_STATUSES = new Set(['draft', 'accepted', 'implementing'])

function loadRfcs() {
  return globSync('docs/rfcs/*.md', { cwd: ROOT })
    .filter(path => basename(path) !== 'README.md')
    .sort()
    .map(path => {
      const content = readText(path)
      const head = content.match(/^---\r?\n([\s\S]*?)\r?\n---/u)?.[1] ?? ''
      const meta = Object.fromEntries(
        Array.from(head.matchAll(/^(\w+):\s*(.+)$/gm), ([, k, v]) => [k, parseScalar(v.trim())]),
      )
      const title = content.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? basename(path, '.md')
      return {
        path,
        title,
        ...meta,
      }
    })
}

function fetchRemoteData() {
  try {
    const gh = (...args) => JSON.parse(runCmd('gh', ...args))
    const miles = gh('api', `repos/${REPO}/milestones?state=all&per_page=100`)
    const issues = gh(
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
    const prs = gh(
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
    console.warn('GitHub 采集失败：', error.code ?? error.status ?? error.message)
    return null
  }
}

export function isVerifiedStatus(verifyStatus) {
  return (
    typeof verifyStatus === 'string' &&
    /^verified(?:-[a-z0-9][a-z0-9-]*)?$/i.test(verifyStatus.trim())
  )
}

function hasVerifiedPlanEvidence(slotArchived) {
  return slotArchived.length > 0 && slotArchived.every(p => isVerifiedStatus(p.verify_status))
}

export function deriveOfflineSlotStatus(slot, activePlans, archivedPlans) {
  const slotActive = activePlans.filter(p => slot.issues.includes(p.issue))
  if (slotActive.some(p => p.code_status === 'merged')) return 'pending-verify'
  if (slotActive.length > 0) return 'in-progress'
  const slotArchived = archivedPlans.filter(p => slot.issues.includes(p.issue))
  if (slotArchived.length === 0) return 'planned'
  const allArchived = slot.issues.every(n => slotArchived.some(p => p.issue === n))
  if (allArchived && hasVerifiedPlanEvidence(slotArchived)) return 'verified'
  return allArchived || slotArchived.some(p => !isVerifiedStatus(p.verify_status))
    ? 'pending-verify'
    : 'planned'
}

function deriveOpenSlotStatus(openIssues, slotActive) {
  const pendingVerify =
    openIssues.some(i => hasLabel(i, 'state:pending-verify')) ||
    slotActive.some(p => p.code_status === 'merged')
  if (pendingVerify) return 'pending-verify'
  if (openIssues.some(i => hasLabel(i, 'state:in-progress')) || slotActive.length > 0) return 'in-progress'
  if (openIssues.length > 0 && openIssues.every(i => hasLabel(i, 'state:parked'))) return 'parked'
  return 'planned'
}

export function deriveSlotStatus(slot, remote, activePlans, archivedPlans) {
  if (slot.issues.length === 0) return 'unplanned'
  if (!remote) return deriveOfflineSlotStatus(slot, activePlans, archivedPlans)
  const slotActive = activePlans.filter(p => slot.issues.includes(p.issue))
  const bound = slot.issues.map(n => remote.issueMap.get(n)).filter(Boolean)
  const openIssues = bound.filter(i => i.state === 'OPEN')
  const allClosed = bound.length === slot.issues.length && openIssues.length === 0
  if (allClosed && slotActive.length === 0) {
    const slotArchived = archivedPlans.filter(p => slot.issues.includes(p.issue))
    return hasVerifiedPlanEvidence(slotArchived) ? 'verified' : 'pending-verify'
  }
  return deriveOpenSlotStatus(openIssues, slotActive)
}

function matchRemoteMilestone(stageCode, expMiles) {
  if (!stageCode) return null
  const exact = expMiles.find(m => codeOfMilestone(m) === stageCode)
  if (exact) return exact
  const major = stageCode.split('.')[0]
  return expMiles.find(m => codeOfMilestone(m) === major) ?? null
}

function hasExactOpenIssues(stageCode, remote) {
  if (!remote) return false
  const rm = matchRemoteMilestone(stageCode, remote.expMiles)
  if (!rm || codeOfMilestone(rm) !== stageCode) return false
  return remote.open.some(i => i.milestone?.title === rm.title && !hasLabel(i, 'state:parked'))
}

export function resolveActiveStageCode(enrichedCaps, remote) {
  if (!remote) {
    const branch = collectLocalTrees().trees[0]?.branch
    const code = branch?.match(/^milestone\/(m\d+\.\d+)$/i)?.[1].toUpperCase()
    if (stageOrder.includes(code)) return code
  }
  const incomplete = stageOrder.find(code => {
    const stageCaps = enrichedCaps.filter(c => c.milestone === code)
    return stageCaps.some(c => c.status !== 'verified') || hasExactOpenIssues(code, remote)
  })
  return incomplete ?? stageOrder.at(-1)
}

function computeHorizonMap(activeStageCode) {
  const activeIdx = stageOrder.indexOf(activeStageCode)
  return new Map(roadmap.milestones.map((m, idx) => {
    if (m.horizonMode === 'forward-looking') return [m.code, 'Forward Looking']
    if (idx < activeIdx) return [m.code, 'Shipped']
    return [m.code, idx === activeIdx ? 'Current (Now)' : 'Next']
  }))
}

function renderStageSummaryTable(roadmap, enrichedCaps, horizonMap) {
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

function renderWaves(enrichedCaps, horizonMap) {
  const stageRank = new Map(stageOrder.map((code, idx) => [code, idx]))
  const lines = ['## 2. 按版本波次查看能力']
  for (const wave of ['Current (Now)', 'Next', 'Forward Looking', 'Shipped']) {
    lines.push('', '### ' + wave)
    for (const lane of roadmap.lanes) {
      const cards = enrichedCaps
        .filter(c => c.lane === lane.id && horizonMap.get(c.milestone) === wave)
        .sort((a, b) => (stageRank.get(a.milestone) ?? 999) - (stageRank.get(b.milestone) ?? 999))
      if (!cards.length) continue
      lines.push('', '#### ' + lane.name, '')
      for (const c of cards) {
        lines.push(`- **${c.title}** · ${c.milestone} · ${maturityLabels[c.maturity]} · ${STATUS_META[c.status].label} — ${c.summary} ${c.issues.map(issueChip).join(' ')}`.trimEnd())
      }
    }
  }
  return lines
}

function writeAutoDocument(relPath, defaultTemplate, autoLines, activeCode, normalizeFooter) {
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
  if (next !== original) writeFileSync(file, next.replace(/^(updated_at:\s*).+$/m, `$1${today}`))
}

function syncRoadmapDoc(roadmap, enrichedCaps, remote, activeStageCode) {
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
  const template = (today, code) =>
    `---\ntype: roadmap\nmilestone: ${code ?? 'M1.3'}\nupdated_at: ${today}\n---\n\n# Workloom 全局路线图（领域 × 体验里程碑）\n\n派生只读视图，由 \`pnpm progress:sync\` 从 [docs/roadmap.json](docs/roadmap.json)、[开发实施计划](docs/dev-plan/README.md) 与 GitHub Issues/Milestones 同源生成；不手写实时完成状态。\n\n${AUTO_START}\n${AUTO_END}\n\n[当前进度](PROGRESS.md) · [目标架构](docs/architecture/README.md) · [提案](docs/rfcs/README.md) · [计划索引](docs/dev-plan/README.md) · [延迟事项](TODOS.md)\n`
  writeAutoDocument('ROADMAP.md', template, lines, activeStageCode)
}

function describeMergedVerifyHint(verifyStatus) {
  if (verifyStatus === 'pending-e2e') return '待实机验收后归档'
  return isVerifiedStatus(verifyStatus) ? '已验待归档' : '请核对验收要求后归档'
}

function planArchiveWarning(plan, remote) {
  if (remote?.issues.some(i => i.number === plan.issue && i.state === 'CLOSED')) {
    return `[#${plan.issue}](${plan.path}) 对应 Issue 已关闭，请运行 pnpm run plan:archive ${plan.issue} 归档。`
  }
  if (plan.code_status === 'implemented' && isVerifiedStatus(plan.verify_status)) {
    return `[#${plan.issue}](${plan.path}) 已实现并验证，请核对是否已合入，合入后运行 pnpm run plan:archive ${plan.issue} 归档。`
  }
  return null
}

function planMergeWarning(plan, remote) {
  if (plan.code_status === 'merged') {
    return `[#${plan.issue}](${plan.path}) 已合入，${describeMergedVerifyHint(plan.verify_status)}。`
  }
  if (plan.prs?.length && plan.prs.every(n => remote?.prs.some(pr => pr.number === n))) {
    return `[#${plan.issue}](${plan.path}) 关联 PR 均已合入，请更新 code_status。`
  }
  return null
}

function collectPlanWarnings(activePlans, remote) {
  return activePlans.flatMap(p => [planArchiveWarning(p, remote), planMergeWarning(p, remote)].filter(Boolean))
}

function resolveBranchStageCode(branchCode, activeStageCode) {
  if (!branchCode) return activeStageCode
  if (stageOrder.includes(branchCode)) return branchCode
  return stageOrder.find(c => c.startsWith(branchCode + '.')) ?? activeStageCode
}

function isActiveOpenInMile(issue, mile) {
  return Boolean(mile && issue.milestone?.title === mile.title && !hasLabel(issue, 'state:parked'))
}

function isUnboundExperienceIssue(issue, boundSet) {
  if (!issue.milestone?.title || !/^M\d/i.test(issue.milestone.title)) return false
  return !hasLabel(issue, 'type:bug') && !boundSet.has(issue.number)
}

function collectRoadmapDriftWarnings(roadmap, enrichedCaps, stageCode, mile, remote) {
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
  collectHistoricalMileWarnings(enrichedCaps, stageCode, remote.expMiles, warnings)
  return warnings
}

function isReadyToCloseMile(rm, seenMiles, curIdx, enrichedCaps, expMiles) {
  if (!rm || seenMiles.has(rm.number) || rm.state !== 'open' || rm.open_issues !== 0) return false
  const mappedStages = stageOrder.filter(s => matchRemoteMilestone(s, expMiles)?.number === rm.number)
  return mappedStages.every(
    s => stageOrder.indexOf(s) < curIdx && enrichedCaps.filter(c => c.milestone === s).every(c => c.status === 'verified'),
  )
}

function collectHistoricalMileWarnings(enrichedCaps, stageCode, expMiles, warnings) {
  const curIdx = stageOrder.indexOf(stageCode)
  const seenMiles = new Set()
  for (const code of stageOrder.slice(0, Math.max(0, curIdx))) {
    const rm = matchRemoteMilestone(code, expMiles)
    if (isReadyToCloseMile(rm, seenMiles, curIdx, enrichedCaps, expMiles)) {
      seenMiles.add(rm.number)
      warnings.push(`远端里程碑 ${rm.title} 已无未关事项但仍为 Open，请核对后关闭。`)
    }
  }
}

function renderTrackProgress(mile, remote) {
  const formatIssue = i => `[#${i.number}](${i.url}) ${i.title.replace(/[<>]/g, '')}`
  const lines = []
  const mermaidTracks = []
  for (const [label, step] of [['foundation', 'Step 1 · 基础代码架构'], ['flow', 'Step 2 · 核心体验链路']]) {
    const track = remote.issues.filter(i => i.milestone?.title === mile.title && hasLabel(i, 'track:' + label))
    const closedCount = track.filter(i => i.state === 'CLOSED').length
    mermaidTracks.push([label, `${closedCount}/${track.length}`])
    const openLinks = track.filter(i => i.state === 'OPEN').map(formatIssue).join('、') || '无'
    lines.push(`### ${step}（track:${label}）`, '', `${closedCount} / ${track.length} 已关闭；未关闭：${openLinks}`, '')
  }
  return { lines, mermaidTracks }
}

function renderActiveMilestoneSection(mile, stageMeta, stageCaps, remote) {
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

function renderFocusSections(mile, remote) {
  const isCurrent = i => !!mile && i.milestone?.title === mile.title
  const isGov = i => i.milestone?.title === 'Governance'
  const formatIssue = i => `[#${i.number}](${i.url}) ${i.title.replace(/[<>]/g, '')}`
  const lines = []
  for (const [state, title, limit] of [['pending-verify', '待我验收', 8], ['in-progress', '进行中', 5], ['ready', '前沿可开工', 5]]) {
    const focus = remote.open
      .filter(i => (isCurrent(i) || isGov(i)) && hasLabel(i, 'state:' + state))
      .sort((a, b) => Number(isCurrent(b)) - Number(isCurrent(a)) || a.number - b.number)
      .slice(0, limit)
    lines.push('', `### ${title}（state:${state}）`, '', ...(focus.length > 0 ? focus.map(i => '- ' + formatIssue(i)) : ['暂无。']))
  }
  return lines
}

function renderExperienceMermaid(footer) {
  const nodeId = code => 'S_' + code.replace('.', '_')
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
      name: basename(t.match(/^worktree (.+)$/m)[1]),
      branch: t.match(/^branch refs\/heads\/(.+)$/m)?.[1] ?? 'detached HEAD',
    }))
  return { branch, sha, trees }
}

function ensureProgressFooterLinks(tail) {
  let next = tail
  if (!next.includes('[全局路线图](ROADMAP.md)')) {
    next = next.replace('[架构路线](docs/architecture/README.md)', '[全局路线图](ROADMAP.md) · [架构路线](docs/architecture/README.md)')
  }
  if (!next.includes('[提案](docs/rfcs/README.md)')) {
    next = next.replace('[计划](docs/dev-plan/README.md)', '[提案](docs/rfcs/README.md) · [计划](docs/dev-plan/README.md)')
  }
  return next
}

function renderActiveRfcLines(rfcs) {
  const active = rfcs.filter(rfc => ACTIVE_RFC_STATUSES.has(rfc.status))
  if (active.length === 0) return []
  return [
    '',
    '## 活跃跨模块提案（RFC）',
    '',
    ...active.map(rfc => {
      const issuePart = Number.isInteger(rfc.issue) && rfc.issue > 0 ? `#${rfc.issue} ` : ''
      const adrs = Array.isArray(rfc.adrs) && rfc.adrs.length > 0 ? ` · ADR ${rfc.adrs.join(', ')}` : ''
      return `- [${issuePart}${rfc.title}](${rfc.path}) · \`${rfc.status}\`${adrs}`
    }),
  ]
}

function renderLocalSceneLines(trees, sha, totalPlans, activePlans) {
  const activeLines =
    activePlans.length > 0
      ? ['', ...activePlans.map(p => `- [#${p.issue}](${p.path}) · ${p.code_status} / ${p.verify_status}`)]
      : []
  return [
    '## 本地现场',
    '',
    `主工作区：${trees[0].name} (${trees[0].branch}) · dev：${sha}`,
    '',
    `计划：活动 ${activePlans.length} · 归档 ${totalPlans - activePlans.length}`,
    ...activeLines,
  ]
}

function renderDriftLines(warnings) {
  const body = warnings.length > 0 ? ['> [!warning]', ...warnings.map(w => '> - ' + w)] : ['未发现漂移。']
  return ['', '## 漂移检查', '', ...body]
}

function syncProgressDoc(roadmap, enrichedCaps, plans, activePlans, rfcs, remote, activeStageCode) {
  const { branch, sha, trees } = collectLocalTrees()
  const branchCode = branch.match(/^milestone\/(m\d+(?:\.\d+)?)$/i)?.[1].toUpperCase() ?? null
  if (!/^(?:milestone\/|dev$|main$)/.test(branch)) {
    console.warn('切片 Worktree 不应提交 PROGRESS.md，请仅在里程碑集成节点刷新')
  }
  console.log('并行切片 Worktree：', trees.slice(1).map(t => `${t.name} (${t.branch})`).join('、') || '无')
  const lines = renderLocalSceneLines(trees, sha, plans.length, activePlans)
  const warnings = collectPlanWarnings(activePlans, remote)
  const stageCode = resolveBranchStageCode(branchCode, activeStageCode)
  const footer = appendRemoteProgress(roadmap, enrichedCaps, stageCode, remote, lines, warnings)
  lines.push(...renderActiveRfcLines(rfcs))
  const governance = remote?.miles.find(m => m.title === 'Governance')
  lines.push('', '## Engineering Health / 工程治理轨道', '', 'Governance 开放事项：' + (governance?.open_issues ?? '未知'), '', '### 治理主题索引', '')
  for (const item of roadmap.engineeringHealth) lines.push(`- ${item.title}：${item.issues.map(issueChip).join(' ')}`)
  if (trees.length - 1 > 3) warnings.push(`本地附加工作树 ${trees.length - 1} 个，超过盘点阈值 3；请核对活跃与已合入切片。`)
  lines.push(...renderDriftLines(warnings))
  if (footer) lines.push(...renderExperienceMermaid(footer))
  const template = (today, code) =>
    `---\ntype: dashboard\nmilestone: ${code ?? '待展开'}\nupdated_at: ${today}\n---\n\n# Workloom 进度\n\n派生只读视图，正式合同以 GitHub Issue 为准。\n\n## 手动聚焦\n\n先验收已合入的体验，再推进下一切片。\n\n${AUTO_START}\n${AUTO_END}\n\n[全局路线图](ROADMAP.md) · [架构路线](docs/architecture/README.md) · [提案](docs/rfcs/README.md) · [计划](docs/dev-plan/README.md) · [Obsidian 视图](docs/progress.base) · [延迟事项](TODOS.md)\n`
  writeAutoDocument('PROGRESS.md', template, lines, footer?.stageCode ?? stageCode, ensureProgressFooterLinks)
}

function collectMissingStateWarnings(mile, remote) {
  if (!mile) return []
  return remote.open
    .filter(item => item.milestone?.title === mile.title && !item.labels.some(l => l.name.startsWith('state:')))
    .map(i => `[#${i.number}](${i.url}) ${i.title.replace(/[<>]/g, '')} 缺少 state:* 标签。`)
}

function buildProgressFooter(stageCode, mile, verifiedCount, totalSlots, mermaidTracks, remote) {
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

function appendRemoteProgress(roadmap, enrichedCaps, stageCode, remote, lines, warnings) {
  if (!remote) {
    lines.push('', '> [!warning]', '> GitHub 在线数据不可用，当前仅展示本地 Git 与 dev-plan 视图')
    return { stageCode, mileTag: stageCode, fRatio: '未知', eRatio: '未知', summary: '' }
  }
  const mile = matchRemoteMilestone(stageCode, remote.expMiles)
  const stageMeta = roadmap.milestones.find(m => m.code === stageCode)
  const stageCaps = enrichedCaps.filter(c => c.milestone === stageCode)
  const { lines: mileLines, mermaidTracks, verifiedCount } = renderActiveMilestoneSection(mile, stageMeta, stageCaps, remote)
  lines.push(...mileLines, ...renderFocusSections(mile, remote))
  warnings.push(
    ...collectMissingStateWarnings(mile, remote),
    ...collectRoadmapDriftWarnings(roadmap, enrichedCaps, stageCode, mile, remote),
  )
  if (remote.issues.length === 500) warnings.push('Issue 列表达到 500 条上限，分轨与焦点统计仅覆盖本次采集。')
  return buildProgressFooter(stageCode, mile, verifiedCount, stageCaps.length, mermaidTracks, remote)
}

function main(argv) {
  const roadmapOnly = argv.includes('--roadmap-only')
  const plans = loadPlans()
  const activePlans = plans.filter(p => p.isActive)
  const archivedPlans = plans.filter(p => !p.isActive)
  const rfcs = loadRfcs()
  const remote = fetchRemoteData()
  const enrichedCaps = roadmap.capabilities.map(slot => ({
    ...slot,
    status: deriveSlotStatus(slot, remote, activePlans, archivedPlans),
  }))
  const activeStageCode = resolveActiveStageCode(enrichedCaps, remote)
  syncRoadmapDoc(roadmap, enrichedCaps, remote, activeStageCode)
  if (!roadmapOnly) syncProgressDoc(roadmap, enrichedCaps, plans, activePlans, rfcs, remote, activeStageCode)
}

if (import.meta.filename === resolve(process.argv[1] ?? '')) {
  main(process.argv.slice(2))
}
