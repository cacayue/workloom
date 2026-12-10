import { govern } from './gov.mts'
import { pnpmCommand } from './lib/repo.mts'
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { existsSync } from 'node:fs'
import { collectFlowContext } from './flow-context.mts'

const start=performance.now(), steps=new Set<string>()
const elapsed=()=>((performance.now()-start)/1000).toFixed(1)+'s'
function envFailure(){console.error('FAIL check:fast [env] 当前工作树未安装依赖，请先执行 pnpm install');process.exit(1)}
if(!existsSync('node_modules')) envFailure()
function run(step: string,args: string[],card?: string) {
  console.log('运行:', 'pnpm', ...args)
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
  if (['test', 'scripts'].includes(step)) process.stdout.write(r.stdout)
  steps.add(step)
}
async function governance(step: 'conventions'|'skills'|'guidance', card:string) {
  const label = step === 'skills' ? 'skills:check' : step
  console.log('运行: gov', step)
  const messages = await govern([step])
  if (messages.some(m => m.level === 'error')) {
    console.error('FAIL check:fast ['+label+'] '+elapsed())
    for (const {level,text} of messages) console[level](text)
    if (!messages.some(m => m.text.includes('pnpm guidance retrieve'))) console.error('pnpm guidance retrieve '+card)
    process.exit(1)
  }
  steps.add(label)
}
const { values: { base } } = parseArgs({ options: { base: { type: 'string' } } })
if (base === '') throw new Error('--base 需要 Git 基线')
const c=collectFlowContext({ base })
console.log('比较基线:', c.target ?? 'HEAD', c.baseline ?? '', '命中:', c.files.join(', ') || '无差量')
await governance('conventions','workspace-catalog-deps')
if(c.closeoutOnly) {
  console.log('OK check:fast · 实际运行: conventions；未选中: lint, typecheck, knip, guidance, typecheck:scripts, scripts, test（仅计划或进度） '+elapsed())
  process.exit(0)
}
if(c.files.some(f=>f.startsWith('.agents/skills/')||f==='.agents/servers/decision-router/bench-cases.json'||f==='scripts/sync-skills.mts'||f==='scripts/skill-invocation.mts')) await governance('skills','branch-and-fast-verify')
if(c.files.includes('.oxlintrc.json')) run('lint',['run','lint'])
else if(c.lintFiles.length) run('lint',['exec','oxlint',...c.lintFiles])
if(c.fullTypecheck) run('typecheck',['run','typecheck'],'typescript-erasable-esm')
else for(const p of c.cascadePackages) run('typecheck',['--filter',p.name,'run','typecheck'],'typescript-erasable-esm')
if(c.topologyChanged) run('knip',['run','check:knip'],'staged-slice-and-knip')
if(c.files.some(f=>f.startsWith('.agents/skills/workloom/guidance/')||f==='scripts/workloom-guidance.mts')) await governance('guidance','branch-and-fast-verify')
const scriptsChanged = c.files.some(f => f === 'tsconfig.scripts.json' || (f.startsWith('scripts/') && f.endsWith('.mts')))
const vitestConfigs = c.files.filter(f => /(?:^|\/)vitest\.config\.[cm]?ts$/.test(f))
const toolingChanged = c.files.some(f => f.startsWith('apps/server/scripts/')) || scriptsChanged || vitestConfigs.length > 0 || c.files.includes('apps/server/drizzle.config.ts')
if (toolingChanged && !c.fullTypecheck) run('typecheck:scripts', ['run', 'typecheck:scripts'], 'typescript-erasable-esm')
if (vitestConfigs.some(f => !f.includes('/'))) {
  run('test', ['test'], 'deterministic-tests')
} else {
  if (scriptsChanged) run('scripts', ['exec', 'vitest', 'run', '--project', 'scripts'], 'deterministic-tests')
  for (const p of c.testTargets) {
    const args = p.whole ? ['run', 'test'] : ['exec', 'vitest', 'related', ...p.files, '--run', '--passWithNoTests']
    run('test', ['--filter', p.name, ...args], 'deterministic-tests')
  }
}
const skipped = ['conventions', 'lint', 'typecheck', 'knip', 'guidance', 'typecheck:scripts', 'scripts', 'test'].filter(s => !steps.has(s) && !(c.fullTypecheck && s === 'typecheck:scripts'))
console.log('OK check:fast · 实际运行:', [...steps].join(', '), '；未选中:', skipped.join(', ') || '无', elapsed())
