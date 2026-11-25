import { readdirSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const read = p => readFileSync(p, 'utf8')
const manifest = dir => JSON.parse(read(join(dir,'package.json')))
const dirs = ['apps','packages'].flatMap(parent => readdirSync(parent).map(name => join(parent,name))).filter(d => existsSync(join(d,'package.json')))
const members = new Set(JSON.parse(execFileSync('pnpm',['list','-r','--depth','-1','--json'])).map(p=>p.path))
const packages = new Map(dirs.map(d=>[manifest(d).name,d]))
const forbidden = { contracts: new Set(['*']) }
const isForbiddenDep = (from, to) => forbidden[from]?.has('*') || forbidden[from]?.has(to)
const effectRuntimeImportRe = /(?:^|[^\w$])(?:(?:import|export)\s+(?!type\b)(?:\*\s+as\s+\w+|\{[^}]*\}|\w+(?:\s*,\s*\{[^}]*\})?)\s+from\s+|import\s+|(?:import|require)\s*\(\s*)['"]effect\/(?:Schema|Context)(?:\/[^'"]*)?['"]/
const hasForbiddenEffectRuntimeImport = source => {
  if (!/['"]effect\/(?:Schema|Context)/.test(source)) return false
  return effectRuntimeImportRe.test(source.replace(/^\s*(?:\/\/|\/\*|\*).*$/gm, ''))
}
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
    if (pkg.exports?.['.'] !== allowedExports['.'] || Object.entries(pkg.exports ?? {}).some(([key, target]) => !Object.hasOwn(allowedExports, key) || allowedExports[key] !== target)) {
      fail(dir,'C2','从 src/index.ts 导出根入口，只使用已登记的子路径','monorepo-package-exports')
    }
  }
  for (const [dep,version] of Object.entries({...pkg.dependencies,...pkg.devDependencies})) {
    if (['effect','typescript','@types/node','oxlint','knip','vitest','@effect/vitest'].includes(dep)&&version!=='catalog:') fail(dir,'C3',dep+' 改用 catalog:','workspace-catalog-deps')
    if (dir.startsWith('packages/') && dep === '@types/node') fail(dir,'C7','共享包禁止依赖 @types/node，改用标准 TS 类型','package-dag-and-ssot')
    if (dir === 'packages/contracts' && dep === 'effect') fail(dir,'C7','contracts 保持纯 TS 跨端契约，禁止依赖 effect','package-dag-and-ssot')
    if (packages.has(dep) && (!packages.get(dep).startsWith('packages/') || (dir.startsWith('packages/') && isForbiddenDep(name, packages.get(dep).split('/')[1])))) fail(dir,'C5','移除逆向依赖 '+dep,'package-dag-and-ssot')
  }
  if (dir === 'packages/contracts' || dir === 'packages/provider-core') {
    const srcRoot = join(dir, 'src')
    for (const e of readdirSync(srcRoot, { withFileTypes: true })) {
      if (e.isFile() && e.name !== 'index.ts') {
        fail(join(srcRoot, e.name), 'C8', `${name}/src 根目录除 index.ts 外不得平铺文件，请放入领域子目录`, 'monorepo-package-exports')
      }
    }
    const checkSrc = path => {
      for (const e of readdirSync(path, { withFileTypes: true })) {
        const p = join(path, e.name)
        if (e.isDirectory()) checkSrc(p)
        else if (e.isFile() && e.name.endsWith('.ts')) {
          if (!/^[a-z0-9]+(?:-[a-z0-9]+)*\.ts$/.test(e.name)) {
            fail(p, 'C8', `${name}/src 文件名须使用 kebab-case`, 'monorepo-package-exports')
          }
          if (dir === 'packages/provider-core' && hasForbiddenEffectRuntimeImport(read(p))) {
            fail(p, 'C7', 'provider-core 源码禁止运行时导入 effect/Schema 或 effect/Context', 'package-dag-and-ssot')
          }
        }
      }
    }
    checkSrc(srcRoot)
  }
  function outside(path) {
    for (const e of readdirSync(path,{withFileTypes:true})) {
      const p=join(path,e.name)
      if (e.isDirectory()&&!['node_modules','dist'].includes(e.name)&&p!==join(dir,'src')) outside(p)
      if (e.isFile()&&/\.tsx?$/.test(p)&&p!=='apps/desktop/vite.config.ts'&&p!==join(dir,'vitest.config.ts')) fail(p,'C4','将源码移入 src/','monorepo-package-exports')
    }
  }
  outside(dir)
  const configs=dir==='apps/desktop'?['tsconfig.app.json','tsconfig.node.json']:['tsconfig.json']
  if (!pkg.scripts?.typecheck||configs.some(f=>!existsSync(join(dir,f))||JSON.parse(read(join(dir,f))).extends!=='../../tsconfig.base.json')) fail(dir,'C6','补齐 typecheck 和根 TS 基线继承','typescript-erasable-esm')
  const testConfig=dir==='apps/desktop'?'vite.config.ts':'vitest.config.ts'
  if (!/\bvitest\b/.test(pkg.scripts?.test??'')||!pkg.devDependencies?.vitest||!existsSync(join(dir,testConfig))) fail(dir,'C9','统一使用 Vitest：声明 vitest 依赖、测试脚本与配置','deterministic-tests')
}
