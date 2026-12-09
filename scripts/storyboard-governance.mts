import { importSpecifier, forbiddenServerEdge } from './lib/import-specifier.mts'
import type * as TypeScript from 'typescript'
import { readFileSync, readdirSync } from 'node:fs'
import { posix, sep } from 'node:path'
import { createRequire } from 'node:module'

type Stage = {id?:string; code?:string; horizonMode?:string;goal?:string;archRef?:string}
type Lane = {id:string; name:string}
type Capability = {id:string; title?:string; milestone?:string; wave?:string;lane?:string;domain?:string;issues?:unknown[]; archRef?:string; summary?:string; maturity?:string}
type Roadmap = {schemaVersion?:number;milestones?:Stage[];waves?:Stage[];lanes?:Lane[];domains?:Lane[]; capabilities?:Capability[];engineeringHealth?:Capability[]}
const ts: typeof TypeScript = createRequire(new URL('../apps/server/package.json', import.meta.url))('typescript')
const read = (p: string) => readFileSync(p, 'utf8')
const roots = {
  desktop: 'apps/desktop/src',
  server: 'apps/server/src',
  contracts: 'packages/contracts/src',
  'provider-core': 'packages/provider-core/src',
}
const layers = ['transport/http', 'runtime', 'providers', 'settings', 'persistence']
const layer = (p: string) => layers.find(l => p.startsWith(roots.server + '/' + l + '/'))
const rule =
  'INV-01 · 单 Host；ADR-0008 · 持久层不依赖运行与传输；ADR-0009 · contracts 仅承载跨端协议'

function scan() {
  const nodes = Object.keys(roots)
    .concat(layers)
    .map(id => ({ id, files: [] as string[], entries: [] as string[] }))
  const edges: {from:string;to:string;status:string;count:number;files:string[];examples:string[]}[] = []

  function edge(from: string | undefined, to: string | undefined, file: string, sample: string, bad: boolean) {
    if (!from || !to || from === to) return
    let e = edges.find(v => v.from === from && v.to === to)
    if (!e) {
      e = { from, to, status: bad ? 'violation' : 'observed', count: 0, files: [], examples: [] }
      edges.push(e)
    }
    if (bad) e.status = 'violation'
    e.count++
    if (!e.files.includes(file)) e.files.push(file)
    if (e.examples.length < 4) e.examples.push(file + ' · ' + sample)
  }

  for (const [pkg, root] of Object.entries(roots)) {
    for (const name of readdirSync(root, { recursive: true, encoding: "utf8" }).map(p => p.split(sep).join('/')).sort()) {
      if (!/\.tsx?$/.test(name) || /(^|\/)__tests__\/|\.(test|spec)\./.test(name)) continue
      const file = root + '/' + name
      const src = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest)
      const sub = layer(file)
      for (const n of nodes.filter(n => n.id === pkg || n.id === sub)) {
        n.files.push(file)
        if (
          /^((main|index)\.tsx?)$/.test(name) ||
          (n.id === sub &&
            src.statements.some(st => ts.canHaveModifiers(st) && ts.getModifiers(st)?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)))
        ) {
          n.entries.push(file)
        }
      }
      function visit(st: TypeScript.Node) {
        const ref = importSpecifier(st)
        ts.forEachChild(st, visit)
        if (!ref) return
        const spec = ref.text
        const p = posix.join(posix.dirname(file), spec)
        const dest = spec.startsWith('.')
          ? Object.keys(roots).find(
              k => p.startsWith(roots[k as keyof typeof roots] + '/') || p === roots[k as keyof typeof roots] || p === posix.dirname(roots[k as keyof typeof roots]),
            )
          : spec.match(/^@workloom\/(contracts|provider-core|server|desktop)(?:\/|$)/)?.[1]
        const sample = st.getText(src).replace(/\s+/g, ' ')
        edge(
          pkg,
          dest,
          file,
          sample,
          !({
            desktop: ['contracts'],
            server: ['contracts', 'provider-core'],
            contracts: [],
            'provider-core': ['contracts'],
          } as Record<string,string[]>)[pkg]!.includes(dest!),
        )
        if (pkg === 'server' && dest === 'server') {
          edge(
            sub,
            layer(p),
            file,
            sample,
            forbiddenServerEdge(sub?.split('/')[0], layer(p)?.split('/')[0]),
          )
        }
      }
      visit(src)
    }
  }
  return { nodes, edges, rule }
}

function parseRoadmapMarkdown(roadmapText: string) {
  const stageMeta = new Map()
  const capStatus = new Map<string, string>()
  if (!roadmapText) return { stageMeta, capStatus }

  for (const m of roadmapText.matchAll(
    /^\|\s*\[([^\s\]]+)\s*·[^\]]+\]\([^)]+\)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*(\d+)\s*\|/gm,
  )) {
    stageMeta.set(m[1], {
      waveLabel: m[2]!.trim(),
      completion: m[3]!.trim(),
      unsplit: Number(m[4]),
    })
  }

  let stage: string | undefined
  for (const line of roadmapText.split(/\r?\n/)) {
    if (line.startsWith('#')) stage = /^#### (\S+) · /.exec(line)?.[1]
    if (!stage) continue
    const card = /^- \*\*\[(?:底座|功能)\] (.+?)\*\* · [^·]+ · [^·]+ · (.+?) — /.exec(line)
    if (card) capStatus.set(stage + '::' + card[1]!, card[2]!)
  }

  return { stageMeta, capStatus }
}

