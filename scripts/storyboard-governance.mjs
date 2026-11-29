import { readFileSync, readdirSync } from 'node:fs'
import { dirname, resolve, relative } from 'node:path'
import { createRequire } from 'node:module'

const ts = createRequire(new URL('../apps/server/package.json', import.meta.url))('typescript')
const read = p => readFileSync(p,'utf8')
const roots = {desktop:'apps/desktop/src',server:'apps/server/src',contracts:'packages/contracts/src','provider-core':'packages/provider-core/src'}
const layers = ['transport/http','runtime','providers','settings','persistence']
const layer = p => layers.find(l=>p.startsWith(roots.server+'/'+l+'/'))
const rule = 'INV-01 · 单 Host；ADR-0008 · 持久层不依赖运行与传输；ADR-0009 · contracts 仅承载跨端协议'
function scan() {
  const nodes = Object.keys(roots).concat(layers).map(id=>({id,files:[],entries:[]}))
  const edges = []
  function edge(from,to,file,sample,bad) {
    if(!from || !to || from===to)return
    let e=edges.find(v=>v.from===from&&v.to===to)
    if(!e){e={from,to,status:bad?'violation':'compliant',count:0,files:[],examples:[]};edges.push(e)}
    e.count++
    if(!e.files.includes(file))e.files.push(file)
    if(e.examples.length<3)e.examples.push(file+' · '+sample)
  }
  for(const [pkg,root] of Object.entries(roots)){
    for(const name of readdirSync(root,{recursive:true}).sort()){
      if(!/\.tsx?$/.test(name)||/(^|\/)__tests__\/|\.(test|spec)\./.test(name))continue
      const file=root+'/'+name,src=ts.createSourceFile(file,read(file),ts.ScriptTarget.Latest),sub=layer(file)
      for(const n of nodes.filter(n=>n.id===pkg||n.id===sub)){
        n.files.push(file)
        if(/^((main|index)\.tsx?)$/.test(name)||n.id===sub&&src.statements.some(st=>st.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword)))n.entries.push(file)
      }
      for(const st of src.statements){
        if(!(ts.isImportDeclaration(st)||ts.isExportDeclaration(st))||!st.moduleSpecifier)continue
        const spec=st.moduleSpecifier.text,p=relative('.',resolve(dirname(file),spec))
        const dest=spec.startsWith('.')?Object.keys(roots).find(k=>p.startsWith(roots[k]+'/')||p===roots[k]||p===dirname(roots[k])):spec.match(/^@workloom\/(contracts|provider-core|server|desktop)(?:\/|$)/)?.[1]
        const sample=st.getText(src).replace(/\s+/g,' ')
        edge(pkg,dest,file,sample,!({desktop:['contracts'],server:['contracts','provider-core'],contracts:[],'provider-core':['contracts']}[pkg].includes(dest)))
        if(pkg==='server'&&dest==='server')edge(sub,layer(p),file,sample,sub==='persistence'&&['runtime','transport/http'].includes(layer(p)))
      }
    }
  }
  return {nodes,edges,rule}
}
export function governance(r,stories,progress){
  const stages=[...(r.milestones??[]),...(r.waves??[])].map(m=>({...m,code:m.code??m.id})).filter((m,i,a)=>m.code&&m.code!=='Governance'&&a.findIndex(x=>x.code===m.code)===i)
  const groups=[...(r.domains??[]),...(r.lanes??[])]
  const drift=[]
  const warn=(source,message,action)=>drift.push({source,message,action})
  for(const m of stages)for(const k of ['goal','archRef'])if(!m[k])warn('docs/roadmap.json',m.code+' 缺 '+k,'补全里程碑定义')
  const caps=[...r.capabilities,...(r.engineeringHealth??[]).map(c=>({...c,milestone:'Governance'}))].map(c=>{
    const stage=c.milestone??c.wave,group=c.lane??c.domain
    if(!c.issues?.length)warn('docs/roadmap.json',c.id+' 未拆票','确认范围并关联 Issue')
    if(!c.archRef||stage!=='Governance'&&!stages.some(m=>m.code===stage))warn('docs/roadmap.json',c.id+' 缺阶段或架构引用','补全分类与架构依据')
    return {...c,stage,group:groups.find(g=>g.id===group)?.name??'未归类',stories:stories.filter(s=>s.capabilityIds.includes(c.id)).map(s=>s.id)}
  })
  for(const m of (progress.split(/^## 漂移检查\s*$/m)[1]??'').split(/^## /m)[0].matchAll(/^>?\s*[-*] (.+)$/gm))warn('PROGRESS.md',m[1].replace(/\[([^\]]+)\]\([^)]+\)/g,'$1'),'核对进度快照与路线图')
  return {stages,caps,drift,current:progress.match(/^milestone: (.+)$/m)?.[1],done:[...progress.matchAll(/\["(M[\d.]+) · 已达成"\]/g)].map(m=>m[1]),...scan()}
}
