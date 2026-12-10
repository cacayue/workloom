import { report } from '../lib/report.mts'
export { read } from '../lib/inputs.mts'
const guidance:Record<string,string> = {
  "C1": 'workspace-catalog-deps',
  "C2": 'monorepo-package-exports',
  "C3": 'workspace-catalog-deps',
  "C4": 'monorepo-package-exports',
  "C5": 'package-dag-and-ssot',
  "C6": 'typescript-erasable-esm',
  "C7": 'package-dag-and-ssot',
  "C8": 'monorepo-package-exports',
  "C9": 'deterministic-tests',
  "C10": 'test-organization-and-testkits',
  "C11": 'package-dag-and-ssot',
  "C12": 'protocol-contract-boundaries',
  "C13": 'desktop-ui-primitives-and-overrides',
  "C14": 'desktop-accessibility',
  "C15": 'desktop-design-tokens-and-stories',
  "C16": 'desktop-design-tokens-and-stories',
  "C17": 'desktop-design-tokens-and-stories',
  "C19": 'desktop-design-tokens-and-stories',
  "C20": 'typescript-erasable-esm',
  "C21": 'branch-and-fast-verify',
  "C22": 'package-dag-and-ssot',
  "C23": 'typescript-erasable-esm',
  "C24": 'typescript-erasable-esm',
  "C25": 'package-dag-and-ssot',
  "DOC-ADR": 'truth-sync-and-adr-hygiene',
  "DOC-LINK": 'truth-sync-and-adr-hygiene',
  "DOC-STALE-ARCH": 'truth-sync-and-adr-hygiene',
  "PLAN": 'branch-and-fast-verify',
}
export function fail(dir: string, code: string, fix: string, guide = guidance[code]) {
  report('error', dir, code, fix, '— pnpm guidance retrieve', guide)
}
