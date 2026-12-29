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

type TestDirectoryPolicy = 'desktop_4a_only' | 'core_4b_candidate' | 'unspecified'
type TestBlockedReason = 'desktop_4a_only' | 'read_only' | null
type TestAuthRequirement =
  | 'none'
  | 'blocked_desktop_4a'
  | 'blocked_read_only'
  | 'requires_4b_file_operation_behavior_auth'

type TestPolicy = {
  intent: boolean
  directory: TestDirectoryPolicy
  route_workloom_test: boolean
  write_authorized: false
  blocked_reason: TestBlockedReason
  auth_requirement: TestAuthRequirement
}

const negative = /不准|不允许|不用|不要|不应|不能|不许|不想|不必|不需要|别|禁止|严禁|勿|未授权|没有授权|无权|跳过|暂缓|不写|不改|不补/
const writeVerb = '(?:编写|修改|补充|补全|补写|新增|添加|增加|更新|重写|完善|扩充|写|补(?![救偿丁])|改(?![用善进观])|加(?![快速强重载入]))'
const nonSuiteSuffix = '(?:环境|配置|数据|文档|说明|方案|计划|报告|日志|结果|目录|机器|主机|集群|节点|域名|地址|端口|账号|账户|密码|密钥|令牌|页面|界面|按钮|弹窗|人员|同学|团队|阶段|周期|流程|策略|覆盖率|指标|标准|运行|执行|速度|耗时|通过|失败|报错|挂了|超时|异常)'
const testNounCore = `(?:测试(?:用例|文件|套件|脚本)?(?!${nonSuiteSuffix})|单测(?:用例|文件)?(?!${nonSuiteSuffix})|\\.(?:test|spec)\\.[cm]?[jt]sx?|(?:unit|integration|regression|e2e)\\s+tests?)`
const testCaseWord = '用例(?!文档|说明|方案|计划|图|需求|列表)'
const testDomainCue = /测试|单测|vitest|playwright|断言|\.(?:test|spec)\./i
const writeDenial = new RegExp(`(?:没有(?:让你?|要求|授权|批准)|未(?:获)?(?:授权|批准)|无需|无须|先不|只(?:跑|运行|执行)|仅(?:跑|运行|执行)|(?:不|无|未|没|仅)(?!稳定|覆盖|通过|生效|可用|一致|响应|确定|匹配)).{0,10}${writeVerb}`, 'i')
const spanGuard = '(?:(?!(?:不准|不要|不能|别|勿|禁|跑|运行|执行|让|使|令|导致|引起|触发|通过|跑过|评审|审查|讨论|核对|核验))[^，,。；;！？!?\\n]){0,28}'
const nonWriteLead = /(?:评审|审查|检查|核对|核验|复核|查看|看看|确认|讨论|聊聊|分析|评估|解释|说明|排查|定位|跑|运行|执行)/
const sequentialTransition = /(?:完(?:之|以)?后|之后|以后|完后|再|并(?:且)?|同时|然后|顺便)/
const subordinateBeforeWrite = /(?:这次|本次|刚刚?|刚才|之前|此前|已(?:经)?|怎么|如何|要不要|是否|能否)\s*$/
const desktopTarget = /apps\/desktop|\bdesktop\b|桌面端|桌面|前端/i
const corePackageTarget = /apps\/server|packages\/(?:contracts|provider-core|[a-z0-9-]+)|\bscripts\b|\bserver\b|\bcontracts\b|provider-core|服务端|后端|核心包/i

