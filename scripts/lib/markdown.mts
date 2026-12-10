import { exists, read } from './inputs.mts'
import { dirname, resolve } from 'node:path'

export function frontmatter(text: string) {
  return /^---\r?\n([\s\S]*?)\r?\n---(?=\r?\n|$)/.exec(text)
}
function stripMarkdownCode(markdown: string) {
  return markdown
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[`~]*[ \t]*$/gm, '')
    .replace(/<!--[^]*?-->/g, '')
}

function stripInlineAndIndentedCode(markdown: string) {
  let paragraph = false, listIndent = 0
  return stripMarkdownCode(markdown).split(/\r?\n/).map(line => {
    const indent = line.length - line.trimStart().length
    if (line.trim() && !paragraph && indent >= listIndent + 4) return ''
    const bullet = /^(\s*(?:[-+*]|\d+[.)]) +)/.exec(line)
    if (bullet) listIndent = bullet[1]!.length
    else if (/^\S/.test(line)) listIndent = 0
    paragraph = !!line.trim() && !/^ {0,3}(?:#{1,6}(?:\s|$)|(?:=+|-+)\s*$)/.test(line)
    return line
  }).join('\n')
    .replace(/(`+)[^\n]*?\1/g, '')
}

function extractRawLinks(markdown: string) {
  const prose = stripInlineAndIndentedCode(markdown)
  const inline: string[] = []
  for (const match of prose.matchAll(/\]\(\s*/g)) {
    const start = match.index + match[0].length
    if (prose[start] === '<') {
      const end = prose.indexOf('>', start + 1)
      if (end > start && !prose.slice(start, end).includes('\n')) inline.push(prose.slice(start + 1, end))
      continue
    }
    let end = start, depth = 0
    for (; end < prose.length && !/\s/.test(prose[end]!); end++) {
      if (prose[end] === '(') depth++
      if (prose[end] === ')' && depth-- === 0) break
    }
    if (end > start && depth <= 0) inline.push(prose.slice(start, end))
  }
  const references = Array.from(prose.matchAll(/^ {0,3}\[[^\]\n]+\]:[ \t]*(?:<([^>\n]+)>|(\S+))/gm), (match) => match[1] ?? match[2]!)
  return [...inline, ...references]
}

