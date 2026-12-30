import { posix } from 'node:path'
import { extractRawLinks } from './markdown.mts'
import { git } from './repo.mts'

// Read the index, not the checkout: ignored files can satisfy a local existence check.
export function warnEvidenceLinks(files: readonly string[]) {
  const changed = new Set(files.filter(file => /^(docs|artifacts|ui-design)\//.test(file)))
  if (!changed.size) return
  const tracked = new Set(git('ls-files', '-z').split('\0').filter(Boolean))
  const evidenceChanged = files.some(file => file.startsWith('artifacts/'))
  for (const file of tracked) {
    if (!file.endsWith('.md')) continue
    const report = file.startsWith('artifacts/') && file.includes('/published/')
    if (!changed.has(file) && !(evidenceChanged && (report || file === 'artifacts/README.md'))) continue
    const text = git('show', ':' + file)
    const links = new Set(extractRawLinks(text))
    // Older work items named a local HTML report in backticks instead of linking it.
    for (const match of text.matchAll(/`(\.?artifacts\/[^\s`]+\.(?:html|md|png|webp))`/gi)) {
      links.add(posix.relative(posix.dirname(file), match[1]!))
    }
    for (const url of links) {
      if (/^(?:file:|\/|[a-z]:[\\/])/i.test(url)) {
        console.warn('EVIDENCE', file, '请改用随仓相对链接或受控外存，避免本机绝对路径')
        continue
      }
      if (/^(?:[a-z][\w+.-]*:|#)/i.test(url)) continue
      let path: string
      try { path = decodeURIComponent(url.split(/[?#]/)[0]!) } catch { continue }
      if (!path) continue
      const target = posix.join(posix.dirname(file), path)
      if (!report && !/^\.?artifacts\//.test(target)) continue
      if (!tracked.has(target)) console.warn('EVIDENCE', file, 'Git 索引缺少引用目标:', target)
    }
  }
}
