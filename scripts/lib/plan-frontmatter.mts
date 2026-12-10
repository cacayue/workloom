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
  const head = /^---\r?\n([\s\S]*?)\r?\n---(?=\r?\n|$)/.exec(text)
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
