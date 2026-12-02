function stripMarkdownCode(markdown: string) {
  return markdown
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[`~]*[ \t]*$/gm, '')
    .replace(/<!--[^]*?-->/g, '')
}

function stripInlineAndIndentedCode(markdown: string) {
  return stripMarkdownCode(markdown)
    .replace(/(`+)[^\n]*?\1/g, '')
    .replace(/^ {4}.*$/gm, '')
}

function extractRawLinks(markdown: string) {
  const prose = stripInlineAndIndentedCode(markdown)
  const inline = Array.from(prose.matchAll(/\]\(\s*(?:<([^>\n]+)>|((?:[^\s()]|\([^()\n]*\))+))/g), (match) => match[1] ?? match[2]!)
  const references = Array.from(prose.matchAll(/^ {0,3}\[[^\]\n]+\]:[ \t]*(?:<([^>\n]+)>|(\S+))/gm), (match) => match[1] ?? match[2]!)
  return [...inline, ...references]
}

export function relativeMarkdownLinks(markdown: string) {
  return extractRawLinks(markdown).filter((url) => !/^(?:[a-z][\w+.-]*:|\/|#)/i.test(url))
}

export function sameFileMarkdownAnchors(markdown: string) {
  return extractRawLinks(markdown)
    .filter((url) => url.startsWith('#') && url.length > 1)
    .map((url) => url.slice(1))
}

function githubHeadingSlug(heading: string) {
  const plain = heading
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[*_~]/g, '')
    .trim()
    .toLowerCase()
  return plain
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '')
    .replace(/ /g, '-')
}

function markdownHeadingSlugs(markdown: string) {
  const stripped = stripMarkdownCode(markdown)
  const counts = new Map<string, number>()
  const slugs = new Set<string>()
  for (const line of stripped.split(/\r?\n/)) {
    const heading = line.match(/^ {0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+[ \t]*)?$/)
    if (heading?.[1]) {
      const base = githubHeadingSlug(heading[1])
      const seen = counts.get(base) ?? 0
      counts.set(base, seen + 1)
      slugs.add(seen === 0 ? base : `${base}-${seen}`)
    }
    for (const anchor of line.matchAll(/<a\b[^>]*\b(?:id|name)=["']([^"']+)["']/gi)) {
      if (anchor[1]) slugs.add(anchor[1].trim().toLowerCase())
    }
  }
  return slugs
}

export function createAnchorChecker(readText: (path: string) => string) {
  const cache = new Map<string, Set<string>>()
  return (targetPath: string, rawFragment: string) => {
    let fragment: string
    try {
      fragment = decodeURIComponent(rawFragment).trim().toLowerCase()
    } catch {
      return false
    }
    if (!fragment) return true
    let slugs = cache.get(targetPath)
    if (!slugs) {
      slugs = markdownHeadingSlugs(readText(targetPath))
      cache.set(targetPath, slugs)
    }
    return slugs.has(fragment)
  }
}
