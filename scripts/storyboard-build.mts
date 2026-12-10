import { report } from './lib/report.mts'
import { writeFileSync } from 'node:fs'
import { resolve, relative, isAbsolute } from 'node:path'

import { governance } from './storyboard-governance.mts'

type Schema = {enum?:unknown[];type:string;required?:string[];properties?:Record<string,Schema>;additionalProperties?:Schema; minItems?:number;items?:Schema}
type Story = {id:string; lanes:string[];status:string;entities:{id:string}[];capabilityIds:string[];branches:{id:string;steps:{id:string;fromLane:string;toLane:string;stateChanges:object;docRefs:string[];codeRefs:{path:string;symbol?:string;status?:string}[]}[]}[]}
const dir = 'ui-design/storyboards'
import { read, readJson as json, entries, isFile } from './lib/inputs.mts'

export function buildStoryboards(checkOnly:boolean) {
  const schema = json(dir + '/schema.json')
  const capabilities = new Set()

  function collectCapabilities(value:unknown) {
    if (!value || typeof value !== 'object') return
    for (const [k, v] of Object.entries(value)) {
      if ((k === 'capabilities' || k === 'engineeringHealth') && v && typeof v === 'object') {
        for (const [key, item] of Object.entries(v)) {
          capabilities.add((item as {id?:unknown} | null)?.id ?? (typeof item === 'string' ? item : key))
        }
      }
      collectCapabilities(v)
    }
  }

  const roadmap = json('docs/roadmap.json')
  collectCapabilities(roadmap)

  function validate(v:unknown, s:Schema, path:string) {
    function fail(): never {
      throw Error(path + ' 格式错误')
    }
    if (s.enum && !s.enum.includes(v)) fail()
    if (s.type === 'string' && (typeof v !== 'string' || !v.trim())) fail()
    if (s.type === 'array') {
      if (!Array.isArray(v) || v.length < s.minItems!) fail()
      v.forEach((item, i) => validate(item, s.items!, path + '/' + ((item as {id?:unknown} | null)?.id ?? i)))
    }
    if (s.type === 'object') {
      if (!v || typeof v !== 'object' || Array.isArray(v)) fail()
      for (const k of s.required ?? []) {
        if (!(k in v)) throw Error(path + ' 缺少 ' + k)
      }
      for (const [k, item] of Object.entries(v)) {
        const child = s.properties?.[k] ?? s.additionalProperties
        if (!child) fail()
        validate(item, child, path + '/' + k)
      }
    }
  }

  function file(p:string) {
    if (!/^[\w./-]+$/.test(p) || isAbsolute(p) || relative('.', resolve(p)).startsWith('..')) {
      throw Error('非法路径 ' + p)
    }
    return isFile(p)
  }

  const stories: Story[] = []
  const errors = []
  const ids = new Set()

  function unique(keys:string[]) {
    if (new Set(keys).size !== keys.length) throw Error('重复标识 ' + keys.join(', '))
  }

  for (const name of entries(dir + '/stories').map(e=>e.name).filter(n => n.endsWith('.story.json'))) {
    try {
      const s: Story = json(dir + '/stories/' + name)
      validate(s, schema, s.id ?? name)
      if (ids.has(s.id)) throw Error('重复剧本 ' + s.id)
      ids.add(s.id)
      unique(s.lanes)
      unique(s.entities.map(e => e.id))
      unique(s.branches.map(b => b.id))
      for (const c of s.capabilityIds) {
        if (!capabilities.has(c)) throw Error('未知能力 ' + c)
      }
      for (const b of s.branches) {
        unique(b.steps.map(t => t.id))
        for (const t of b.steps) {
          const context = s.id + '/' + b.id + '/' + t.id
          if (
            ![t.fromLane, t.toLane].every(l => s.lanes.includes(l)) ||
            Object.keys(t.stateChanges).some(k => !s.entities.some(e => e.id === k))
          ) {
            throw Error(context + ' 未知泳道或实体')
          }
          for (const d of t.docRefs) {
            if (!file(d.split('#')[0]!)) errors.push(context + ' ' + d)
          }
          for (const r of t.codeRefs) {
            const found =
              file(r.path) &&
              (!r.symbol ||
                (/^[A-Za-z_$][\w$]*$/.test(r.symbol) &&
                  new RegExp('(?:^|[^\\w$])' + r.symbol.replaceAll('$', '\\$') + '(?![\\w$])').test(
                    read(r.path),
                  )))
            r.status = found ? 'located' : s.status === 'proposed' ? 'planned' : 'broken'
            if (r.status === 'broken') errors.push(context + ' ' + r.path + '#' + r.symbol)
          }
        }
      }
      stories.push(s)
    } catch (e) {
      errors.push(name + ': ' + (e as Error).message)
    }
  }

  const template = read(dir + '/player.html')
  for (const token of ['/*MODEL*/', '/*STORIES*/']) {
    if (template.split(token).length !== 2) errors.push('player.html 必须包含且仅包含一个 ' + token)
  }
  if (errors.length) {
    report('error', errors.join('\n'))
  }

  stories.sort((a, b) => a.id.localeCompare(b.id))
  const model = governance(roadmap, stories, json('docs/roadmap-state.json'))
  report('log',
    'G01:',
    'v' + model.schemaVersion,
    model.stages.length,
    '阶段；G02:',
    model.edges
      .filter(e => ['desktop', 'server', 'contracts', 'provider-core'].includes(e.from))
      .map(e => e.from + ' → ' + e.to + ': ' + e.count)
      .join('；'),
  )
  if (!errors.length && stories.length && !checkOnly) {
    const html = template.replace(/\/\*(MODEL|STORIES)\*\//g, (_, key) =>
      JSON.stringify(key === 'MODEL' ? model : stories).replaceAll('<', '\\u003c'),
    )
    writeFileSync('ui-design/logic-studio.html', html)
  }
  report('log', stories.length + ' 个剧本，' + errors.length + ' 项错误')
}
if (import.meta.main) buildStoryboards(process.argv.includes('--check'))
