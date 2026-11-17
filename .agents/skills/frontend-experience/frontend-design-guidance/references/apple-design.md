# Apple design reference

Use this reference for the planned Touch direction: direct manipulation,
predictable spatial behavior, and fluid interruption. The upstream `apple-design`
file is a second-hand web interpretation, not Apple certification or project
product and engineering truth.

## Touch application

- Give visual press feedback on pointer-down while retaining click or submit
  semantics for business actions. Keep gesture-owned content 1:1 with the
  pointer, preserve the grab offset, and use pointer capture.
- Start gesture animation from the current presentation value and allow
  immediate redirection. Use a spring only for velocity, momentum, or reversal;
  a fixed transition is simpler for a predetermined state change.
- Carry release velocity into a momentum snap or dismissal, and use progressive
  boundary resistance only for an intentionally draggable interaction.
- Enter and exit through the same spatial relationship. Anchor popovers to their
  trigger; place sheets by the established relationship and center source-less
  modals.
- Keep one primary focus, restrained surfaces, and existing 66Cafe tokens.
  Translucency is optional hierarchy treatment, not a second theme system.

## Existing project constraints

- Start with Touch's [`principles.md`](../../../../../docs2/design/touch-console/01-design-language/principles.md),
  [`global-interaction-motion.md`](../../../../../docs2/design/touch-console/04-motion/global-interaction-motion.md),
  and [`mobile-shell.md`](../../../../../docs2/architecture/touch-console/structure/mobile-shell.md).
- For Touch, defer timing and properties to that maintained motion matrix. It
  is a Touch baseline only; Web pages need their own interaction frequency and
  product context. Upstream values are review inputs, not new timings.
- If a current rule conflicts with a user-approved Apple direction, record the
  affected design decision and implementation seam, then resolve it at that
  stage. Do not silently override the existing contract or freeze it against a
  later user decision.
- This guidance applies to Vue mobile web. It is not React Native advice; reuse
  Vue transitions, CSS, Pointer Events, and existing shared motion facilities.

## Accessibility

Honor reduced motion, reduced transparency, contrast, text scaling, keyboard
focus, and non-color status semantics. Under reduced motion, preserve immediate
feedback while removing movement, bounce, and large parallax. Validate fluidity
on real Touch hardware; static code and desktop emulation do not prove gesture
continuity. See [sources.md](sources.md) for official Apple references.
