import { report } from '../lib/report.mts'
export { read } from '../lib/inputs.mts'
const guides = {
  'workspace-catalog-deps': ['C1', 'C3'],
  'monorepo-package-exports': ['C2', 'C4', 'C8'],
  'package-dag-and-ssot': ['C5', 'C7', 'C11', 'C22', 'C25'],
  'typescript-erasable-esm': ['C6', 'C20', 'C23', 'C24'],
  'deterministic-tests': ['C9'],
  'test-organization-and-testkits': ['C10'],
  'protocol-contract-boundaries': ['C12'],
  'desktop-ui-primitives-and-overrides': ['C13'],
  'desktop-accessibility': ['C14'],
  'desktop-design-tokens-and-stories': ['C15', 'C16', 'C17', 'C18', 'C19'],
  'branch-and-fast-verify': ['C21', 'PLAN'],
  'truth-sync-and-adr-hygiene': ['DOC-ADR', 'DOC-LINK', 'DOC-STALE-ARCH'],
}
const guidance = Object.fromEntries(Object.entries(guides).flatMap(([guide,codes]) => codes.map(code => [code,guide])))
export function fail(dir: string, code: string, fix: string, guide = guidance[code]) {
  report('error', dir, code, fix, '— pnpm guidance retrieve', guide)
}
