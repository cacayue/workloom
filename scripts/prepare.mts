import { git, writeLocalGitConfig } from './lib/repo.mts'

let hooksPath: string | undefined
try {
  hooksPath = git('config', '--local', '--get', 'core.hooksPath')
} catch (err) {
  if ((err as { status?: number }).status !== 1) throw err
}
if (hooksPath !== '.githooks') await writeLocalGitConfig(process.cwd(), 'core.hooksPath', '.githooks')
