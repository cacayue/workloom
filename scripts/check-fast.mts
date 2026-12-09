import { pnpmCommand } from './pnpm-command.mts'
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { existsSync } from 'node:fs'
import { collectFlowContext } from './flow-context.mts'

const start=performance.now(), steps=new Set()
const elapsed=()=>((performance.now()-start)/1000).toFixed(1)+'s'
function envFailure(){console.error('FAIL check:fast [env] 当前工作树未安装依赖，请先执行 pnpm install');process.exit(1)}
if(!existsSync('node_modules')) envFailure()
function run(step: string,args: string[],card?: string) {
  const r=spawnSync(...pnpmCommand(args),{encoding:'utf8',maxBuffer:32*1024*1024})
  if((r.error as NodeJS.ErrnoException | undefined)?.code==='ENOENT') envFailure()
  if(r.status!==0){
    console.error('FAIL check:fast ['+step+'] '+elapsed())
    process.stderr.write((r.stdout??'')+(r.stderr??''))
    if(r.error) console.error(r.error.message)
    if(!(r.stdout+r.stderr).includes('pnpm guidance retrieve')){
      const output=r.stdout+r.stderr
      if(step==='lint') card=/react\(/.test(output)?'react-19-state-ownership':/typescript\(/.test(output)?'typescript-erasable-esm':'node-24-modern-apis'
      console.error('pnpm guidance retrieve '+card)
    }
    process.exit(1)
  }
  steps.add(step)
}
const { values: { base } } = parseArgs({ options: { base: { type: 'string' } } })
if (base === '') throw new Error('--base 需要 Git 基线')
const c=collectFlowContext({ base })
console.log('比较基线:', c.target ?? 'HEAD', c.baseline ?? '', '命中:', c.files.join(', ') || '无差量')
run('conventions',['run','check:conventions'],'workspace-catalog-deps')
if(c.closeoutOnly) {
  console.log('OK check:fast [closeout: 仅计划或进度变更，跳过源码检查] '+elapsed())
  process.exit(0)
}
if(c.files.includes('.oxlintrc.json')) run('lint',['run','lint'])
else if(c.lintFiles.length) run('lint',['exec','oxlint',...c.lintFiles])
if(c.fullTypecheck) run('typecheck',['run','typecheck'],'typescript-erasable-esm')
else for(const p of c.cascadePackages) run('typecheck',['--filter',p.name,'run','typecheck'],'typescript-erasable-esm')
if(c.topologyChanged) run('knip',['run','check:knip'],'staged-slice-and-knip')
if(c.files.some(f=>f.startsWith('.agents/skills/workloom/guidance/')||f==='scripts/workloom-guidance.mts')) run('guidance',['guidance','validate'],'branch-and-fast-verify')
const scriptsChanged = c.files.some(f => f === 'tsconfig.scripts.json' || (f.startsWith('scripts/') && f.endsWith('.mts')))
const vitestConfigs = c.files.filter(f => /(?:^|\/)vitest\.config\.[cm]?ts$/.test(f))
const toolingChanged = scriptsChanged || vitestConfigs.length > 0 || c.files.includes('apps/server/drizzle.config.ts')
if (toolingChanged && !c.fullTypecheck) run('typecheck:scripts', ['run', 'typecheck:scripts'], 'typescript-erasable-esm')
if (vitestConfigs.some(f => !f.includes('/'))) {
  run('test', ['test'], 'deterministic-tests')
} else {
  if (scriptsChanged) run('scripts', ['exec', 'vitest', 'run', '--project', 'scripts'], 'deterministic-tests')
  for (const p of c.directPackages) {
    if (vitestConfigs.some(f => f.startsWith(p.dir + '/'))) {
      run('test', ['--filter', p.name, 'run', 'test'], 'deterministic-tests')
    } else {
      const target = c.testTargets.find(t => t.dir === p.dir)
      if (target) run('test', ['--filter', p.name, 'exec', 'vitest', 'related', ...target.files, '--run', '--passWithNoTests'], 'deterministic-tests')
    }
  }
}
const note=c.directPackages.some(p=>p.dir.startsWith('packages/'))?'；共享包变更提 PR 前须补跑 pnpm test':''
console.log('OK check:fast ['+(c.directPackages.map(p=>p.name).join(',')||'none')+': '+[...steps].join(',')+'] '+elapsed()+note)
