import { ts, sourceFile, syntax, forbiddenServerEdge } from './lib/ast.mts'
import { read, glob } from './lib/inputs.mts'
import { posix, sep } from 'node:path'

import { indexProject, featureProgress } from './pm/project.mts'
import type { PmRecord, PmCheckIssue, WorkItemRecord } from './pm/types.mts'
const roots = {
  desktop: 'apps/desktop/src',
  server: 'apps/server/src',
  contracts: 'packages/contracts/src',
  'provider-core': 'packages/provider-core/src',
}
const packageEdges: Record<string, string[]> = {
  desktop: ['contracts'], server: ['contracts','provider-core'], contracts: [], 'provider-core': ['contracts'],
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
    for (const name of glob(root+'/**/*.ts{,x}').map(p => p.split(sep).join('/').slice(root.length+1)).sort()) {
      if (!/\.tsx?$/.test(name) || /(^|\/)__tests__\/|\.(test|spec)\./.test(name)) continue
      const file = root + '/' + name
      const src = sourceFile(file, read(file))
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
      for (const {node:st,spec:ref} of syntax(src).references) {
        const spec = ref.text
        const p = posix.join(posix.dirname(file), spec)
        const dest = spec.startsWith('.')
          ? Object.keys(roots).find(
              k => p.startsWith(roots[k as keyof typeof roots] + '/') || p === roots[k as keyof typeof roots] || p === posix.dirname(roots[k as keyof typeof roots]),
            )
          : spec.match(/^@workloom\/(contracts|provider-core|server|desktop)(?:\/|$)/)?.[1]
        const sample = st.getText(src).replace(/\s+/g, ' ')
        edge(pkg,dest,file,sample,!packageEdges[pkg]!.includes(dest!))
        if (pkg === 'server' && dest === 'server') {
          const target = layer(p)
          edge(sub,target,file,sample,forbiddenServerEdge(sub?.split('/')[0],target?.split('/')[0]))
        }
      }
    }
  }
  return { nodes, edges, rule }
}

export function governance(records: PmRecord[], stories: {id:string; capabilityIds:string[]}[], drift: PmCheckIssue[]) {
  const { milestones, features, items, children } = indexProject(records)
  const storyIds = (key: string) => stories.filter(s => s.capabilityIds.includes(key)).map(s => s.id)
  const workLink = ({ title, file, feature, status }: WorkItemRecord) => ({ title, file, feature, status })
  const stages = milestones.filter(m => m.code !== 'Governance').map(m => ({
    ...m, stories: storyIds(m.code),
    features: features.filter(f => f.milestone === m.code).map(f => {
      const work = children(m.code, f.slug)
      return { title: f.title, accept: f.accept, slug: f.slug, arch: f.arch, work: work.map(workLink), state: featureProgress(work).state, stories: storyIds(f.id) }
    }),
    work: items.filter(i => i.milestone === m.code).map(workLink),
  }))
  const archive = milestones.find(m => m.code === 'Governance')
  return { stages, drift, archive: archive && { file: archive.file, stories: storyIds(archive.code) }, ...scan() }
}
