# Animation review reference

Use this reference only for a motion-focused review. It adapts the upstream
`review-animations` posture to the current Vue/Touch repository. It is not a
general code review and its heuristics do not create an automatic project gate.

## Review questions

- Does each motion have a clear purpose and a frequency appropriate to the
  action? Remove decoration from keyboard and repeated workflows first.
- Are entering and exiting paths spatially coherent, and do trigger-anchored
  surfaces use an appropriate origin?
- Are the animated properties compositor-friendly, with no accidental layout
  work or parent variable that forces broad recalculation?
- Can rapid state changes and gesture-driven movement be interrupted from the
  current presentation value? Does a release hand off velocity when momentum is
  intentional?
- Are hover effects capability-gated, reduced motion supported, and state
  meaning also available through text, focus, or ARIA?
- Does the motion fit the calm, operational 66Cafe product and Touch's one
  primary focus rather than competing with the task?

## Findings and decision

Use the owning rd-harness stage's result format. Each observation should name
the location, observed behavior, basis, suggested action, user impact, and
evidence layer. Prioritize by actual user impact; accessibility, blocked input,
and business-state confusion may outrank visual polish. Use the Touch baseline
in [`global-interaction-motion.md`](../../../../../docs2/design/touch-console/04-motion/global-interaction-motion.md)
when a value is needed, and do not apply Touch values mechanically to general
Web pages or copy a number merely because it appears upstream.

A source review can confirm code-level risks, but it cannot prove gesture feel,
dropped frames, safe-area interaction, or focus behavior on hardware. Keep
`STATIC`, `RUNTIME`, and `DEVICE/MANUAL` evidence distinct, and leave
unresolved observations explicit rather than treating missing evidence as
approval.

When the request is implementation, return the finding and the smallest
authorized change to the owning component. Do not silently rewrite unrelated
animations, add a dependency, or turn this review into a new audit directory.
