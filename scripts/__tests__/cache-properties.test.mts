import fc from 'fast-check'
import { expect, it, vi } from 'vitest'
import fs, { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { govern } from '../gov.mts'
import { FileHashes, recordInputs, unchanged, read, isFile, volatileInputs, type Inputs } from '../lib/inputs.mts'
import { syncBuiltinESMExports } from 'node:module'

const operations = fc.array(fc.constantFrom(
  'tokens', 'link', 'target', 'anchor', 'remove', 'restore', 'add-card', 'import', 'clear-import',
), { minLength: 3, maxLength: 7 })

async function checkSequence(ops: readonly string[]) {
  const repo=process.cwd()
  const design='ui-design/DESIGN.md', css='apps/desktop/src/styles/tokens.css', target='docs/manual.md'
  const original=readFileSync(css,'utf8'),card='.agents/skills/workloom/guidance/engineering/cache.md'
  const body='---\nid: cache\ndomain: engineering\nbaseline: local\ntriggers: cache\nenforced_by: rules\n---\n# Cache\n'
  const root=mkdtempSync(join(tmpdir(),'gov-property-'))
  const write=(path:string,body:string)=>{mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),body)}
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
    const snapshots = []
    for (const op of ['initial', ...ops]) {
      if (op === 'broken') {
        write(card, body + '[broken](missing.md)')
        write(css, 'stale')
      }
      if (op==='tokens') write(css,'stale')
      if (op==='link') write(card,body+'[manual](../../../../../docs/manual.md#valid)\n')
      if (op==='target' || op==='anchor') write(target,op==='target'?'# Valid':'# Other')
      if (op==='remove') rmSync(join(root,target),{force:true})
      if (op==='restore') {write(card,body);write(css,original)}
      if (op==='import' || op==='clear-import') write('apps/desktop/src/component.ts',op==='import' ? "import 'vitest'" : "export const title='vitest'")
      if (op==='add-card') write(card.replace('cache.md','extra.md'),body.replace('id: cache','id: extra'))
      const warm = await govern([...checks])
      const full = await govern([...checks], true)
      expect(warm).toEqual(full)
      snapshots.push(warm)
    }
    return snapshots
  } finally {
    process.chdir(repo)
    rmSync(root, { recursive: true, force: true })
  }
}

const clean = [{ level: 'log', text: '1 cards validated' }]

it('P15: reports a broken link and stale tokens, then clears both on recovery', async () => {
  const [initial, cached, broken, restored] = await checkSequence(['unchanged', 'broken', 'restore'])
  expect(initial).toEqual(clean)
  expect(cached).toEqual(clean)
  const errors = broken!.filter(m => m.level === 'error').map(m => m.text)
  expect(errors).toContainEqual(expect.stringContaining('missing.md'))
  expect(errors).toContainEqual(expect.stringContaining('apps/desktop/src/styles/tokens.css'))
  expect(restored).toEqual(clean)
})

it('P15: incremental diagnostics match full checks through edits', async () => {
  await fc.assert(fc.asyncProperty(operations, async ops => {
    const [initial] = await checkSequence(ops)
    expect(initial).toEqual(clean)
  }), { seed: 27715, numRuns: 12 })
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
    const reuse = (expected:string) => {
      const before = contentReads()
      expect(restored.signature(file)).toBe(expected)
      expect(contentReads()).toBe(before)
    }
    const age = (ms:number) => {
      const {mtimeMs,ctimeMs} = fs.statSync(file,{bigint:true})
      clock.mockReturnValue(Math.max(Number(mtimeMs),Number(ctimeMs))+ms)
    }
    reuse(initial)
    const stamp = fs.statSync(file).mtime
    writeFileSync(file,'two')
    fs.utimesSync(file,stamp,stamp)
    age(999)
    const changed = restored.signature(file)
    expect(changed).not.toBe(initial)
    const before = contentReads()
    expect(restored.signature(file)).toBe(changed)
    expect(contentReads()).toBeGreaterThan(before)
    writeFileSync(file,'six')
    age(999)
    expect(restored.signature(file)).not.toBe(changed)
    writeFileSync(file,'two')
    age(999)
    expect(restored.signature(file)).toBe(changed)
    expect(restored.dirty).toBe(true)
    age(1000)
    expect(restored.signature(file)).toBe(changed)
    reuse(changed)
    fs.utimesSync(file,stamp,new Date(now-4000))
    age(1000)
    expect(restored.signature(file)).toBe(changed)
    reuse(changed)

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
