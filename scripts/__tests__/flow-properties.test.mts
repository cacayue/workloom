import fc from 'fast-check'
import { expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { classifyBranch, collectFlowContext, evaluateCommitGuard, evaluatePushGuard, resolveCascadePackages, validateCommitMessage } from '../flow-context.mts'
import { evaluatePrMergeReadiness, hasUnresolvedReviews, summarizeChecksStatus } from '../delivery.mts'
import { dirty } from '../lib/delivery-git.mts'

const options = {seed:27702,numRuns:48}
const branch = 'refactor/issue-277-governance'
const ready = {branch, milestone:'milestone/m1.5',base:'milestone/m1.5',headSha:'abc',expectedHeadSha:'abc',unresolved:false,mergeable:'MERGEABLE'}

it('P2: adding a failed check or unresolved thread always blocks merge', () => {
  fc.assert(fc.property(fc.array(fc.constantFrom('pass','skipped','neutral','pending','unknown')), checks => {
    const withFailure = [...checks,'fail']
    expect(summarizeChecksStatus(withFailure)).toBe('failed')
    for (const [input, reason] of [[{...ready,checks:withFailure},'CHECKS_FAILED'],[{...ready,checks,unresolved:true},'UNRESOLVED_THREADS']] as const) {
      const verdict = evaluatePrMergeReadiness(input)
      expect(verdict.ready).toBe(false)
      expect(verdict.blockers).toContain(reason)
    }
    expect(evaluatePrMergeReadiness({...ready,checks}).ready).toBe(checks.includes('pass') && checks.every(c=>['pass','skipped','neutral'].includes(c)))
  }),options)
})

it('P3: repartitioning --slurp review pages preserves the unresolved verdict', () => {
  const page = (values:boolean[]) => ({data:{node:{reviewThreads:{nodes:values.map(isResolved=>({isResolved}))}}}})
  fc.assert(fc.property(fc.array(fc.array(fc.boolean()),{minLength:1}), chunks => {
    expect(hasUnresolvedReviews(chunks.map(page))).toBe(chunks.flat().includes(false))
    expect(hasUnresolvedReviews([page(chunks.flat())])).toBe(hasUnresolvedReviews(chunks.map(page)))
  }),options)
})

it('P6: local dirt and committed changes are independent inputs to the fast gate', () => {
  // This repository contains only fixture text. No Workloom refs or checkout are used.
  const dir = mkdtempSync(join(tmpdir(),'flow-property-'))
  const git = (...args:string[]) => execFileSync('git',['-C',dir,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid',...args],{encoding:'utf8'}).trim()
  try {
    git('init','-q','-b','dev')
    for (const name of ['base','consumer','unrelated']) {
      const pkg = join(dir,'packages',name)
      mkdirSync(join(pkg,'src'),{recursive:true})
      writeFileSync(join(pkg,'package.json'),JSON.stringify({
        name, scripts:{test:'vitest run'}, dependencies:name==='consumer'?{base:'workspace:*'}:{},
      }))
    }
    const fixture = 'packages/base/src/shared.testkit.ts'
    writeFileSync(join(dir,fixture),'export const value = 1')
    git('add','.'); git('commit','-qm','base')
    const base = git('rev-parse','HEAD')
    const committed = 'packages/base/src/a.ts', local = 'packages/base/src/b.ts'
    const context = () => collectFlowContext({cwd:dir,base})
    writeFileSync(join(dir,fixture),'export const value = 2')
    expect(context().testTargets).toMatchObject([
      {name:'base',whole:false,files:['src/shared.testkit.ts']},
      {name:'consumer',whole:true,files:[]},
    ])
    rmSync(join(dir,fixture))
    expect(context()).toMatchObject({deletedFiles:[fixture],testTargets:[
      {name:'base',whole:true,files:[]},{name:'consumer',whole:true,files:[]},
    ]})
    git('restore','--',fixture)
    writeFileSync(join(dir,committed),base); git('add',committed); git('commit','-qm','history')
    expect(dirty(dir)).toBe(false)
    expect(context().files).toEqual([committed])
    writeFileSync(join(dir,local),'unstaged')
    expect(dirty(dir)).toBe(true)
    expect(context()).toMatchObject({files:[committed,local],testTargets:[
      {name:'base',whole:false,files:['src/a.ts','src/b.ts']},
      {name:'consumer',whole:true,files:[]},
    ]})
    rmSync(join(dir,local))
    expect(context().files).toEqual([committed])
    rmSync(join(dir,committed))
    expect(context()).toMatchObject({deletedFiles:[committed],testTargets:[
      {name:'base',whole:true,files:[]},{name:'consumer',whole:true,files:[]},
    ]})
  } finally { rmSync(dir,{recursive:true,force:true}) }
})

it('P8: cascade is the reverse dependency closure in dependency-first order', () => {
  fc.assert(fc.property(fc.array(fc.tuple(fc.nat(),fc.boolean()),{minLength:1,maxLength:12}), rows => {
    const packages = rows.map(([mask],i) => ({name:'p'+i,dir:'packages/p'+i,
      deps:rows.slice(0,i).flatMap((_,j) => mask & (1<<j) ? ['p'+j] : [])}))
    const direct = packages.filter((_,i)=>rows[i]![1])
    const selected = new Set(direct.map(p=>p.name))
    for (const p of packages) if (p.deps.some(name=>selected.has(name))) selected.add(p.name)
    for (const input of [packages,packages.toReversed()]) {
      const actual = resolveCascadePackages(input,direct,false).map(p=>p.name)
      expect(actual).toHaveLength(selected.size)
      expect(new Set(actual)).toEqual(selected)
      for (const p of packages.filter(p=>selected.has(p.name))) for (const dep of p.deps.filter(d=>selected.has(d))) {
        expect(actual.indexOf(dep)).toBeLessThan(actual.indexOf(p.name))
      }
    }
  }),options)
})

it.each(['fix: missing suffix', 'other: invalid type (#84)'])('P14: rejects %s', msg => {
  expect(validateCommitMessage(msg)).toBe(false)
})

it.each([[null,'detached',false],['main','protected',true],['dev','protected',true]] as const)(
  'P14: classifies %s as %s', (name,role,valid) => {
    expect(classifyBranch(name)).toMatchObject({role,valid})
  },
)

it('P14: branch roles partition names and bind guards to the one slice issue', () => {
  fc.assert(fc.property(fc.integer({min:1,max:999999}),fc.constantFrom('feat','fix','docs','refactor','chore','test'),fc.string(),(id,type,noise) => {
    const slice = type+'/issue-'+id+'-valid', milestone = 'milestone/m'+id
    for (const [name,role,valid] of [[milestone,'milestone',true],[slice,'slice',true],['?'+noise,'slice',false]] as const) {
      expect(classifyBranch(name)).toMatchObject({role,valid})
    }
    expect(evaluateCommitGuard(slice,[],[],{isWorktree:false}).commitAllowed).toBe(false)
    expect(evaluateCommitGuard(slice,[],[],{isWorktree:true}).commitAllowed).toBe(true)
    expect(evaluatePushGuard('(delete) 000 refs/heads/'+milestone+' abc').pushAllowed).toBe(false)
    expect(evaluatePushGuard('(delete) 000 refs/heads/'+slice+' abc').pushAllowed).toBe(true)
    expect(validateCommitMessage('fix: clarify (#'+id+')',id)).toBe(true)
    expect(validateCommitMessage('fix: clarify (#'+id+')',id+1)).toBe(false)
    expect(validateCommitMessage('fix: clarify (#'+id+') (#'+(id+1)+')',id+1)).toBe(false)
  }),options)
})