export function governance(r: Roadmap, stories: {id:string;capabilityIds:string[]}[], progress = '', roadmapText = '') {
  const schemaVersion = Number(r.schemaVersion ?? 1)
  const current = progress.match(/^milestone:\s*(.+)$/m)?.[1]?.trim() ?? ''
  const updatedAt =
    progress.match(/^updated_at:\s*(.+)$/m)?.[1]?.trim() ??
    roadmapText.match(/^updated_at:\s*(.+)$/m)?.[1]?.trim() ??
    ''
  const done = [...progress.matchAll(/\["(M[\d.]+) · 已达成"\]/g)].map(m => m[1])
  const { stageMeta, capStatus } = parseRoadmapMarkdown(roadmapText)

  const stages = [...(r.milestones ?? []), ...(r.waves ?? [])]
    .map(m => {
      const code = m.code ?? m.id!
      const parsed = stageMeta.get(code)
      const horizonMode =
        m.horizonMode ??
        (parsed?.waveLabel === 'Forward Looking' || /^M[2-9]/.test(code ?? '')
          ? 'forward-looking'
          : 'release')
      return {
        ...m,
        code,
        horizonMode,
        waveLabel:
          parsed?.waveLabel ??
          (horizonMode === 'forward-looking'
            ? 'Forward Looking'
            : done.includes(code)
              ? 'Shipped'
              : code === current
                ? 'Current (Now)'
                : 'Next'),
        completion: parsed?.completion ?? '',
        unsplit: parsed?.unsplit ?? null,
      }
    })
    .filter((m, i, a) => m.code && m.code !== 'Governance' && a.findIndex(x => x.code === m.code) === i)

  const lanes = (r.lanes ?? r.domains ?? []).map(g => ({ id: g.id, name: g.name }))
  const groups = [...(r.domains ?? []), ...(r.lanes ?? [])]
  const drift: {severity:string;source:string;message:string;action:string}[] = []
  const warn = (severity: string, source: string, message: string, action: string) => drift.push({ severity, source, message, action })

  for (const m of stages) {
    for (const k of ['goal', 'archRef'] as const) {
      if (!m[k]) warn('high', 'docs/roadmap.json', m.code + ' 缺 ' + k, '补全里程碑定义')
    }
  }

  for (const m of (progress.split(/^## 漂移检查\s*$/m)[1] ?? '')
    .split(/^## /m)[0]!
    .matchAll(/^>?\s*[-*] (.+)$/gm)) {
    warn(
      'high',
      'PROGRESS.md',
      m[1]!.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'),
      '核对进度快照与本地工作区状态',
    )
  }

  const stageByCode = new Map(stages.map(s => [s.code, s]))
  const activeReleaseCodes = new Set([...done, current].filter(Boolean))

  const caps = [
    ...(r.capabilities ?? []),
    ...(r.engineeringHealth ?? []).map(c => ({ ...c, milestone: 'Governance' })),
  ].map(c => {
    const stage = c.milestone ?? c.wave!
    const groupId = c.lane ?? c.domain ?? (stage === 'Governance' ? 'GOV' : '')
    const stageInfo = stageByCode.get(stage)
    const horizonMode =
      stage === 'Governance' ? 'governance' : (stageInfo?.horizonMode ?? 'release')
    const deliveryStatus =
      capStatus.get(stage + '::' + (c.title ?? '')) ??
      (stage === 'Governance'
        ? c.issues?.length
          ? '🛠 持续治理'
          : '🟠 待拆票'
        : c.issues?.length ? '已关联 Issue · 验收状态未记录' : '🟠 待拆票')

    if (!c.archRef || (stage !== 'Governance' && !stageInfo)) {
      warn('high', 'docs/roadmap.json', c.id + ' 缺阶段或架构引用', '补全分类与架构依据')
    }
    if (!c.issues?.length && stage !== 'Governance') {
      if (horizonMode === 'release') {
        warn(
          activeReleaseCodes.has(stage) ? 'high' : 'medium',
          'docs/roadmap.json',
          stage + ' · ' + (c.title ?? c.id) + '（' + c.id + '）待拆票',
          activeReleaseCodes.has(stage)
            ? '当前/已封账波次存在未拆票项，需立即对齐范围'
            : '进入 ' + stage + ' 前按垂直切片拆票',
        )
      }
    }

    return {
      ...c,
      stage,
      horizonMode,
      laneId: groupId,
      group:
        stage === 'Governance'
          ? '工程健康与治理'
          : (groups.find(g => g.id === groupId)?.name ?? '未归类'),
      summary: c.summary ?? '',
      maturity: c.maturity ?? (horizonMode === 'forward-looking' ? 'forward-looking' : ''),
      deliveryStatus,
      stories: stories.filter(s => s.capabilityIds.includes(c.id)).map(s => s.id),
    }
  })

  const productCaps = caps.filter(c => c.stage !== 'Governance')
  const engineeringHealth = caps.filter(c => c.stage === 'Governance')
  const stats = {
    releaseStages: stages.filter(s => s.horizonMode === 'release').length,
    forwardLookingStages: stages.filter(s => s.horizonMode === 'forward-looking').length,
    productCaps: productCaps.length,
    storyCoveredCaps: productCaps.filter(c => c.stories.length > 0).length,
    forwardLookingUnsplit: productCaps.filter(
      c => c.horizonMode === 'forward-looking' && !c.issues?.length,
    ).length,
    highDrift: drift.filter(d => d.severity === 'high').length,
    mediumDrift: drift.filter(d => d.severity === 'medium').length,
  }

  return {
    schemaVersion,
    updatedAt,
    stages,
    lanes,
    caps,
    engineeringHealth,
    drift,
    stats,
    current,
    done,
    ...scan(),
  }
}
