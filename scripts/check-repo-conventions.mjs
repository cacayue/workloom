import { readdirSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const read = p => readFileSync(p, 'utf8')
const manifest = dir => JSON.parse(read(join(dir,'package.json')))
const dirs = ['apps','packages'].flatMap(parent => readdirSync(parent).map(name => join(parent,name))).filter(d => existsSync(join(d,'package.json')))
const members = new Set(JSON.parse(execFileSync('pnpm',['list','-r','--depth','-1','--json'])).map(p=>p.path))
const packages = new Map(dirs.map(d=>[manifest(d).name,d]))
const forbidden = { contracts: new Set(['*']), 'provider-core': new Set(['client-runtime']) }
const isForbiddenDep = (from, to) => forbidden[from]?.has('*') || forbidden[from]?.has(to)
function fail(dir, code, fix, guide) {
  console.error(dir, code, fix, '— pnpm guidance retrieve', guide)
  process.exitCode = 1
}
for (const dir of dirs) {
  const pkg = manifest(dir)
  const name = dir.split('/')[1]
  if (!members.has(join(process.cwd(),dir))) fail(dir,'C1','把包加入 pnpm-workspace.yaml','workspace-catalog-deps')
  if (dir.startsWith('packages/')) {
    const allowedExports = { '.': './src/index.ts' }
    if (pkg.name === '@workloom/provider-core') allowedExports['./client'] = './src/client.ts'
    if (pkg.exports?.['.'] !== allowedExports['.'] || Object.entries(pkg.exports ?? {}).some(([key, target]) => !Object.hasOwn(allowedExports, key) || allowedExports[key] !== target)) {
      fail(dir,'C2','从 src/index.ts 导出根入口，只使用已登记的子路径','monorepo-package-exports')
    }
  }
  for (const [dep,version] of Object.entries({...pkg.dependencies,...pkg.devDependencies})) {
    if (['effect','typescript','@types/node','oxlint','knip'].includes(dep)&&version!=='catalog:') fail(dir,'C3',dep+' 改用 catalog:','workspace-catalog-deps')
    if (packages.has(dep) && (!packages.get(dep).startsWith('packages/') || (dir.startsWith('packages/') && isForbiddenDep(name, packages.get(dep).split('/')[1])))) fail(dir,'C5','移除逆向依赖 '+dep,'package-dag-and-ssot')
  }
  function outside(path) {
    for (const e of readdirSync(path,{withFileTypes:true})) {
      const p=join(path,e.name)
      if (e.isDirectory()&&!['node_modules','dist'].includes(e.name)&&p!==join(dir,'src')) outside(p)
      if (e.isFile()&&/\.tsx?$/.test(p)&&p!=='apps/desktop/vite.config.ts') fail(p,'C4','将源码移入 src/','monorepo-package-exports')
    }
  }
  outside(dir)
  const configs=dir==='apps/desktop'?['tsconfig.app.json','tsconfig.node.json']:['tsconfig.json']
  if (!pkg.scripts?.typecheck||configs.some(f=>!existsSync(join(dir,f))||JSON.parse(read(join(dir,f))).extends!=='../../tsconfig.base.json')) fail(dir,'C6','补齐 typecheck 和根 TS 基线继承','typescript-erasable-esm')
}
