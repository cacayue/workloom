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
  if (!fields.some(line => /^verify_status: (?:pending-e2e|verified(?:-[a-z0-9-]+)?)\s*$/.test(line))) throw Error('归档需要非 pending 的有效 verify_status')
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
  const base = resolve(root,'docs/plans')
  const paths = globSync('{active,archive}/*/PLAN.md', {cwd:base})
  for (const [area,title] of [['active','当前计划'],['archive','已归档计划']] as const) {
    const entries = paths.sort().map(path => {
      const dest = path === 'active/'+folder+'/PLAN.md' ? 'archive/'+folder+'/PLAN.md' : path
      if (!dest.startsWith(area+'/')) return ''
      const body = readFileSync(resolve(base,path),'utf8')
      const issue = body.match(/^issue: (\d+)\s*$/m)?.[1]
      const heading = body.match(/^# (.+)$/m)?.[1]
      if (!issue || !heading) throw Error('计划缺少 issue 或标题：'+path)
      return '- [#'+issue+' '+heading+']('+dest+')'
    }).filter(Boolean)
    const [from,to] = section(title)
    lines.splice(from,to-from,'',...entries.reverse(),...(entries.length ? [''] : []))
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