export function relativeMarkdownLinks(markdown: string) {
  return extractRawLinks(markdown).filter((url) => !/^(?:[a-z][\w+.-]*:|\/|#)/i.test(url))
}

function githubHeadingSlug(heading: string) {
  const plain = heading
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`|(?<![\p{L}\p{N}_])(_{1,2})(?=\S)(.+?)\2(?![\p{L}\p{N}_])/gu, (_, code, _delimiter, emphasis) => code ?? emphasis)
    .replace(/<[^>]+>/g, '')
    .replace(/[*~]/g, '')
    .trim()
    .toLowerCase()
  return plain
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '')
    .replace(/ /g, '-')
}

export function markdownHeadings(markdown: string) {
  const stripped = stripMarkdownCode(markdown).replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '')
    .replace(/^ {0,3}([^\s#][^\n]*)\r?\n {0,3}(=+|-+)[ \t]*(?=\r?$)/gm, '# $1')
  const counts = new Map<string, number>()
  const slugs = new Map<string, string>()
  for (const line of stripped.split(/\r?\n/)) {
    const heading = line.match(/^ {0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+[ \t]*)?$/)
    if (heading?.[1]) {
      const base = githubHeadingSlug(heading[1])
      const seen = counts.get(base) ?? 0
      counts.set(base, seen + 1)
      slugs.set(seen === 0 ? base : `${base}-${seen}`, heading[1])
    }
    for (const anchor of line.matchAll(/<a\b[^>]*\b(?:id|name)=["']([^"']+)["']/gi)) {
      if (anchor[1]) slugs.set(anchor[1].trim().toLowerCase(), anchor[1])
    }
  }
  return slugs
}

export function createAnchorChecker(readText: (path: string) => string) {
  const cache = new Map<string, Map<string, string>>()
  return (targetPath: string, rawFragment: string) => {
    let fragment: string
    try { fragment = decodeURIComponent(rawFragment).trim().toLowerCase() } catch { return false }
    if (!fragment) return true
    let slugs = cache.get(targetPath)
    if (!slugs) {
      slugs = markdownHeadings(readText(targetPath))
      cache.set(targetPath, slugs)
    }
    return slugs.has(fragment)
  }
}

const anchorCache = new Map<string,{text:string; slugs:Map<string,string>}>()
function hasAnchor(file:string,raw:string) {
  let fragment: string
  try { fragment = decodeURIComponent(raw).trim().toLowerCase() } catch { return false }
  if (!fragment) return true
  const text = read(file)
  let entry = anchorCache.get(file)
  if (entry?.text !== text) {
    entry = {text, slugs:markdownHeadings(text)}
    anchorCache.set(file,entry)
  }
  return entry.slugs.has(fragment)
}

export function linkProblems(file:string, text:string, anchors = true, locate = (target:string) => target) {
  const errors: {kind:'link'|'anchor';url:string}[] = []
  for (const url of extractRawLinks(text)) {
    if (/^(?:[a-z][\w+.-]*:|\/)/i.test(url)) continue
    const hash = url.indexOf('#'), rawPath = (hash < 0 ? url : url.slice(0,hash)).split('?')[0]!
    const target = locate(rawPath ? resolve(dirname(file),decodeURIComponent(rawPath)) : resolve(file))
    if (!exists(target)) errors.push({kind:'link',url})
    else if (anchors && hash >= 0 && target.endsWith('.md') && !hasAnchor(target,url.slice(hash+1))) errors.push({kind:'anchor',url})
  }
  return errors
}
const planFields = {
  type: /^dev-plan$/, issue: /^[1-9]\d*$/, milestone: /^(M\d+(?:\.\d+)?|Governance)$/,
  track: /^(foundation|flow)$/, status: /^(draft|active|archived)$/,
  code_status: /^(planning|in-progress|merged)$/,
  verify_status: /^(pending|pending-e2e|verified|verified-[a-z0-9-]+)$/,
  prs: /^\[\s*(?:[1-9]\d*(?:\s*,\s*[1-9]\d*)*)?\s*\]$/,
  created_at: /^\d{4}-\d{2}-\d{2}$/, updated_at: /^\d{4}-\d{2}-\d{2}$/,
}

export function parsePlan(text: string, path: string) {
  path = path.replaceAll('\\','/')
  const head = frontmatter(text)
  if (!head) throw Error(path + '：缺少 PLAN frontmatter')
  const fields = new Map<string, string>()
  for (const [, key, value] of head[1]!.matchAll(/^(\w+):[ \t]*(.*)$/gm)) {
    if (fields.has(key!)) throw Error(path + '：重复字段 ' + key)
    fields.set(key!, value!.trim())
  }
  for (const [key, rule] of Object.entries(planFields)) {
    if (key === 'milestone' && path.includes('/archive/') && fields.get(key) === 'null') continue
    const value = fields.get(key) ?? ''
    if (!rule.test(value) || (key.endsWith('_at') && new Date(value + 'T00:00:00Z').toJSON()?.slice(0, 10) !== value)) throw Error(path + '：无效 PLAN 字段 ' + key)
  }
  const numberList = (key: string) => {
    const value = fields.get(key) ?? '[]'
    if (!planFields.prs.test(value)) throw Error(path + '：无效编号列表 ' + key)
    return Array.from(value.matchAll(/\d+/g), m => Number(m[0]))
  }
  const issue = Number(fields.get('issue'))
  if (Number(path.match(/\/[^/]*-issue-(\d+)-[^/]+\/PLAN\.md$/)?.[1]) !== issue)
    throw Error(path + '：issue 与目录不符')
  const status = fields.get('status')!
  if ((status === 'archived') !== path.includes('/archive/')) throw Error(path + '：status 与目录不符')
  return { header: head[0], issue, status, code_status: fields.get('code_status')!,
    verify_status: fields.get('verify_status')!, prs: numberList('prs'), related_issues: numberList('related_issues') }
}
