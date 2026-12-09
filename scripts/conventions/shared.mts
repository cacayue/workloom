import { readFileSync } from 'node:fs'
export const read = (p: string) => readFileSync(p, 'utf8')
export function fail(dir: string, code: string, fix: string, guide: string) {
  console.error(dir, code, fix, '— pnpm guidance retrieve', guide)
  process.exitCode = 1
}
