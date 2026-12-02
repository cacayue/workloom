import { expect, it } from 'vitest'
import {
  deriveOfflineSlotStatus,
  deriveSlotStatus,
  isVerifiedStatus,
  resolveActiveStageCode,
} from '../sync-progress.mts'

const closedRemote = (...issueNumbers: number[]) => ({
  expMiles: [],
  open: [],
  issueMap: new Map(
    issueNumbers.map(number => [number, { number, state: 'CLOSED', labels: [] }]),
  ),
})

it('accepts only verified and verified-* statuses as valid verification evidence', () => {
  expect(isVerifiedStatus('verified')).toBe(true)
  expect(isVerifiedStatus('verified-l2-and-browser')).toBe(true)
  expect(isVerifiedStatus('unit-only')).toBe(false)
  expect(isVerifiedStatus('pending')).toBe(false)
  expect(isVerifiedStatus('pending-e2e')).toBe(false)
  expect(isVerifiedStatus('verified-')).toBe(false)
  expect(isVerifiedStatus('')).toBe(false)
  expect(isVerifiedStatus(undefined)).toBe(false)
})

it('never marks an archived unit-only or unverified plan as verified in online or offline mode', () => {
  const slot = { id: 'm1.1-runtime-host', milestone: 'M1.1', issues: [5] }
  const unitOnlyPlan = [{ issue: 5, code_status: 'merged', verify_status: 'unit-only' }]
  const missingVerifyPlan = [{ issue: 5, code_status: 'merged' }]
  const mixedPlans = [
    { issue: 5, code_status: 'merged', verify_status: 'verified' },
    { issue: 5, code_status: 'merged', verify_status: 'unit-only' },
  ]

  expect(deriveOfflineSlotStatus(slot, [], unitOnlyPlan)).toBe('pending-verify')
  expect(deriveSlotStatus(slot, closedRemote(5), [], unitOnlyPlan)).toBe('pending-verify')

  expect(deriveOfflineSlotStatus(slot, [], missingVerifyPlan)).toBe('pending-verify')
  expect(deriveSlotStatus(slot, closedRemote(5), [], missingVerifyPlan)).toBe('pending-verify')

  expect(deriveOfflineSlotStatus(slot, [], mixedPlans)).toBe('pending-verify')
  expect(deriveSlotStatus(slot, closedRemote(5), [], mixedPlans)).toBe('pending-verify')

  // Online all-closed issues with no archived plan must also stay pending-verify rather than auto-verified.
  expect(deriveSlotStatus(slot, closedRemote(5), [], [])).toBe('pending-verify')
})

it('marks a slot verified only when all linked plans carry valid verified markers and no active plans remain', () => {
  const slot = { id: 'm1.3-nav', milestone: 'M1.3', issues: [87] }
  const verifiedArchived = [
    { issue: 87, code_status: 'merged', verify_status: 'verified-l2-and-browser' },
  ]

  expect(deriveOfflineSlotStatus(slot, [], verifiedArchived)).toBe('verified')
  expect(deriveSlotStatus(slot, closedRemote(87), [], verifiedArchived)).toBe('verified')

  // Active plan still blocks verified even if issue is closed or an archived plan exists.
  const stillActive = [{ issue: 87, code_status: 'merged', verify_status: 'verified' }]
  expect(deriveOfflineSlotStatus(slot, stillActive, verifiedArchived)).toBe('pending-verify')
  expect(deriveSlotStatus(slot, closedRemote(87), stillActive, verifiedArchived)).toBe(
    'pending-verify',
  )
})

it('blocks stage advancement when an archived unit-only slot stays pending-verify', () => {
  const slot = { id: 'm1.1-runtime-host', milestone: 'M1.1', issues: [5] }
  const nextSlot = { id: 'm1.2-workspace-slots', milestone: 'M1.2', issues: [55] }
  const archivedPlans = [
    { issue: 5, code_status: 'merged', verify_status: 'unit-only' },
    { issue: 55, code_status: 'merged', verify_status: 'verified' },
  ]
  const remote = closedRemote(5, 55)
  const enriched = [slot, nextSlot].map(s => ({
    ...s,
    status: deriveSlotStatus(s, remote, [], archivedPlans),
  }))

  expect(enriched[0]?.status).toBe('pending-verify')
  expect(enriched[1]?.status).toBe('verified')
  expect(resolveActiveStageCode(enriched, remote)).toBe('M1.1')
})
