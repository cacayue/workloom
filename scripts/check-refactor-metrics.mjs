import { spawnSync } from 'node:child_process'
import { accessSync, constants, cpSync, existsSync, globSync, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const [command, ...args] = process.argv.slice(2)
const separator = args.indexOf('--')
const tool = new Map([['crap', 'crapper'], ['dry', 'dryer'], ['mutate', 'mutator']]).get(command)
const mutation = command === 'mutate'
const paths = mutation ? args.slice(0, separator) : args
const test = args.slice(separator + 1)

function run() {
  if (!tool || !paths.length || paths.some(path => path.startsWith('-')) ||
      (mutation && (separator !== 1 || !test.length || !test[0]))) {
    throw Error('Usage: crap <paths...> | dry <paths...> | mutate <file> -- <test-cmd...>')
  }
  const executable = join(root, '.local/ub-tools/.venv/bin', tool)
  try {
    accessSync(executable, constants.X_OK)
  } catch {
    throw Error(`BLOCKED: missing ${relative(root, executable)}. Install with: python3 -m venv .local/ub-tools/.venv && .local/ub-tools/.venv/bin/pip install -r .local/ub-tools/requirements.txt`)
  }
  const targets = paths.map(path => resolve(root, path))
  for (const target of targets) {
    const info = statSync(target)
    if (mutation && !info.isFile()) throw Error('mutate requires a single file')
  }
  const temporary = mkdtempSync(join(tmpdir(), 'workloom-metrics-'))
  try {
    if (mutation) {
      const file = relative(root, targets[0])
      if (file === '..' || file.startsWith('..' + sep) || isAbsolute(file)) {
        throw Error('mutate requires a file inside the repository')
      }
      copyWorkspace(temporary)
      const testCommand = test.map(word => "'" + word.replaceAll("'", "'\\''") + "'").join(' ')
      return invoke(executable, temporary, temporary, ['--no-coverage', '--test-command', testCommand, file])
    }
    if (command === 'dry') {
      const inputs = targets.map((target, index) => {
        if (!/\.[cm]?jsx?$/.test(target)) return target
        // dryer recognizes TypeScript suffixes, including for JS-compatible source.
        const alias = join(temporary, String(index), target.split(sep).at(-1) + (target.endsWith('.jsx') ? '.tsx' : '.ts'))
        mkdirSync(dirname(alias), { recursive: true })
        cpSync(target, alias)
        return alias
      })
      return invoke(executable, root, temporary, ['--threshold', '0.8', ...inputs])
    }
    return invoke(executable, root, temporary, ['--no-coverage', ...targets])
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
}

function copyWorkspace(temporary) {
  const listing = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: root, encoding: 'utf8',
  })
  if (listing.error) throw listing.error
  if (listing.status !== 0) throw Error(listing.stderr)
  const dependencies = globSync(['node_modules', 'apps/*/node_modules', 'packages/*/node_modules'], {
    cwd: root,
  })
  for (const file of new Set([...listing.stdout.split('\0').filter(Boolean), ...dependencies])) {
    const source = join(root, file)
    if (!existsSync(source)) continue
    const destination = join(temporary, file)
    mkdirSync(dirname(destination), { recursive: true })
    cpSync(source, destination, { recursive: dependencies.includes(file), verbatimSymlinks: true })
  }
}

function invoke(executable, cwd, outputRoot, args) {
  const result = spawnSync(executable, ['--root', outputRoot, ...args], { cwd, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.signal) throw Error(`Metrics interrupted by ${result.signal}`)
  return result.status
}

try {
  process.exitCode = run()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
