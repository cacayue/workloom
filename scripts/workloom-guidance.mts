import { pnpmCommand } from './pnpm-command.mts'
import { globSync, readFileSync, existsSync, lstatSync } from 'node:fs'
import { dirname, resolve, basename, join, sep } from 'node:path'
import { spawnSync } from 'node:child_process'

import { parseArgs } from 'node:util'
import { collectFlowContext } from './flow-context.mts'
import { createAnchorChecker, relativeMarkdownLinks, sameFileMarkdownAnchors } from './markdown-links.mts'

const hasAnchor = createAnchorChecker(path => readFileSync(path, 'utf8'))
const cards = new Map<string, {id:string; domain:string; title:string; triggers:string; body:string}>()
for (const file of globSync('.agents/skills/workloom/guidance/*/*.md')) {
  const body = readFileSync(file,'utf8')
  const header = body.match(/^---\n([\s\S]+?)\n---\n/)
  if (!header) throw Error(file + ': missing frontmatter')
  const meta = Object.fromEntries([...header[1]!.matchAll(/^([a-z_]+): (.+)$/gm)].map(m=>m.slice(1)))
  const {id,domain,baseline,triggers,enforced_by} = meta
  if (!id || !domain || !baseline || !triggers || !enforced_by || cards.has(id) || basename(file,'.md') !== id || basename(dirname(file)) !== domain) throw Error(file + ': invalid metadata')
  for (const link of relativeMarkdownLinks(body)) {
    const hashIndex = link.indexOf('#')
    const rawPath = hashIndex === -1 ? link : link.slice(0, hashIndex)
    const fragment = hashIndex === -1 ? '' : link.slice(hashIndex + 1)
    const target = resolve(dirname(file), decodeURIComponent(rawPath.split('?')[0]!))
    if (!existsSync(target)) throw Error(file + ': missing ' + link)
    if (fragment && target.endsWith('.md') && !hasAnchor(target, fragment)) throw Error(file + ': missing anchor ' + link)
  }
  for (const fragment of sameFileMarkdownAnchors(body)) {
    if (!hasAnchor(resolve(file), fragment)) throw Error(file + ': missing anchor #' + fragment)
  }
  cards.set(id,{...meta,id,domain,triggers,title:body.match(/^# (.+)$/m)![1]!,body})
}
const [cmd,...args] = process.argv.slice(2)
if (cmd === 'validate') console.log(cards.size,'cards validated')
else if (cmd === 'search' && args.length) {
  const {positionals, values} = parseArgs({args, allowPositionals:true, options:{
    offline:{type:'boolean'}, scope:{type:'string'}, model:{type:'string'},
  }})
  const query = positionals.join(' ').trim()
  if (!query || (values.scope && !['desktop','server','packages'].includes(values.scope))) throw Error('Expected a query and optional --scope desktop|server|packages')
  const scopes = values.scope ? [values.scope] : collectFlowContext().directPackages.map(p=>p.dir.startsWith('packages/')?'packages':basename(p.dir))
  const terms = new Set(query.toLowerCase().match(/[a-z0-9_]+/g))
  for (const run of query.match(/\p{Script=Han}+/gu) ?? []) {
    terms.add(run)
    for (let i=1;i<run.length;i++) terms.add(run.slice(i-1,i+1))
  }
  const candidates = [...cards.values()].map(({id,domain,title,triggers,body})=>{
    const rules = body.split(/^# .+$/m)[1]!.split('\n').filter((line)=>line.trim() && !line.startsWith('#'))
    const metadata = [id,title,triggers].join(' ').toLowerCase()
    const hits = (line: string) => [...terms].reduce((n,t)=>n+(line.toLowerCase().includes(t)?(/^[a-z0-9_]+$/.test(t)?3:1):0),0)
    const relevant = rules.toSorted((a,b)=>hits(b)-hits(a))[0]
    const metaHits = hits(metadata)
    const scope = id.startsWith('desktop-') || id.startsWith('react-') ? 'desktop' : /^(effect-|node-)/.test(id) ? 'server' : domain==='engineering' ? 'packages' : ''
    const score = 3*metaHits+hits(relevant!)+Number(scopes.includes(scope))*.5
    return {id,domain,title,score,metaHits,confidence:undefined as number | undefined,summary:[title,triggers,...new Set([rules[0],relevant])].join('。')}
  }).sort((a,b)=>b.score-a.score || a.id.localeCompare(b.id)).slice(0,8)
  let rerank = 'lexical'
  if (!values.offline && process.env.WORKLOOM_ROUTER !== 'off') {
    const {evaluateGroups} = await import('./workloom-router.mts')
    const result = await evaluateGroups([{premise:query,hypotheses:candidates.map(c=>'这个问题涉及'+c.title+'。参考规则：'+c.summary)}],{slot:'rerank',model:values.model})
    if (result.ok) {
      rerank = 'model'
      const maxMeta = Math.max(...candidates.map(c=>c.metaHits), 2)
      candidates.forEach((c,i)=>{
        c.confidence = result.groups[0]![i]!
        c.score = Number((0.65 * c.confidence + 0.35 * (c.metaHits / maxMeta)).toFixed(4))
      })
      candidates.sort((a,b)=>b.score-a.score)
    }
  }
  console.log(JSON.stringify(candidates.slice(0,3).map(({id,domain,title,score,confidence=null})=>({
    id,domain,title,score,confidence,rerank,retrieve_cmd:'pnpm guidance retrieve '+id,
  })),null,2))
} else if (cmd === 'retrieve' && args.length) {
  for (const id of args.join(',').split(',')) {
    if (!cards.has(id)) throw Error('Unknown guidance id: '+id)
    console.log(cards.get(id)!.body)
  }
} else if (cmd === 'scan') {
  const printed = new Set()
  for (const argv of [['run','check:conventions'],['exec','oxlint',...(args.length?args:['apps','packages','scripts'])],['run','check:knip']]) {
    const r=spawnSync(...pnpmCommand(argv),{encoding:'utf8'})
    if (r.error) throw r.error
    const output=r.stdout+r.stderr
    process.stdout.write(output)
    if (r.status) process.exitCode=1
    for (const [pattern,id] of [[/jsx-a11y\(|C14/,'desktop-accessibility'],[/staged-slice-and-knip|\b(files|exports|types)\b.*knip/i,'staged-slice-and-knip'],[/flow-context\.mts|\.githooks|PR_REQUIRED|BLOCKED_PROTECTED|branch-and-fast-verify/,'branch-and-fast-verify'],[/prefer-node-protocol|prefer-at|prefer-import-meta|prefer-object/,'node-24-modern-apis'],[/typescript\(/,'typescript-erasable-esm'],[/react\(/,'react-19-state-ownership']] as const)
      if(pattern.test(output) && !printed.has(id)) {
        printed.add(id)
        if (!output.includes('pnpm guidance retrieve '+id)) console.log('pnpm guidance retrieve '+id)
      }
  }
  const flow = collectFlowContext()
  const scopes = args.map(path => resolve(path))
  const inScope = (file: string) => {
    if (!scopes.length) return true
    const path = resolve(file)
    return scopes.some(scope => path === scope || path.startsWith(join(scope, sep)))
  }
  const id = 'refactor-quality-metrics'
  for (const file of flow.lintFiles) {
    if (!file.startsWith('apps/server/') && !file.startsWith('packages/')) continue
    if (file.includes('/__tests__/') || /\.(?:test|testkit|spec)\./.test(basename(file))) continue
    if (!inScope(file)) continue
    const path = resolve(file)
    if (!lstatSync(path).isFile()) continue
    const source = readFileSync(path, 'utf8')
    const lines = source.split('\n').length - Number(source.endsWith('\n'))
    if (lines <= 400) continue
    console.log(`advisory: ${file}（${lines} 行）超过 400 行，修改前先核对职责。`)
    if (!printed.has(id)) {
      printed.add(id)
      console.log('pnpm guidance retrieve ' + id)
    }
  }
  const truthFiles = flow.files.filter(file =>
    (file.startsWith('packages/contracts/src/') ||
      /^apps\/server\/src\/persistence\/[^/]+\/schema\.ts$/.test(file) ||
      file.startsWith('apps/desktop/src/i18n/') ||
      file.startsWith('docs/decisions/')) &&
    inScope(file),
  )
  if (truthFiles.length) {
    console.log(`advisory: 本次改动触及真值边界（${truthFiles.slice(0, 5).join(', ')}），请核对术语表、ADR 双向反链与受影响文档。`)
    const truthId = 'truth-sync-and-adr-hygiene'
    if (!printed.has(truthId)) {
      printed.add(truthId)
      console.log('pnpm guidance retrieve ' + truthId)
    }
  }
} else { console.error('guidance search <query> | retrieve <id[,id]> | scan [path] | validate');process.exitCode=2 }
