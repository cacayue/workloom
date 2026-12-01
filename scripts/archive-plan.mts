import { execFileSync } from 'node:child_process'
import { existsSync, globSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const usage = '用法：pnpm run plan:archive <issue> [pr...] [--no-sync] [--allow-any-branch]'
const positive = (n: string) => /^[1-9]\d*$/.test(n) && Number.isSafeInteger(Number(n))

function archivedPlan(text: string, issue: string, prs: string[]) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?=\r?$)/m.exec(text)
  if (match?.index !== 0) throw Error('PLAN.md 缺少 YAML frontmatter')
  const eol = text.startsWith('---\r\n') ? '\r\n' : '\n'
  const fields = match[1]!.split(eol)
  if (!fields.some(line => line.trimEnd() === 'issue: '+issue)) throw Error('计划 frontmatter 的 issue 与目录不符')
  const updates: Record<string, string> = {code_status:'merged', status:'archived', updated_at:new Date().toISOString().slice(0,10)}
  if (prs.length) {
    const old = fields.find(line => line.startsWith('prs:'))
    const list = old?.match(/^prs:\s*\[([^\]]*)\]\s*$/)?.[1]
    const nums = list?.trim() ? list.split(',').map(n => n.trim()) : []
    if ((old && list === undefined) || !nums.every(positive)) throw Error('计划 prs 不是 PR 编号列表')
    updates.prs = '['+[...new Set([...nums,...prs].map(Number))].sort((a,b) => a-b).join(', ')+']'
  }
  for (const [key,value] of Object.entries(updates)) {
    const i = fields.findIndex(line => line.startsWith(key+':'))
    fields[i < 0 ? fields.length : i] = key+': '+value
  }
  return ['---',...fields,'---'].join(eol)+text.slice(match[0].length)
}

function archivedIndex(text: string, folder: string) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const lines = text.split(eol)
  function section(title: string): [number, number] {
    const at = lines.indexOf('## '+title)
    if (at < 0) throw Error('计划索引缺少章节：'+title)
    const end = lines.findIndex((line: string,i: number) => i > at && line.startsWith('## '))
    return [at+1, end < 0 ? lines.length : end]
  }
  const active = '(active/'+folder+'/PLAN.md)'
  const archive = '(archive/'+folder+'/PLAN.md)'
  const [start,end] = section('当前计划')
  const i = lines.findIndex((line: string,j: number) => j >= start && j < end && line.startsWith('- [') && line.endsWith(']'+active))
  if (i < 0) throw Error('当前计划索引缺少 '+active)
  const [entry] = lines.splice(i,1)
  if (lines[i-1] === '' && lines[i] === '') lines.splice(i,1)
  const [from,to] = section('已归档计划')
  const entries = lines.slice(from,to)
  if (!entries.some((line) => line.startsWith('- [') && line.endsWith(']'+archive))) {
    const first = entries.findIndex((line) => line.startsWith('- '))
    const insert = first < 0 ? to - Number(lines[to-1] === '') : from+first
    lines.splice(insert,0,entry!.slice(0,-active.length)+archive)
  }
  return lines.join(eol)
}

function archivePlan(args: string[]) {
  const [issue,...prs] = args.filter((a) => a !== '--no-sync' && a !== '--allow-any-branch')
  if (!issue || !positive(issue) || !prs.every(positive)) throw Error(usage)
  const branch = execFileSync('git',['branch','--show-current'],{cwd:root,encoding:'utf8'}).trim()
  if (!/^milestone\/[^/\s]+$/.test(branch) && !args.includes('--allow-any-branch')) throw Error('请切到当前 milestone/* 主仓执行归档')

  const base = resolve(root,'docs/plans')
  const hits = globSync('active/*-issue-'+issue+'-*/PLAN.md',{cwd:base})
  if (hits.length !== 1) throw Error('Issue #'+issue+' 匹配到 '+hits.length+' 个活动计划，需要恰好一个')
  const source = dirname(resolve(base,hits[0]!)), folder = basename(source)
  const target = resolve(base,'archive',folder), index = resolve(base,'README.md')
  if (existsSync(target)) throw Error('归档目录已存在：'+target)
  const plan = archivedPlan(readFileSync(resolve(source,'PLAN.md'),'utf8'),issue,prs)
  const nextIndex = archivedIndex(readFileSync(index,'utf8'),folder)
  mkdirSync(dirname(target),{recursive:true})
  renameSync(source,target)
  writeFileSync(resolve(target,'PLAN.md'),plan)
  writeFileSync(index,nextIndex)
  console.log('已归档 #'+issue+' → docs/plans/archive/'+folder+'；计划索引已更新')
  if (!args.includes('--no-sync')) execFileSync(process.execPath,['scripts/sync-progress.mts'],{cwd:root,stdio:'inherit'})
}

try { archivePlan(process.argv.slice(2)) }
catch (error) { console.error(error instanceof Error ? error.message : error); process.exitCode = 1 }
