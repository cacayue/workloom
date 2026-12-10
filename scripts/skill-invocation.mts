import { exists as existsSync, read } from './lib/inputs.mts'
import { frontmatter } from './lib/markdown.mts'
import { dirname, join } from 'node:path'

type Source = { mappings: { to: string; mode?: string }[] }

export function loadSkillInvocations(directory: string, catalog: string, sources: Source[]) {
  const stubs = new Set(sources.flatMap(s => s.mappings.filter(m => m.mode === 'reference-stub').map(m => m.to)))
  const index = read(join(directory, 'SKILLS_INDEX.md'))
  const onlyCommands = new Set(Array.from(index.matchAll(/仅(?:限显式|用户)调用\s+`\/([^`]+)`/g), m => m[1]))
  return Array.from(catalog.matchAll(/^\| `([^`]+)` .*?\[入口\]\(([^)]+)\)/gm), ([, name, entry]) => {
    const skill = name!, file = entry!, shortName = skill.split('::').at(-1)!
    const header = frontmatter(read(join(directory, file)))?.[1] ?? ''
    const policy = join(directory, dirname(file), 'agents/openai.yaml')
    const commandOnly = onlyCommands.has(shortName) || onlyCommands.has(skill) ||
      /^disable-model-invocation:\s*true\s*$/m.test(header) ||
      (existsSync(policy) && /^\s*allow_implicit_invocation:\s*false\s*$/m.test(read(policy)))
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

const negative = /不准|不允许|不用|不要|不应|不能|不许|不想|不必|不需要|别|禁止|严禁|勿|未授权|没有授权|无权|跳过|暂缓|不写|不改|不补/
const writesTests = (clause: string) => !negative.test(clause) && !/(?:不|无|未|没|仅|只跑).{0,10}(?:写|改|补|新增|添加).*测试/.test(clause) &&
  /(?:写|补|改|新增|添加|编写|修改|补充|补全)(?:\s*(?:一下|一组|一个|单元|回归|集成|自动化|现有|已有|这些|新的|前端|后端|服务端|server|核心包))*\s*测试/i.test(clause)

export function classifySkillRequest(text: string, catalog: ReturnType<typeof loadSkillInvocations>, directFix = false) {
  const uiSignal = /(?:新建|新增|添加|加|设计|重做|重构).{0,8}(?:页面|面板|弹窗|布局)|布局重构/.test(text)
  const clauses = text.split(/[，,。；;！？!?\n]|不过|而是|但(?:是)?/)
  const readOnly = clauses.some(c => /(?:不要|别|禁止|不能)(?:修改|改|动)(?:代码|文件)|先别动手/.test(c) ||
    (!negative.test(c) && /只读|只(?:给|讨论|分析|调研)/.test(c)))
  const testAuth = !readOnly && clauses.some(writesTests)
  const gates = {
    read_only: readOnly,
    ui_signoff: uiSignal,
    test_auth: testAuth,
    needs_issue: !readOnly && (testAuth || uiSignal || /改为|修改配置|新增页面|实现功能/.test(text)),
  }
  const { named, excluded } = findExplicitSkillInvocation(text, catalog)
  const interrupted = clauses.some(c => !negative.test(c) && /wait-what|等等|没听懂|太抽象|重讲一下|跳太快/.test(c))
  const direct = !interrupted && !uiSignal && (named?.skill !== 'workloom-test' || testAuth) ? named : undefined
  const bypass = !interrupted && !uiSignal && (named ? Boolean(direct) : directFix)
  return { interrupted, bypass, direct, excluded, gates }
}
