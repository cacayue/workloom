import fc from 'fast-check'
import type * as FileSystem from 'node:fs'
import { expect, it, vi } from 'vitest'
import { mkdtempSync, readdirSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { deriveSlotStatus, deriveOfflineSlotStatus, resolveActiveStageCode } from '../sync-progress.mts'
import { stageSummaries } from '../lib/roadmap-state.mts'
import { parsePlan } from '../lib/markdown.mts'
import { archivedPlan } from '../archive-plan.mts'
import { publishPlanOutputs } from '../lib/plan-outputs.mts'

const fault = vi.hoisted(() => ({at:0, count:0}))
vi.mock('node:fs',async importOriginal => {
  const fs = await importOriginal<typeof FileSystem>()
  const intercept = <A extends unknown[],R>(operation:(...args:A)=>R) => (...args:A) => {
    if (fault.at && ++fault.count === fault.at) throw Error('publication fault')
    return operation(...args)
  }
  return {...fs,writeFileSync:intercept(fs.writeFileSync),linkSync:intercept(fs.linkSync),renameSync:intercept(fs.renameSync)}
})
const options = {seed:27701,numRuns:36}
const records = fc.array(fc.record({covered:fc.boolean(),related:fc.boolean(),draft:fc.boolean(),active:fc.boolean(),pending:fc.boolean()}),{minLength:1,maxLength:8})
it('P1: online and offline verification require coverage of every issue and no active plan', () => {
  fc.assert(fc.property(records, rows => {
    const issues = rows.map((_,i)=>i+1), slot = {issues}
    const archived = rows.flatMap((r,i)=>r.covered ? [{issue:r.related ? 99 : i+1,related_issues:r.related ? [i+1] : [],status:'archived',verify_status:r.pending ? 'pending' : 'verified-l2'}] : [])
    const active = rows.flatMap((r,i)=>r.active ? [{issue:i+1,status:r.draft ? 'draft':'active'}] : [])
    const issueMap = new Map(issues.map(i=>[i,{state:'CLOSED',labels:[]}]))
    const verified = rows.every(r=>r.covered && !r.pending && (!r.active || r.draft))
    for (const status of [deriveSlotStatus(slot,{issueMap},active,archived),deriveOfflineSlotStatus(slot,active,archived)]) expect(status==='verified').toBe(verified)
  }),options)
})

it('P5: a fault at each write, backup, publication rename or final directory move restores disk state', () => {
  fc.assert(fc.property(fc.array(fc.tuple(fc.boolean(),fc.string()),{minLength:1,maxLength:4}), rows => {
    const dir = mkdtempSync(join(tmpdir(),'publish-property-')), source = join(dir,'active'), target = join(dir,'archive')
    mkdirSync(source)
    const outputs = rows.map(([existing,text],i) => {
      const file = join(source,''+i)
      if (existing) writeFileSync(file,'before:'+text)
      return {file,text}
    })
    const original = rows.flatMap(([exists],i)=>exists ? [''+i] : [])
    try {
      for (let at=1;at<=2*rows.length+original.length+1;at++) {
        Object.assign(fault,{at,count:0})
        try { expect(()=>publishPlanOutputs(outputs,{source,target})).toThrow('publication fault') }
        finally { fault.at=0 }
        expect(readdirSync(dir)).toEqual(['active'])
        expect(readdirSync(source).sort()).toEqual(original)
        for (const name of original) expect(readFileSync(join(source,name),'utf8')).toBe('before:'+rows[Number(name)]![1])
      }
    } finally { fault.at=0; rmSync(dir,{recursive:true,force:true}) }
  }),{...options,numRuns:12})
})

it('P10: parked open issues do not block a stage; an exactly closed milestone stays authoritative', () => {
  fc.assert(fc.property(fc.integer({min:0,max:15}),fc.boolean(), (count,closed) => {
    const mile = {title:'M1.1: foundation',number:1,state:closed?'closed':'open',open_issues:count,closed_issues:0}
    const caps = [{milestone:'M1.1',status:'verified'},{milestone:'M1.2',status:'planned'}] as const
    const open = Array.from({length:count},()=>({state:'OPEN',labels:[{name:'state:parked'}],milestone:{title:mile.title}}))
    expect(resolveActiveStageCode([...caps],{expMiles:[mile],open})).toBe('M1.2')
    expect(resolveActiveStageCode([...caps],{expMiles:[mile],open:[...open,{state:'OPEN',labels:[],milestone:{title:mile.title}}]})).toBe(closed?'M1.2':'M1.1')
    expect(resolveActiveStageCode([{milestone:'M1.1',status:'pending-verify'},caps[1]],{expMiles:[mile],open})).toBe(closed?'M1.2':'M1.1')
  }),options)
})

it('P13: archiving preserves plan identity, PRs, body and line endings; dates are Gregorian', () => {
  fc.assert(fc.property(fc.integer({min:1,max:9000}),fc.integer({min:2,max:12}),fc.constantFrom('\n','\r\n'),fc.string(),(id,major,eol,body) => {
    const path='docs/plans/active/day-issue-'+id+'-scope/PLAN.md'
    const head=['---','type: dev-plan','issue: '+id,'milestone: M'+major+'.2','track: flow','status: active','code_status: merged',
      'verify_status: verified-l2','prs: [2]','related_issues: [7]','created_at: 2024-02-29','updated_at: 2026-12-01','---'].join(eol)
    const text=head+eol+body, archived=archivedPlan(text,path,['3','2'])
    const result=parsePlan(archived,path.replace('/active/','/archive/'))
    expect(result).toMatchObject({issue:id,status:'archived',prs:[2,3],related_issues:[7],verify_status:'verified-l2'})
    expect(archived.slice(result.header.length)).toBe(eol+body)
    for (const date of ['2026-99-99','2026-02-31','2025-02-29']) {
      for (const valid of ['2024-02-29','2026-12-01']) expect(()=>parsePlan(text.replace(valid,date),path)).toThrow('无效 PLAN 字段')
    }
  }),options)
})

it('CE-8: the shared snapshot counts only slots belonging to each named stage', () => {
  const codes=['M1','M2','M3','M4']
  fc.assert(fc.property(fc.array(fc.tuple(fc.constantFrom(...codes),fc.constantFrom('verified' as const,'unplanned' as const,'in-progress' as const))), rows => {
    const stages=stageSummaries(codes,rows.map(([milestone,status])=>({milestone,status})),'M2',['M4'])
    expect(codes.map(code=>stages[code]!.waveLabel)).toEqual(['Shipped','Current (Now)','Next','Forward Looking'])
    for (const code of codes) {
      const statuses=rows.filter(([stage])=>stage===code).map(([,status])=>status)
      expect(stages[code]!.completion).toBe(`${statuses.filter(s=>s==='verified').length} / ${statuses.length}`)
      expect(stages[code]!.unsplit).toBe(statuses.filter(s=>s==='unplanned').length)
    }
  }),options)
})
