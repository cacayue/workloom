import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { resolve, relative, isAbsolute } from 'node:path'

import { governance } from './storyboard-governance.mjs'

const dir = 'ui-design/storyboards'
const read = p => readFileSync(p, 'utf8')
const json = p => JSON.parse(read(p))
const schema = json(dir + '/schema.json')
const capabilities = new Set()
function collect(value) {
  if (!value || typeof value !== 'object') return
  for (const [k,v] of Object.entries(value)) {
    if (k === 'capabilities' && v) for (const [key,item] of Object.entries(v)) capabilities.add(item?.id ?? (typeof item === 'string' ? item : key))
    collect(v)
  }
}
const roadmap=json('docs/roadmap.json')
collect(roadmap)
function validate(v,s,path) {
  const fail = () => { throw Error(path + ' 格式错误') }
  if (s.enum && !s.enum.includes(v)) fail()
  if (s.type === 'string' && (typeof v !== 'string' || !v.trim())) fail()
  if (s.type === 'array') {
    if (!Array.isArray(v) || v.length < s.minItems) fail()
    v.forEach((item,i) => validate(item,s.items,path+'/'+(item?.id ?? i)))
  }
  if (s.type === 'object') {
    if (!v || typeof v !== 'object' || Array.isArray(v)) fail()
    for (const k of s.required ?? []) if (!(k in v)) throw Error(path+' 缺少 '+k)
    for (const [k,item] of Object.entries(v)) {
      const child = s.properties?.[k] ?? s.additionalProperties
      if (!child) fail()
      validate(item,child,path+'/'+k)
    }
  }
}
function file(p) {
  if (!/^[\w./-]+$/.test(p) || isAbsolute(p) || relative('.',resolve(p)).startsWith('..')) throw Error('非法路径 '+p)
  return statSync(p,{throwIfNoEntry:false})?.isFile()
}
const stories = [], errors = [], ids = new Set()
function unique(keys) { if(new Set(keys).size !== keys.length) throw Error('重复标识 '+keys.join(', ')) }
for (const name of readdirSync(dir+'/stories').filter(n=>n.endsWith('.story.json'))) {
  try {
    const s = json(dir+'/stories/'+name)
    validate(s,schema,s.id ?? name)
    if(ids.has(s.id)) throw Error('重复剧本 '+s.id)
    ids.add(s.id)
    unique(s.lanes); unique(s.entities.map(e=>e.id)); unique(s.branches.map(b=>b.id))
    for(const c of s.capabilityIds) if(!capabilities.has(c)) throw Error('未知能力 '+c)
    for(const b of s.branches) {
      unique(b.steps.map(t=>t.id))
      for(const t of b.steps) {
        const context=s.id+'/'+b.id+'/'+t.id
        if (![t.fromLane,t.toLane].every(l=>s.lanes.includes(l)) || Object.keys(t.stateChanges).some(k=>!s.entities.some(e=>e.id===k))) throw Error(context+' 未知泳道或实体')
        for(const d of t.docRefs) if(!file(d.split('#')[0])) errors.push(context+' '+d)
        for(const r of t.codeRefs) {
          const found=file(r.path) && (!r.symbol || (/^[A-Za-z_$][\w$]*$/.test(r.symbol) && new RegExp('(?:^|[^\\w$])'+r.symbol.replaceAll('$','\\$')+'(?![\\w$])').test(read(r.path))))
          r.status=found?'verified':s.status==='proposed'?'planned':'broken'
          if(r.status==='broken') errors.push(context+' '+r.path+'#'+r.symbol)
        }
      }
    }
    stories.push(s)
  } catch(e) { errors.push(name+': '+e.message) }
}
if(errors.length) { console.error(errors.join('\n')); process.exitCode=1 }
stories.sort((a,b)=>a.id.localeCompare(b.id))
const model=governance(roadmap,stories,read('PROGRESS.md'))
console.log('G01:',model.stages.length,'阶段；G02:',model.edges.filter(e=>['desktop','server','contracts','provider-core'].includes(e.from)).map(e=>e.from+' → '+e.to+': '+e.count).join('；'))
if(!errors.length && stories.length && !process.argv.includes('--check')) writeFileSync('ui-design/logic-studio.html',read(dir+'/player.html').replace('/*MODEL*/',()=>JSON.stringify(model).replaceAll('<','\\u003c')).replace('/*STORIES*/',()=>JSON.stringify(stories).replaceAll('<','\\u003c')))
console.log(stories.length+' 个剧本，'+errors.length+' 项错误')
