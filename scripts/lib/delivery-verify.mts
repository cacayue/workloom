import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { QUERY_TIMEOUT_MS, runGitRemote, isProcessFailure } from './delivery-remote.mts'
import { runProcess } from './process.mts'

export interface MergeInputs {
  baseSha: string
  headSha: string
}

export async function verifyMergeTree(remote: string, inputs: MergeInputs, signal: AbortSignal) {
  const pnpm = process.env.npm_execpath
  if (process.platform !== 'linux' || process.versions.node.split('.')[0] !== '24' || !pnpm || !isAbsolute(pnpm))
    throw new Error('LOCAL_VERIFY_RUNTIME: 请在具备 Bubblewrap 的 Linux 上用 Node 24 和 pnpm delivery 执行')

  const pnpmBin = await realpath(pnpm)
  const dir = await mkdtemp(join(tmpdir(), 'workloom-delivery-'))
  const { baseSha, headSha } = inputs
  const sandbox = [
    '--unshare-pid', '--unshare-ipc', '--unshare-uts', '--die-with-parent', '--cap-drop', 'ALL',
    '--clearenv', '--setenv', 'PATH', '/toolchain:/usr/bin:/bin',
    '--setenv', 'HOME', '/home/verify', '--setenv', 'CI', 'true',
    '--setenv', 'GIT_CONFIG_NOSYSTEM', '1',
    '--setenv', 'GIT_AUTHOR_NAME', 'Workloom Verify', '--setenv', 'GIT_AUTHOR_EMAIL', 'verify@localhost',
    '--setenv', 'GIT_COMMITTER_NAME', 'Workloom Verify', '--setenv', 'GIT_COMMITTER_EMAIL', 'verify@localhost',
    '--tmpfs', '/tmp', '--dir', '/home/verify', '--proc', '/proc', '--dev', '/dev',
    '--ro-bind', '/usr', '/usr', '--ro-bind-try', '/lib64', '/lib64',
    '--ro-bind', '/lib', '/lib', '--ro-bind', '/bin', '/bin',
    '--ro-bind', '/etc/resolv.conf', '/etc/resolv.conf', '--ro-bind', '/etc/ssl/certs', '/etc/ssl/certs',
    '--ro-bind', process.execPath, '/toolchain/node', '--ro-bind', pnpmBin, '/toolchain/pnpm',
    '--bind', dir, '/candidate', '--chdir', '/candidate',
  ]

  async function execute(stage: string, command: string, args: string[], log = false) {
    const result = await runProcess(command, args, {
      stdin: 'ignore', stdout: log ? 'stderr' : 'pipe', stderr: log ? 'inherit' : 'pipe', signal,
    })
    if (signal.aborted) throw signal.reason
    if (result.outcome !== 'succeeded')
      throw new Error(`LOCAL_VERIFY_${stage}: ${result.stderr.trim() || result.stdout.trim() || result.error?.message || 'exit ' + result.exitCode}`)
    return result.stdout.trim()
  }

  try {
    await execute('SANDBOX', 'bwrap', [...sandbox, 'git', 'init', '--quiet', '--template='])
    // Only this transport step uses the caller's authentication. It runs before
    // any checkout, in our new repository, and does not save an origin URL.
    try {
      await runGitRemote(['-C', dir, 'fetch', '--no-tags', '--no-write-fetch-head', '--', remote, baseSha, headSha],
        QUERY_TIMEOUT_MS, signal)
    } catch (error) {
      if (signal.aborted) throw signal.reason
      throw new Error('LOCAL_VERIFY_FETCH: ' + (isProcessFailure(error) ? error.error.message : String(error)))
    }
    const tree = await execute('MERGE_TREE', 'bwrap', [...sandbox, 'git', 'merge-tree', '--write-tree', baseSha, headSha])
    const candidate = await execute('COMMIT_TREE', 'bwrap', [
      ...sandbox, 'git', 'commit-tree', tree, '-p', baseSha, '-p', headSha, '-m', 'Verify PR merge tree',
    ])
    await execute('CHECKOUT', 'bwrap', [...sandbox, 'git', 'checkout', '--quiet', '--detach', candidate])
    console.error(`[delivery] 本地验证 base=${baseSha} head=${headSha} tree=${tree}`)
    await execute('INSTALL', 'bwrap', [...sandbox, 'pnpm', 'install', '--frozen-lockfile'], true)
    const changed = await execute('INSTALL_TREE', 'bwrap', [...sandbox, 'git', 'status', '--porcelain', '--untracked-files=no'])
    if (changed) throw new Error('LOCAL_VERIFY_INSTALL_TREE: 冻结安装修改了合并树中的文件')
    await execute('CHECK', 'bwrap', [...sandbox, '--unshare-net', 'pnpm', 'run', 'verify'], true)
    return tree
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
