# Animation reference

Use this reference when implementing or proposing Web and Touch motion. It
adapts upstream `animate` guidance to Vue and existing motion rules; it is a
decision aid, not a new gate or a reason to install a library.

## Choose motion

- First ask whether the action is frequent and name one purpose: feedback,
  spatial continuity, state indication, or preventing an abrupt change.
- Keyboard and high-frequency actions normally stay immediate. Occasional
  sheets, dialogs, and result feedback may use a short transition.
- Use CSS transition for controlled state changes; use `@starting-style` only
  where the browser matrix permits it (or use the established fallback); use
  WAAPI for programmatic control and springs for interruptible gestures.
- Reuse Vue `<Transition>`, existing CSS variables, and shared effects before
  considering Motion or another dependency.

## Properties and physicality

- Prefer `transform` and `opacity`; use color or border changes as immediate
  feedback. Do not animate `height`, `width`, `top`, `left`, `margin`, or
  `padding` for a Touch panel or expansion.
- Never enter from `scale(0)`. Use a restrained scale with opacity when it
  communicates materializing or spatial change.
- Anchor a popover, dropdown, or tooltip to its trigger; place a sheet by the
  established design relationship. Center source-less modal content.
- Transitions are easier to interrupt than restarting keyframes. Gesture motion
  must begin at the current presentation value and must not block input, focus,
  scroll, or Escape.

## Project timing and accessibility

For Touch, use the maintained timing and property matrix in
[`global-interaction-motion.md`](../../../../../docs2/design/touch-console/04-motion/global-interaction-motion.md);
Use the specific interaction row when it refines a general tier; do not infer
that every sheet shares one duration. Do not apply Touch values to general Web pages. Upstream ranges are
experience, not permission to invent another project-wide scale.
Honor `prefers-reduced-motion`: remove displacement, bounce, fly-in, and looping
motion while retaining immediate color, border, text, and short comprehension
feedback. Gate hover motion for fine pointers. Keep status and business result
semantics in text or `aria-live`, never in animation completion.

For a known component recipe, read only the matching upstream `RECIPES.md` entry
through [sources.md](sources.md). Verify static properties and token use first,
then runtime behavior and real-device gesture feel as separate evidence.
