import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

type Source = { mappings: { to: string; mode?: string }[] }

export function loadSkillInvocations(directory: string, catalog: string, sources: Source[]) {
  const stubs = new Set(sources.flatMap(s => s.mappings.filter(m => m.mode === 'reference-stub').map(m => m.to)))
  const index = readFileSync(join(directory, 'SKILLS_INDEX.md'), 'utf8')
  const onlyCommands = new Set(Array.from(index.matchAll(/仅(?:限显式|用户)调用\s+`\/([^`]+)`/g), m => m[1]))
  return Array.from(catalog.matchAll(/^\| `([^`]+)` .*?\[入口\]\(([^)]+)\)/gm), ([, name, entry]) => {
    const skill = name!, file = entry!, shortName = skill.split('::').at(-1)!
    const frontmatter = readFileSync(join(directory, file), 'utf8').split(/^---\s*$/m)[1] ?? ''
    const policy = join(directory, dirname(file), 'agents/openai.yaml')
    const commandOnly = onlyCommands.has(shortName) || onlyCommands.has(skill) ||
      /^disable-model-invocation:\s*true\s*$/m.test(frontmatter) ||
      (existsSync(policy) && /^\s*allow_implicit_invocation:\s*false\s*$/m.test(readFileSync(policy, 'utf8')))
    return { skill, shortName, primary_path: '.agents/skills/' + file, commandOnly, stub: stubs.has(dirname(file)) }
  })
}

const invocationVerb = /(?:使用|调用|执行|启用|用|走|按)\s*$/
const negated = /(?:不要|不能|别|禁止|不用|排除|跳过|勿用|勿|不)(?:[\s\p{P}`想再去能敢要]{0,4}(?:使用|调用|执行|启用|用|走|按))?[\s\p{P}`]{0,4}$/u

function findExplicitSkillInvocation(text: string, catalog: ReturnType<typeof loadSkillInvocations>) {
  const excluded = new Set<string>()
  const requested = []
  for (const match of text.matchAll(/(?<![\w:./$-])([$/]?)([\w-]+(?:::[\w-]+)?)(?![\w:-])/g)) {
    const entry = catalog.find(e => !e.stub && (e.skill === match[2] || e.shortName === match[2]))
    if (!entry) continue
    const before = text.slice(0, match.index)
    if (negated.test(before)) {
      excluded.add(entry.primary_path)
      continue
    }
    const namedVerb = invocationVerb.test(before) && (entry.shortName.includes('-') ||
      /^\s*(?:技能|skill)/i.test(text.slice(match.index + match[0].length)))
    if (match[1] || (!entry.commandOnly && (match[2]!.includes('::') || namedVerb))) requested.push(entry)
  }
  return { named: requested.find(entry => !excluded.has(entry.primary_path)), excluded }
}

const writesTests = (text: string) =>
  /(?:写|补|改|新增|添加|编写|修改|补充|补全)(?:一下|一组|一个|单元|回归|集成|自动化|现有|已有|这些|新的)*测试/.test(text) &&
  !/(?:不|无|禁止|严禁|勿|不能|别|未|没|跳过|暂缓|仅|只跑)[^，。；]{0,10}(?:写|改|补|新增|添加).*测试/.test(text)

export function classifySkillRequest(text: string, catalog: ReturnType<typeof loadSkillInvocations>, directFix = false) {
  const uiSignal = /(?:新建|新增|添加|加|设计|重做|重构).{0,8}(?:页面|面板|弹窗|布局)|布局重构/.test(text)
  const readOnly = /只读|只(?:给|讨论|分析|调研)|不要修改文件|先别动手/.test(text)
  const testAuth = !readOnly && writesTests(text)
  const gates = {
    read_only: readOnly,
    ui_signoff: uiSignal,
    test_auth: testAuth,
    needs_issue: !readOnly && (testAuth || uiSignal || /改为|修改配置|新增页面|实现功能/.test(text)),
  }
  const { named, excluded } = findExplicitSkillInvocation(text, catalog)
  const interrupted = /wait-what|等等|没听懂|太抽象|重讲一下|跳太快/.test(text)
  const direct = !interrupted && !uiSignal && (named?.skill !== 'workloom-test' || testAuth) ? named : undefined
  const bypass = !interrupted && !uiSignal && (named ? Boolean(direct) : directFix)
  return { interrupted, bypass, direct, excluded, gates }
}
