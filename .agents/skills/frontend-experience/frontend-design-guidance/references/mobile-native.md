# Mobile web reference

Use this reference for mobile-browser behavior in Touch. It targets Vue mobile
Web and PWA surfaces; it does not describe React Native and it does not replace
the Touch shell or runtime entrypoints.

## Capability-first rules

- Gate hover decoration with `(hover: hover) and (pointer: fine)`; keep press
  feedback available to coarse pointers through `:active`.
- Do not disable zoom with `user-scalable=no` or `maximum-scale`. Prevent input
  zoom by using a readable coarse-pointer input size and preserve text scaling.
- Use `touch-action` to declare the gesture owner. Prefer native scrolling and
  scroll snap before a custom gesture; do not use non-passive `touchmove` to
  suppress normal scrolling.
- Apply `user-select: none` only to controls, tabs, handles, and other gesture
  surfaces. Product text, error messages, order numbers, and prices stay
  selectable.
- Treat `dvh`/`svh`, overscroll, keyboard resize, and safe areas as behavior
  decisions, not universal global declarations.

## Touch project mapping

- Read [`responsive.md`](../../../../../docs2/design/touch-console/07-implementation/responsive.md)
  and [`mobile-shell.md`](../../../../../docs2/architecture/touch-console/structure/mobile-shell.md)
  before changing viewport, fixed bars, or scrolling.
- Reuse `--safe-top`, `--safe-bottom`, and `--ordering-tabbar-h` from the shell;
  do not hardcode `env(safe-area-inset-*)` in a page or duplicate offset math.
- Keep Touch's `max-w-[430px]` centered model and test the documented narrow
  viewports before proposing a wider responsive layout.
- Keep buttons and icon controls at least 44px, with primary CTAs at the
  project's 48px height. Preserve semantic HTML, focus-visible, and labels.
- Keep the current Vben, Ant Design Vue, Tailwind, and VueUse capabilities. Add
  no device-detection hook or mobile library for a CSS/platform capability.

## Evidence boundary

Static review can confirm declarations, token use, and focus semantics. Managed
runtime checks can confirm the resolved service and viewport behavior. Sticky
hover, browser chrome, software keyboard, safe-area clipping, rubber-banding,
and gesture feel require real hardware; record that evidence separately. Follow
the repository runtime and browser workflow rather than starting a server by an
invented URL or port. See [sources.md](sources.md) for the upstream mapping.
