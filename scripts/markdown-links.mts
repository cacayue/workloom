export function relativeMarkdownLinks(markdown: string) {
  const prose = markdown
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[`~]*[ \t]*$/gm, '')
    .replace(/<!--[^]*?-->/g, '')
    .replace(/(`+)[^\n]*?\1/g, "")
    .replace(/^ {4}.*$/gm, '')
  const inline = Array.from(prose.matchAll(/\]\(\s*(?:<([^>\n]+)>|((?:[^\s()]|\([^()\n]*\))+))/g), (match) => match[1] ?? match[2]!)
  const references = Array.from(prose.matchAll(/^ {0,3}\[[^\]\n]+\]:[ \t]*(?:<([^>\n]+)>|(\S+))/gm), (match) => match[1] ?? match[2]!)
  return [...inline, ...references].filter((url) => !/^(?:[a-z][\w+.-]*:|\/|#)/i.test(url))
}