function matchesTestWriteClause(clause: string, hasTestCue: boolean) {
  if (negative.test(clause) || writeDenial.test(clause)) return false
  const objectPattern = hasTestCue ? `(?:${testNounCore}|${testCaseWord})` : testNounCore
  const verbObjectRe = new RegExp(`(${writeVerb})(${spanGuard})(${objectPattern})`, 'gi')
  for (const match of clause.matchAll(verbObjectRe)) {
    const before = clause.slice(0, match.index)
    const span = match[2] ?? ''
    if (subordinateBeforeWrite.test(before) && /^(?:一下|一点)?的/.test(span)) continue
    if (/(?:怎么|如何|要不要|是否|能否)\s*$/.test(before)) continue
    if (nonWriteLead.test(before) && !sequentialTransition.test(before)) continue
    return true
  }
  const frontedRe = new RegExp(`(?:把|将|对)[^，,。；;！？!?\\n]{0,28}(${objectPattern})(?:(?!(?:跑|运行|执行|通过|失败|不|没|无|未|别))[^，,。；;！？!?\\n]){0,10}(${writeVerb})`, 'gi')
  for (const match of clause.matchAll(frontedRe)) {
    const before = clause.slice(0, match.index)
    if (nonWriteLead.test(before) && !sequentialTransition.test(before)) continue
    return true
  }
  return false
}

function resolveTestDirectory(clauses: string[], affirmativeClauses: string[]): TestDirectoryPolicy {
  if (affirmativeClauses.some(c => desktopTarget.test(c))) return 'desktop_4a_only'
  if (affirmativeClauses.some(c => corePackageTarget.test(c))) return 'core_4b_candidate'
  const contextClauses = clauses.filter(c => !negative.test(c))
  const hasDesktop = contextClauses.some(c => desktopTarget.test(c))
  const hasCore = contextClauses.some(c => corePackageTarget.test(c))
  if (hasDesktop && !hasCore) return 'desktop_4a_only'
  if (hasCore && !hasDesktop) return 'core_4b_candidate'
  if (!affirmativeClauses.length) {
    const anyDesktop = clauses.some(c => desktopTarget.test(c))
    const anyCore = clauses.some(c => corePackageTarget.test(c))
    if (anyDesktop && !anyCore) return 'desktop_4a_only'
    if (anyCore && !anyDesktop) return 'core_4b_candidate'
  }
  return 'unspecified'
}

export function buildTestPolicy(intent: boolean, directory: TestDirectoryPolicy, readOnly: boolean): TestPolicy {
  const blockedReason: TestBlockedReason = !intent
    ? null
    : readOnly
      ? 'read_only'
      : directory === 'desktop_4a_only'
        ? 'desktop_4a_only'
        : null
  const routeWorkloomTest = intent && blockedReason === null
  const authRequirement: TestAuthRequirement = blockedReason === 'desktop_4a_only'
    ? 'blocked_desktop_4a'
    : blockedReason === 'read_only'
      ? 'blocked_read_only'
      : routeWorkloomTest
        ? 'requires_4b_file_operation_behavior_auth'
        : 'none'
  return {
    intent,
    directory,
    route_workloom_test: routeWorkloomTest,
    write_authorized: false,
    blocked_reason: blockedReason,
    auth_requirement: authRequirement,
  }
}

export function classifySkillRequest(text: string, catalog: ReturnType<typeof loadSkillInvocations>, directFix = false) {
  const uiSignal = /(?:新建|新增|添加|加|设计|重做|重构).{0,8}(?:页面|面板|弹窗|布局)|布局重构/.test(text)
  const clauses = text.split(/[，,。；;！？!?\n]|不过|而是|但(?:是)?/)
  const readOnly = clauses.some(c => /(?:不要|别|禁止|不能)(?:修改|改|动)(?:任何)?(?:代码|文件)|先别动手/.test(c) ||
    (!negative.test(c) && /只读|只(?:给|讨论|分析|调研)/.test(c)))
  const hasTestCue = testDomainCue.test(text)
  const affirmativeTestClauses = clauses.filter(c => matchesTestWriteClause(c, hasTestCue))
  const directory = resolveTestDirectory(clauses, affirmativeTestClauses)
  const testPolicy = buildTestPolicy(affirmativeTestClauses.length > 0, directory, readOnly)
  const testAuth = testPolicy.route_workloom_test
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
  return { interrupted, bypass, direct, excluded, gates, test_policy: testPolicy }
}
