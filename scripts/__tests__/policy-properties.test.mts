import fc from 'fast-check'
import { expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { classifySkillRequest, loadSkillInvocations } from '../skill-invocation.mts'
import { linkProblems, relativeMarkdownLinks } from '../lib/markdown.mts'
import { buildToolArgs } from '../check-refactor-metrics.mts'
import { checkDesktopFile, checkTestManifest } from '../test-policy.mts'
import { terminalEvidence } from '../ui-inspect-state.mts'

const options={seed:27704,numRuns:48}
const skillRoot='.agents/skills'
const catalog=loadSkillInvocations(skillRoot,readFileSync(skillRoot+'/CATALOG.md','utf8'),JSON.parse(readFileSync(skillRoot+'/sources.json','utf8')))
const classify=(text:string)=>classifySkillRequest(text,catalog)

it('P4: only an affirmative write clause grants tests; reference stubs cannot be selected', () => {
  const stub={skill:'offline::example',shortName:'example',primary_path:'.agents/skills/offline/example/SKILL.md',commandOnly:false,stub:true}
  const withStub=[...catalog,stub]
  fc.assert(fc.property(fc.constantFrom('，','。','；','但','不过','而是'),fc.constantFrom('新增','编写','修改'),(split,verb)=>{
    const request='请'+verb+' server 单元测试'
    expect(classify('不要写前端测试'+split+request).gates.test_auth).toBe(true)
    expect(classify('不要改代码'+split+request).gates).toMatchObject({read_only:true,test_auth:false})
    for (const denial of ['未授权','不允许','没有让你','只跑现有的，不要']) expect(classify(denial+verb+'测试').gates.test_auth).toBe(false)
    expect(classify('不要讨论 wait-what'+split+'继续').interrupted).toBe(false)
    expect(classifySkillRequest('请使用 /'+stub.shortName,withStub).direct).toBeUndefined()
    expect(classify('/workloom-test').direct).toBeUndefined()
  }),options)
  const cases=JSON.parse(readFileSync('.agents/servers/decision-router/bench-cases.json','utf8')) as {id:string;text:string;expect:Record<string,unknown>}[]
  for (const c of cases) {
    const result=classify(c.text)
    const expected=Object.fromEntries(Object.entries(c.expect).filter(([k])=>Object.hasOwn(result.gates,k)))
    expect(result.gates).toMatchObject(expected)
  }
  for (const c of cases.filter(c=>c.expect.mode==='wait_what')) expect(classify(c.text).interrupted).toBe(true)
})

it('P7: terminal snapshot needs an earlier message for that run and its visible anchor', () => {
  fc.assert(fc.property(fc.uuid(),fc.uuid(),fc.boolean(),fc.boolean(),(runId,id,before,matches)=>{
    const message={type:'live.message',threadId:'one',runId,messageId:id}, terminal={type:'live.terminal',threadId:'one',runId}
    const frames=before?[message,terminal]:[terminal,message]
    const anchors=[{item:'assistant_message:'+id,runId:matches?runId:'other'}]
    const rejection='目标动作窗口缺少同一 Run 的消息、可见消息锚点或终态'
    const validFrames=[message,terminal], validAnchors=[{item:'assistant_message:'+id,runId}]
    expect(terminalEvidence(validFrames,'one',validAnchors,validAnchors,runId)).toMatchObject({terminal,messages:[message]})
    const wrongThread=before && matches ? 'another' : 'one'
    expect(()=>terminalEvidence(frames,wrongThread,anchors,anchors,runId)).toThrow(rejection)
    expect(()=>terminalEvidence(validFrames,'one',validAnchors,[],runId)).toThrow(rejection)
  }),options)
})

it('P9: code fences hide links; balanced destinations and identifier underscores survive', () => {
  const dir=mkdtempSync(join(tmpdir(),'markdown-property-'))
  try {
    fc.assert(fc.property(fc.integer({min:1,max:5}),fc.integer({min:3,max:7}),fc.constantFrom('~','`'),fc.nat(),(depth,length,marker,n)=>{
      const fence=marker.repeat(length),path='a('+'b('.repeat(depth)+'c'+')'.repeat(depth+1)+'.md'
      const link='[step]('+path+')', code='a_b_'+n,md=join(dir,'doc.md')
      const content='# `'+code+'`\n\n'+fence+'text\n[bad](hidden.md)\n'+fence+'\n\n'+link+' [jump](#'+code+')'
      writeFileSync(md,content); writeFileSync(join(dir,path),'# Target\n')
      expect(relativeMarkdownLinks(content)).toEqual([path])
      expect(linkProblems(md,content)).toEqual([])
      expect(linkProblems(md,'[bad](#'+code.replaceAll('_','')+')')).toHaveLength(1)
    }),options)
  } finally {rmSync(dir,{recursive:true,force:true})}
})

it('P11: metric tools cannot change their root or follow a target outside it', () => {
  const dir=mkdtempSync(join(tmpdir(),'metrics-property-')),root=join(dir,'root')
  mkdirSync(root);writeFileSync(join(dir,'outside'),'data');symlinkSync(join(dir,'outside'),join(root,'link'))
  try {
    fc.assert(fc.property(fc.constantFrom('dry','crap','mutate'),fc.constantFrom('--r','--ro','--roo','--root'),fc.boolean(),(mode,flag,equals)=>{
      expect(()=>buildToolArgs(mode,equals?[flag+'='+dir]:[flag,dir],root,root)).toThrow('--root')
      for (const target of ['../outside','link']) expect(()=>buildToolArgs(mode,[target],root,root)).toThrow('当前仓库')
    }),options)
  } finally {rmSync(dir,{recursive:true,force:true})}
})

it('P12: runner imports are blocked as code, including node/tsx eval, not as comments or strings', () => {
  const modules=['vitest','@vitest/runner','@effect/vitest','@playwright/test','playwright-core','@testing-library/dom',
    'jest','@jest/core','mocha','chai','cypress','node:test','@storybook/addon-vitest','@storybook/test-runner']
  const file=(source:string)=>checkDesktopFile('apps/desktop/src/probe.ts',source)
  const script=(verify:string)=>checkTestManifest('apps/desktop',{scripts:{verify}},false)
  fc.assert(fc.property(fc.constantFrom(...modules),fc.constantFrom('node','tsx'),fc.constantFrom('-e','--eval','-p','--print'),(id,bin,flag)=>{
    for (const code of ["import '"+id+"'","export * from '"+id+"'","require('"+id+"')","await import('"+id+"')","type A = import('"+id+"').X"]) {
      expect(file(code).length).toBeGreaterThan(0)
      expect(file('// '+code+'\nconst hint = '+JSON.stringify(code))).toEqual([])
    }
    expect(script(bin+' '+flag+' "require(\''+id+'\')"')).toHaveLength(1)
    expect(script(bin+' '+flag+' "// require(\''+id+'\')"')).toEqual([])
    expect(script(bin+' '+flag+' "\'require('+id+')\'"')).toEqual([])
    expect(script(bin+' --eval='+JSON.stringify("require('"+id+"')"))).toHaveLength(1)
    expect(script(bin+" -e '"+JSON.stringify('require("'+id+'")')+"'")).toEqual([])
    expect(script(bin+' --import='+id)).toHaveLength(1)
    expect(script('echo '+id)).toEqual([])
  }),options)
})
