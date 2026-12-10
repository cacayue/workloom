import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { markdownFiles } from './files.mts'
import { parseWorkItemMarkdown } from './markdown.mts'
import type { WorkItemRecord } from './types.mts'

const git = (root: string, ...args: string[]) => execFileSync('git', ['-C', root, ...args], {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
})

export function projectHistory(root: string) {
  if (!existsSync(join(root, '.git'))) return
  const refs = git(root, 'for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads').trim()
  const heads = refs ? refs.split('\n').map(line => {
    const [ref, tip] = line.split(' ') as [string, string]
    return { branch: ref.slice('refs/heads/'.length), tip }
  }) : []
  // An unborn HEAD has no dates, but a detached checkout can have history without any branches.
  const head = git(root, 'rev-parse', '--revs-only', 'HEAD').trim()
  const date = (file: string, rev = head) => rev ? git(root, 'log', '-1', '--format=%cI', rev, '--', file).trim() : ''
  function branches(items: WorkItemRecord[]) {
    const trees = new Map<string, string>()
    const snapshots: { branch: string; tip: string; tree?: string }[] = heads.slice()
    for (const tree of git(root, 'worktree', 'list', '--porcelain', '-z').split('\0\0')) {
      const fields = tree.split('\0')
      const branch = fields.find(s => s.startsWith('branch refs/heads/'))?.slice(18)
      const path = fields[0]!.slice(9)
      if (branch) {
        if (existsSync(path)) trees.set(branch, path)
      } else if (fields.includes('detached') && existsSync(path)) {
        const tip = fields.find(s => s.startsWith('HEAD '))!.slice(5)
        snapshots.push({ branch: 'detached@' + tip.slice(0, 12), tip, tree: path })
      }
    }
    const currentBranch = git(root, 'branch', '--show-current').trim()
    const byFile = new Map(items.map(item => [item.file, item]))
    const blobs = new Map<string, string>()
    function observe(item: WorkItemRecord, branch: string, tip: string, changed: boolean) {
      let local = byFile.get(item.file)
      if (!local) {
        local = item
        const at = date(item.file, tip)
        if (at) local.lastCommitAt = at
        items.push(local)
        byFile.set(local.file, local)
        changed = true
      }
      if (local.status !== item.status) local.branchConflict = true
      const issue = item.ref?.match(/\/issues\/(\d+)\/?$/)?.[1]
      const assigned = branch === item.id || branch.endsWith('/' + item.id) ||
        (issue && branch.split('/').at(-1)?.split('-').slice(0, 2).join('-') === 'issue-' + issue)
      if ((assigned || changed) && (!local.activeBranch || branch === currentBranch)) local.activeBranch = branch
    }
    for (const { branch, tip, tree: detached } of snapshots) {
      const tree = detached ?? trees.get(branch)
      if (tree) {
        const dirty = new Set(git(tree, '--no-optional-locks', 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', '--', 'docs/work')
          .split('\0').map(row => row.slice(3)))
        for (const file of markdownFiles(tree, 'docs/work')) {
          const item = (branch === currentBranch ? byFile.get(file) : undefined) ?? parseWorkItemMarkdown(readFileSync(join(tree, file), 'utf8'), file)
          observe(item, branch, tip, dirty.has(file))
        }
      } else {
        for (const row of git(root, 'ls-tree', '-rz', tip, '--', 'docs/work').split('\0')) {
          const entry = /^100(?:644|755) blob ([0-9a-f]+)\t(docs\/work\/[^/]+\.md)$/.exec(row)
          if (!entry) continue
          const oid = entry[1]!, file = entry[2]!
          if (!blobs.has(oid)) blobs.set(oid, git(root, 'cat-file', 'blob', oid))
          observe(parseWorkItemMarkdown(blobs.get(oid)!, file), branch, tip, false)
        }
      }
    }
  }
  return { date, branches }
}
