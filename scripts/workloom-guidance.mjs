import { globSync, readFileSync, existsSync } from 'node:fs'
import { dirname, resolve, basename } from 'node:path'
import { spawnSync } from 'node:child_process'

const cards = new Map()
for (const file of globSync('.agents/skills/workloom/guidance/*/*.md')) {
  const body = readFileSync(file,'utf8')
  const header = body.match(/^---\n([\s\S]+?)\n---\n/)
  if (!header) throw Error(file + ': missing frontmatter')
  const meta = Object.fromEntries([...header[1].matchAll(/^([a-z_]+): (.+)$/gm)].map(m=>m.slice(1)))
  const {id,domain,baseline,triggers,enforced_by} = meta
  if (!id || !domain || !baseline || !triggers || !enforced_by || cards.has(id) || basename(file,'.md') !== id || basename(dirname(file)) !== domain) throw Error(file + ': invalid metadata')
  for (const [,link] of body.matchAll(/\]\(([^)]+)\)/g))
    if (!existsSync(resolve(dirname(file),link))) throw Error(file + ': missing ' + link)
  cards.set(id,{...meta,title:body.match(/^# (.+)$/m)[1],body})
}
const [cmd,...args] = process.argv.slice(2)
if (cmd === 'validate') console.log(cards.size,'cards validated')
else if (cmd === 'search' && args.length) {
  const words = args.join(' ').toLowerCase().split(/\s+/)
  const results = [...cards.values()].map(({body: _body,...m})=>({...m,score:words.filter(w=>[m.id,m.domain,m.title,m.triggers].join(' ').toLowerCase().includes(w)).length})).filter(m=>m.score).sort((a,b)=>b.score-a.score)
  console.log(JSON.stringify(results,null,2))
} else if (cmd === 'retrieve' && args.length) {
  for (const id of args.join(',').split(',')) {
    if (!cards.has(id)) throw Error('Unknown guidance id: '+id)
    console.log(cards.get(id).body)
  }
} else if (cmd === 'scan') {
  const printed = new Set()
  for (const argv of [['run','check:conventions'],['exec','oxlint',...(args.length?args:['apps','packages','scripts'])],['run','check:knip']]) {
    const r=spawnSync('pnpm',argv,{encoding:'utf8'})
    if (r.error) throw r.error
    const output=r.stdout+r.stderr
    process.stdout.write(output)
    if (r.status) process.exitCode=1
    for (const [pattern,id] of [[/jsx-a11y\(|C14/,'desktop-accessibility'],[/staged-slice-and-knip|\b(files|exports|types)\b.*knip/i,'staged-slice-and-knip'],[/flow-context\.mjs|\.githooks|PR_REQUIRED|BLOCKED_PROTECTED|branch-and-fast-verify/,'branch-and-fast-verify'],[/prefer-node-protocol|prefer-at|prefer-import-meta|prefer-object/,'node-24-modern-apis'],[/typescript\(/,'typescript-erasable-esm'],[/react\(/,'react-19-state-ownership']])
      if(pattern.test(output) && !printed.has(id)) {
        printed.add(id)
        if (!output.includes('pnpm guidance retrieve '+id)) console.log('pnpm guidance retrieve '+id)
      }
  }
} else { console.error('guidance search <query> | retrieve <id[,id]> | scan [path] | validate');process.exitCode=2 }
