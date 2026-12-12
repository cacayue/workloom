import { checkPackages } from './conventions/packages-and-arch.mts'
import { checkDocs } from './conventions/docs-and-plans.mts'
export function checkConventions() { checkPackages(); checkDocs() }
if (import.meta.main) checkConventions()
