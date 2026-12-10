import fc from 'fast-check'
import { expect, it, vi } from 'vitest'
import fs, { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join, relative } from 'node:path'
import { tmpdir } from 'node:os'
import { govern } from '../gov.mts'
import { FileHashes, recordInputs, unchanged, read, isFile, volatileInputs, type Inputs } from '../lib/inputs.mts'
import { syncBuiltinESMExports } from 'node:module'

it('P15: incremental diagnostics equal full recomputation through edits, missing links and recovery',async () => {
  const repo=process.cwd(),root=mkdtempSync(join(tmpdir(),'gov-property-'))
  const write=(path:string,body:string)=>{mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),body)}
  const design='ui-design/DESIGN.md', css='apps/desktop/src/styles/tokens.css', target='docs/manual.md'
  const original=readFileSync(css,'utf8'),card='.agents/skills/workloom/guidance/engineering/cache.md'
  const body='---\nid: cache\ndomain: engineering\nbaseline: local\ntriggers: cache\nenforced_by: rules\n---\n# Cache\n'
  try {
    write(design,readFileSync(design,'utf8'));write(css,original);write('pnpm-lock.yaml','');write(card,body)
    mkdirSync(join(root,'scripts'));cpSync(join(repo,'scripts/gov.mts'),join(root,'scripts/gov.mts'))
    write('pnpm-workspace.yaml',"packages:\n  - 'apps/*'\n  - 'packages/*'\ncatalog:\n  vitest: 5.1.0\n")
    write('package.json','{"name":"fixture"}')
    write('apps/desktop/package.json','{"name":"desktop","scripts":{"typecheck":"tsc"}}')
    for (const name of ['app','node']) write('apps/desktop/tsconfig.'+name+'.json','{"extends":"../../tsconfig.base.json"}')
    mkdirSync(join(root,'packages'));write('docs/architecture/diagrams/index.md','# Index')
    execFileSync('git',['init','-q',root]);write('.gitignore','.local/\n')
    process.chdir(root)
    const checks=['conventions','tokens','guidance'] as const
    const compare=async () => {
      const warm=await govern([...checks]), full=await govern([...checks],true)
      expect(warm).toEqual(full)
      return warm
    }
    expect(await compare()).toEqual([{level:'log',text:'1 cards validated'}])
    expect(await compare()).toEqual([{level:'log',text:'1 cards validated'}])
    await fc.assert(fc.asyncProperty(fc.array(fc.constantFrom('tokens','link','target','anchor','remove','restore','add-card','import','clear-import'),{minLength:3,maxLength:7}),async ops=>{
      for (const op of ops) {
        if (op==='tokens') write(css,'stale')
        if (op==='link') write(card,body+'[manual](../../../../../docs/manual.md#valid)\n')
        if (op==='target' || op==='anchor') write(target,op==='target'?'# Valid':'# Other')
        if (op==='remove') rmSync(join(root,target),{force:true})
        if (op==='restore') {write(card,body);write(css,original)}
        if (op==='import' || op==='clear-import') write('apps/desktop/src/component.ts',op==='import' ? "import 'vitest'" : "export const title='vitest'")
        if (op==='add-card') write(card.replace('cache.md','extra.md'),body.replace('id: cache','id: extra'))
        await compare()
      }
    }),{seed:27715,numRuns:12})
    write(card,body+'[broken](missing.md)');write(css,'stale')
    expect((await compare()).filter(m=>m.level==='error').length).toBeGreaterThanOrEqual(2)
  } finally {process.chdir(repo);rmSync(root,{recursive:true,force:true})}
})

it('P15: old unchanged contents need no reread; fresh equal-size writes must be rehashed', () => {
  const root = mkdtempSync(join(tmpdir(), 'gov-stamps-'))
  const file = join(root, 'source.mts')
  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 2000)
  const reads = vi.spyOn(fs, 'readFileSync')
  syncBuiltinESMExports()
  const contentReads = () => reads.mock.calls.filter(([path]) => path === file).length
  try {
    writeFileSync(file, 'one')
    const hashes = new FileHashes()
    const initial = hashes.signature(file)
    const restored = new FileHashes(JSON.parse(JSON.stringify(hashes.saved)))
    expect(restored.signature(file)).toBe(initial)
    expect(contentReads()).toBe(1)

    clock.mockReturnValue(now)
    const stamp = fs.statSync(file).mtime
    writeFileSync(file, 'two')
    fs.utimesSync(file, stamp, stamp)
    const changed = restored.signature(file)
    expect(changed).not.toBe(initial)
    expect(restored.signature(file)).toBe(changed)
    expect(contentReads()).toBe(3)
    writeFileSync(file,'six')
    const fresh = restored.signature(file)
    expect(fresh).not.toBe(changed)
    expect(restored.saved[relative(process.cwd(),file)]?.hash).toBe(fresh)
    writeFileSync(file,'two')
    expect(restored.signature(file)).toBe(changed)
    expect(restored.saved[relative(process.cwd(),file)]?.hash).toBe(changed)
    expect(restored.dirty).toBe(true)


    clock.mockReturnValue(now + 2000)
    expect(restored.signature(file)).toBe(changed)
    expect(restored.signature(file)).toBe(changed)
    expect(contentReads()).toBe(6)
    fs.utimesSync(file,stamp, new Date(now - 4000))
    expect(restored.signature(file)).toBe(changed)
    expect(restored.signature(file)).toBe(changed)
    expect(contentReads()).toBe(7)
    const {mtimeMs,ctimeMs} = fs.statSync(file,{bigint:true})
    const lastChange = Math.max(Number(mtimeMs),Number(ctimeMs))
    clock.mockReturnValue(lastChange+999)
    expect(restored.signature(file)).toBe(changed)
    expect(restored.signature(file)).toBe(changed)
    clock.mockReturnValue(lastChange+1000)
    expect(restored.signature(file)).toBe(changed)
    expect(restored.signature(file)).toBe(changed)
    expect(contentReads()).toBe(10)

    rmSync(file)
    expect(() => restored.signature(file)).toThrow(/ENOENT/)
    writeFileSync(file, 'new')
    expect(restored.signature(file)).not.toBe(changed)
  } finally {
    reads.mockRestore()
    syncBuiltinESMExports()
    clock.mockRestore()
    rmSync(root,{recursive:true,force:true})
  }
})

it('P15: reuse requires every recorded input, including missing files and volatile observations', () => {
  const root = mkdtempSync(join(tmpdir(),'gov-inputs-'))
  const source = join(root,'source'), target = join(root,'target')
  const hashes = new FileHashes(), inputs: Inputs = {}
  try {
    writeFileSync(source,'A')
    recordInputs(inputs,hashes)
    read(source)
    expect(isFile(target)).toBe(false)
    expect(isFile(root)).toBe(false)
    recordInputs()
    const matches = () => unchanged(inputs,{},hashes)
    expect(matches()).toBe(true)
    writeFileSync(target,'new')
    expect(isFile(target)).toBe(true)
    expect(matches()).toBe(false)
    rmSync(target)
    writeFileSync(source,'B')
    expect(matches()).toBe(false)
    rmSync(source)
    expect(matches()).toBe(false)
    writeFileSync(source,'A')
    expect(matches()).toBe(true)
    recordInputs(inputs)
    expect(read(source)).toBe('A')
    volatileInputs()
    recordInputs()
    expect(matches()).toBe(false)
  } finally { recordInputs(); rmSync(root,{recursive:true,force:true}) }
})
