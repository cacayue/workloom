import { publishPlanOutputs } from './lib/plan-outputs.mts'
import { parsePlan } from './lib/plan-frontmatter.mts'
import { prepareProgress } from './sync-progress.mts'
import { execFileSync } from 'node:child_process'
import { existsSync, globSync, mkdirSync, readFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const usage = '用法：pnpm run plan:archive <issue> [pr...] [--no-sync] [--allow-any-branch]'
const positive = (n: string) => /^[1-9]\d*$/.test(n) && Number.isSafeInteger(Number(n))

function archivedPlan(text: string, path: string, prs: string[]) {
  const meta = parsePlan(text, path)
  if (meta.status !== 'active' || meta.code_status !== 'merged') throw Error('仅可归档 active + merged 计划')
  if (meta.verify_status === 'pending') throw Error('归档需要 pending-e2e 或 verified 验收状态')
  const eol = text.startsWith('---\r\n') ? '\r\n' : '\n'
  const fields = meta.header.split(eol).slice(1, -1)
  const updates: Record<string, string> = {status:'archived', updated_at:new Date().toISOString().slice(0,10)}
  if (prs.length) updates.prs = '['+[...new Set([...meta.prs,...prs.map(Number)])].sort((a,b) => a-b).join(', ')+']'
  for (const [key,value] of Object.entries(updates)) {
    const i = fields.findIndex(line => line.startsWith(key+':'))
    fields[i < 0 ? fields.length : i] = key+': '+value
  }
  return ['---',...fields,'---'].join(eol)+text.slice(meta.header.length)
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
  const paths = globSync('{active,archive}/*/PLAN.md', {cwd:base}).map(path => path.replaceAll('\\','/'))
  for (const [area,title] of [['active','当前计划'],['archive','已归档计划']] as const) {
    const entries = paths.sort().map(path => {
      const dest = path === 'active/'+folder+'/PLAN.md' ? 'archive/'+folder+'/PLAN.md' : path
      if (!dest.startsWith(area+'/')) return ''
      const body = readFileSync(resolve(base,path),'utf8')
      const issue = parsePlan(body, 'docs/plans/'+path).issue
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
  const [gitDir, common] = execFileSync('git',['rev-parse','--path-format=absolute','--git-dir','--git-common-dir'],{cwd:root,encoding:'utf8'}).trimEnd().split('\n')
  if (gitDir !== common) throw Error('只能在主工作树归档计划')
  const branch = execFileSync('git',['branch','--show-current'],{cwd:root,encoding:'utf8'}).trim()
  if (!/^milestone\/[^/\s]+$/.test(branch) && !args.includes('--allow-any-branch')) throw Error('请切到当前 milestone/* 主仓执行归档')

  const base = resolve(root,'docs/plans')
  const hits = globSync('active/*-issue-'+issue+'-*/PLAN.md',{cwd:base})
  if (hits.length !== 1) throw Error('Issue #'+issue+' 匹配到 '+hits.length+' 个活动计划，需要恰好一个')
  const source = dirname(resolve(base,hits[0]!)), folder = basename(source)
  const target = resolve(base,'archive',folder), index = resolve(base,'README.md')
  if (existsSync(target)) throw Error('归档目录已存在：'+target)
  const sourcePath = 'docs/plans/active/'+folder+'/PLAN.md'
  const plan = archivedPlan(readFileSync(resolve(source,'PLAN.md'),'utf8'),sourcePath,prs)
  const nextIndex = archivedIndex(readFileSync(index,'utf8'),folder)
  const progress = args.includes('--no-sync') ? [] : prepareProgress(false, {
    source:sourcePath, target:'docs/plans/archive/'+folder+'/PLAN.md', text:plan,
  })
  mkdirSync(dirname(target),{recursive:true})
  publishPlanOutputs([{file:resolve(source,'PLAN.md'),text:plan}, {file:index,text:nextIndex}, ...progress], {source,target})
  console.log('已归档 #'+issue+' → docs/plans/archive/'+folder+'；计划索引已更新')
}

try { archivePlan(process.argv.slice(2)) }
catch (error) { console.error(error instanceof Error ? error.message : error); process.exitCode = 1 }
