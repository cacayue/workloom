# Design engineering reference

Use this reference for Web and Touch interface details where a small interaction
choice affects perceived quality. It is an adaptation of Emil Kowalski's design
engineering material, not a replacement for the repository design contract.

## Decision order

- Establish the user goal, frequency, and purpose before adding polish.
- Remove motion that does not provide feedback, spatial continuity, state
  understanding, or a less abrupt change.
- Give press feedback at pointer-down and keep frequent actions immediate.
- Keep a control's visual state, focus state, text, and accessible name aligned.
- Prefer the smallest existing component and token that expresses the decision.

## Project application

- Read [`DESIGN.md`](../../../../../DESIGN.md) and frontend standards before
  choosing colors, type, surfaces, or a new interaction pattern.
- Use semantic tokens and existing Vben, Ant Design Vue, Tailwind, and shared
  effects components. Do not add raw brand colors or an app-local theme.
- Keep Touch's one-focus, sparse-card, 44px target, and no-layout-shift rules
  from [`principles.md`](../../../../../docs2/design/touch-console/01-design-language/principles.md).
- For popovers, sheets, and menus, preserve the relationship to their trigger;
  a centered origin is for an actually centered modal.
- Use `:active` for touch feedback and gate hover-only decoration with
  `(hover: hover) and (pointer: fine)`.
- Do not use `scale(0)` for entry. Prefer a small transform with opacity when
  motion has a clear purpose.
- Treat copy, business state, permissions, and API facts as product truth;
  visual polish cannot replace a loading, error, empty, or disabled state.

## Handoff

Record a concrete file or component location for a suggested change. Keep static
source findings, managed-runtime findings, and real-device observations as
separate evidence. Route motion-specific decisions to [animation.md](animation.md),
Touch fluidity to [apple-design.md](apple-design.md), and mobile browser issues
to [mobile-native.md](mobile-native.md). Do not turn a reference heuristic into
a new project gate without an approved repository rule.
