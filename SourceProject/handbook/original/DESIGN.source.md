# DESIGN.md

> This file is the AI-readable product design reference for `src/web/**` (`source_of_truth: false`).
> It connects visual rules, Surface guidance and local engineering evidence.
> Engineering truth still lives in:
> - `docs2/handbook/standards/frontend-standards.md`
> - `src/web/packages/@core/base/design/**`
> - `src/web/packages/effects/hooks/src/use-design-tokens.ts`
>
> Do not confuse this file with `openspec/changes/*/design.md`.
> OpenSpec `design.md` files describe change design and implementation decisions.
> This `DESIGN.md` describes the product's visual system.

### Scope & Reading Order

Read this reference → the applicable [Shared design rules](https://github.com/66cafe/66cafe_development/blob/main/design/DESIGN.md) and Surface → the approved feature design → the current component owner and [frontend engineering standards](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/frontend-standards.md). Design requirements describe the target; source and runtime evidence establish actual support.

| Surface | Canonical source | Product emphasis |
|---|---|---|
| Backoffice | [Backoffice](https://github.com/66cafe/66cafe_development/blob/main/design/surfaces/backoffice.md) | Vben shell, dense CRUD/Tree/Form/Detail workspaces, Manrope / Sora / IBM Plex Mono |
| Touch | [Touch](https://github.com/66cafe/66cafe_development/blob/main/design/surfaces/touch.md) and [local mobile guidance](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/design/touch-console/README.md) | Mobile ordering, Hanken Grotesk body / Manrope headings and amounts, safe areas and touch targets |
| Cockpit | [Cockpit](https://github.com/66cafe/66cafe_development/blob/main/design/surfaces/cockpit.md) | Analytical workspace, query snapshots, KPI/trend/matrix and readable data states |

Surface (`Backoffice / Touch / Cockpit`) selects the design context. Page Profile (`GENERAL / ANALYTICAL / CRUD`) selects the existing page delivery path; these are independent dimensions. Shared rules remain in the management repository; this reference holds product mapping and concise guidance.

## 1. Visual Theme & Atmosphere

- Product type: branded operations console and business workspace for 66Cafe.
- Current implementation includes a light workspace shell, maroon primary actions, neutral surfaces, `.dark` tokens, and partial 66Cafe brand cues; token availability does not establish every component's dark-mode readiness.
- Core mood:
  - currently shipped: restrained, operational, premium-leaning, low-noise
  - brand direction: warm, crafted, hospitality-influenced, more distinctive than generic admin
- Design philosophy:
  - Not a generic enterprise dashboard.
  - Not a neon AI product.
  - Not a pure-white SaaS admin as the final direction.
  - The shipped code today still uses light neutral work surfaces by default, with brand emphasis applied through primary color, typography, shell assets, and theme preferences rather than a full burgundy shell.
- Visual identity:
  - The current implementation uses maroon as the primary brand action color.
  - Gold, burgundy, and coffee-brown are brand references and design intent, not current default page backgrounds.
  - Rounded geometry softens the interface without making it playful or toy-like.
  - Typography already improves the default web-app feel through `Manrope`, `Sora`, and `IBM Plex Mono`.
- Memorable effect:
  - Users should feel a branded workspace rather than a stock admin template.
  - Today that brand signal comes from controlled maroon accents, typography, logo treatment, spacing, and theme presets more than from fully custom shell surfaces.

## 2. Color Palette & Roles

### Brand Reference Palette

These are 66Cafe brand references. They are valid design inputs and preset references, but they are not direct permission to hardcode raw hex values in page code.

| Role | Hex | HSL |
|---|---|---|
| Gold 500 | `#D4A76A` | `34.53 55.21% 62.35%` |
| Gold 600 | `#C2975A` | `35.19 46.02% 55.69%` |
| Gold 700 | `#967341` | `35.29 39.53% 42.16%` |
| Maroon 900 | `#290000` | `0 100% 8.04%` |
| Maroon 800 | `#3D0A0B` | `358.82 71.83% 13.92%` |
| Maroon 700 | `#482312` | `18.89 60% 17.65%` |

### CSS Default Semantic Tokens

These values come from `design-tokens/default.css`. Preferences, user settings, dark mode and Surface scope can override them; they are not the final computed values of every application (see §10).

| Semantic role | Token | CSS default value | Usage |
|---|---|---|---|
| Brand primary | `--primary` | `0 69.4% 35.88%` | primary actions, active states, focus and brand emphasis |
| Primary foreground | `--primary-foreground` | `0 0% 98%` | text/icons on primary surfaces |
| Background | `--background` | `220 17.65% 96.67%` | app canvas |
| Background deep | `--background-deep` | `220 17.65% 96.67%` | workspace deep background |
| Foreground | `--foreground` | `215 27.91% 16.86%` | main text |
| Card | `--card` | `0 0% 100%` | cards and elevated content surfaces |
| Card foreground | `--card-foreground` | `215 27.91% 16.86%` | text on cards |
| Popover | `--popover` | `0 0% 100%` | popovers and elevated overlays |
| Border | `--border` | `217.5 21.05% 92.55%` | default borders |
| Input | `--input` | `217.5 21.05% 92.55%` | input border |
| Ring | `--ring` | `0 69.4% 35.88%` | focus ring |
| Success | `--success` | `156 64% 28%` | success feedback, readable status text |
| Warning | `--warning` | `32 90% 32%` | warning feedback, readable status text |
| Destructive | `--destructive` | `359.33 75% 48%` | destructive feedback, readable error text |
| Radius | `--radius` | `0.625rem` | base border radius |

### Dark CSS Defaults

| Semantic role | Token | Dark CSS value |
|---|---|---|
| Background | `--background` | `220 14.29% 11%` |
| Background deep | `--background-deep` | `220 18% 8%` |
| Foreground | `--foreground` | `210 20% 95%` |
| Card | `--card` | `220 14.29% 13.73%` |
| Popover | `--popover` | `220 13% 15%` |
| Border | `--border` | `220 12% 20%` |
| Overlay | `--overlay` | `220 33.33% 7.06% / 56%` |

### Additional Token Families Already Shipped

These are also part of the current design system and may be consumed directly.

| Family | Tokens |
|---|---|
| Typography | `--font-family`, `--font-family-heading`, `--font-family-mono` |
| Surface | `--surface-soft`, `--surface-strong`, `--line-strong` |
| Accent | `--accent`, `--accent-hover`, `--accent-dark`, `--accent-darker`, `--accent-lighter` |
| Input detail | `--input-background`, `--input-placeholder` |
| Overlay | `--overlay`, `--overlay-content` |
| Shell | `--sidebar`, `--sidebar-deep`, `--header` |
| Radius scale | `--radius-xl`, `--radius-lg`, `--radius-md`, `--radius-sm` |
| Shadow | `--shadow-surface`, `--shadow-soft`, `--shadow-sm` |
| Layout | `--sidebar-width`, `--sidebar-collapsed-width`, `--topbar-height`, `--content-width` |

### Builtin Theme Presets That Already Exist

The repo already exposes built-in theme presets through the preferences layer.

Important distinction:

- built-in preset metadata exists in `src/web/packages/@core/preferences/src/constants.ts`
- the current design token CSS ships selectors for `default`, `violet`, `pink`, `rose`, `sky-blue`, `deep-blue`, `green`, `deep-green`, `orange`, `yellow`, `zinc`, `neutral`, and `slate`
- `66cafe` already exists as a builtin theme choice in preferences, but there is no dedicated shipped `[data-theme='66cafe']` token selector in `design-tokens/*.css` today

This means:

- `66cafe` is a real runtime concept
- but it is currently realized mainly through preference defaults, primary/background values, and branding assets rather than a full standalone token preset block in CSS

### Color Usage Rules

- Gold is an accent, not a background default.
- Burgundy and coffee-brown are valid brand references for atmosphere, shell identity, premium panels, and carefully bounded surfaces.
- Do not describe burgundy shell surfaces as already shipped unless the token CSS actually implements them.
- Main work surfaces must preserve readability over emotional color.
- Do not hardcode `#D4A76A`, `#290000`, or similar values in pages or local component styles.
- If a new brand color is needed, map it into semantic tokens first.
- Use primary for brand actions and links, `--ring` for focus, and the existing success/warning/destructive roles for outcomes and risk. Category colors identify series or groups; they do not redefine business status.
- Derive hover/active/selected styling from existing tokens or the theme algorithm already used by the component. Hover and press are temporary; selected/current persists with application state.
- Express status with readable text or an appropriate icon/shape as well as color. Check actual foreground/background combinations in light, dark and local themes; a token name does not prove contrast.
- Use background for the canvas, card for content containers, popover for floating content and overlay for the mask. Preserve these meanings for focus, selection, disabled and error states in both themes.

## 3. Typography Rules

### Fonts

- Primary sans: `Manrope`
- Heading/display: `Sora`
- Monospace: `IBM Plex Mono`

### Typography Hierarchy

| Level | Recommended family | Character |
|---|---|---|
| Page titles | `Sora` | distinctive, composed, premium |
| Section headings | `Sora` or `Manrope` semibold | crisp and structural |
| Body text | `Manrope` | readable, calm, modern |
| Tables and forms | `Manrope` | efficient and neutral |
| Help and secondary text | `Manrope` | subordinate but readable; preserve useful labels and units |
| IDs, code, evidence, runtime data | `IBM Plex Mono` | technical, precise |

### Typography Rules

- Use `Sora` sparingly and intentionally for identity-bearing headings.
- Use `Manrope` for most product UI, including dense CRUD and settings pages.
- Use `IBM Plex Mono` only when the content is operational, technical, or evidence-like.
- Avoid over-tight typography.
- The shipped font stack still includes system fallbacks for resilience; the visual identity comes from the leading font variables, not from removing all fallback fonts.
- Text should read as refined and deliberate, not loud or hyper-styled.
- Touch uses its [Surface typography](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/design/touch-console/01-design-language/DESIGN.md): Hanken Grotesk for body, Manrope for headings/amounts and IBM Plex Mono for technical identifiers. Preserve Chinese and system fallback stacks.

### Data Typography

- Align comparable numeric columns consistently, normally to the end; use `tabular-nums` where the active font supports it. Keep numeric widths stable during refresh without clipping longer values.
- Preserve business precision, rounding, currency, units, signs, statistical scope, timezone and update time. Typography does not change formatting or calculation rules.
- Distinguish zero, missing, unavailable, partial and stale values. Keep status text and data meaning consistent with the [analytical page standard](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/frontend-analytics-page-governance.md).
- Check Chinese long names, long IDs, negative amounts and large values. Truncation must retain a way to read the full value through existing detail or expansion behavior; essential amounts and action meanings cannot live only in hover tooltips.
- Key chart/KPI information needs readable text or an equivalent data representation. Reuse existing summaries, tables or details without duplicating every visualization.

## 4. Component Stylings

### Buttons

- Primary buttons:
  - use `--primary`
  - must feel premium, not candy-colored
  - hover should slightly brighten or lift, not explode with glow
- Secondary buttons:
  - should sit quietly on the page and let primary actions lead
- Destructive buttons:
  - must clearly signal risk without overwhelming the interface
- Target size:
  - interactive height should generally be at least `44px`
  - Touch preserves a `44×44 CSS px` hit area and a `48px` minimum main CTA; the [home primary entry](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/design/touch-console/05-patterns/page-templates/home-page.md) separately requires at least `56px`
  - Backoffice compact controls follow the actual component and [Surface density](https://github.com/66cafe/66cafe_development/blob/main/design/surfaces/backoffice.md); record visual height, hit area and spacing separately when they differ from the general principle. The external Ant Design `32px` default is not a project-wide size
  - Current examples include shared [Button variants](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/src/web/packages/@core/ui-kit/shadcn-ui/src/ui/button/button.ts) with `h-8/h-9/h-10`. These are source facts, not proof that every hit area meets the design target

### Interaction States

Define the applicable default, hover, active (pressed), selected, focus, disabled, loading and error presentation for each control. Keep persistent selection distinct from press feedback. Disabled/loading affects only the relevant actions; business state and permissions determine whether an action is allowed. Loading completion or animation completion is not evidence of business success.

### Corner Radius

Use the existing control, card and overlay styles in their theme scope. CSS `--radius: 0.625rem`, shared preference `radius: 0.5` and Backoffice override `radius: 0.625` belong to different layers. Component variants and local Surface variables determine the final result; §10 records that chain. Do not replace these with the external `6px` default.

### Cards and Panels

- Cards use `--card` and `--card-foreground`.
- Prefer soft contrast, precise borders, and measured shadow.
- Large panels should feel architectural and calm.
- Avoid glassmorphism, excessive blur, or generic frosted-card aesthetics.

### Inputs and Forms

- Inputs, selects, textareas, and form containers should consume shared tokens.
- Focus uses `--ring` or `--primary`.
- Validation and help states should be legible and aligned, never visually noisy.
- Forms should feel composed and professional, not overly playful.

### Tables

- Tables are core product surfaces and should be treated as first-class UI.
- Query bar, table, and pagination must feel like a continuous workspace rhythm.
- Hover, selection, row actions, and dangerous actions must have clearly different visual semantics.
- Density is acceptable; visual clutter is not.

### Sidebar and Header

- Sidebar and header should be treated as branded shell surfaces, not default framework navigation blocks.
- Active state should rely on rhythm, weight, restrained highlight, and controlled accent use.
- Header and sidebar should feel like one system.
- Collapsed state must still preserve brand quality and wayfinding clarity.
- Current shipped defaults are still light surfaces in light mode and dark surfaces in dark mode; stronger 66Cafe shell treatment should not be implied unless code lands it.

### Modal and Overlay Surfaces

- Modals and popovers should feel elevated but not detached from the shell language.
- Overlays should use controlled darkness and avoid theatrical blur or overdone shadow stacks.
- Elevated surfaces should preserve readability over mood.

## 5. Layout Principles

- Default page rhythm:
  - hero / page intro
  - filters / form band
  - main content card or table
  - footer / pagination / summary / batch actions
- Prefer existing workspace archetypes; do not invent a fourth layout language casually.
- Use generous but controlled whitespace.
- Asymmetry is acceptable when intentional, but data-heavy pages still need crisp alignment.
- Shell-level layout should feel premium and spacious.
- Page-level composition should be clear before it becomes expressive.
- Use List CRUD, Tree/workbench, Form/Detail or Analytical Workspace according to the task. Ant Design guidance refines components inside these patterns; it does not change navigation, query snapshots or business information structure.
- Make headings, named regions and form groups follow the task's reading order. Keep visual, DOM and keyboard focus order consistent as the layout changes.

### Shared Shell Contract

These are canonical current workspace shell values:

- sidebar width: `264px`
- sidebar collapsed width: `88px`
- topbar height: `72px`
- content compact width: `2240px`
- shell structural switch: `<=980px`

## 6. Depth & Elevation

- Depth should come from:
  - background layering
  - border contrast
  - restrained shadow
  - spacing hierarchy
- Prefer subtle shadows like `--shadow-surface`, `--shadow-soft`, and `--shadow-sm`.
- Avoid dramatic floating cards unless the surface truly needs elevation.
- Premium feeling comes from control and restraint, not stacked effects.
- Shell, panel, and overlay depth must read as one coherent system.
- Elevation does not determine modality. Identify modal and non-modal overlays separately and use the applicable Surface interaction rules; a floating panel is not automatically a focus trap.

### Motion & Performance

- Backoffice distinguishes immediate control feedback, component transitions and surface changes. Reuse the owning component's duration/easing; external `100/200/300ms` values are references, not overrides. The shared Button and order quick filters linked in §4 use `transition-colors` without their own duration token; no unified duration follows from those declarations.
- Touch retains Feedback / Context / Navigation / Result through its [interaction matrix](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/design/touch-console/04-motion/global-interaction-motion.md): `P100`, `C200`, `N220`, `R280`. Sheet entry/exit and Reduce Motion follow that matrix's specific rules, including `S+220` / `S-200`.
- Prefer `transform` and `opacity` for motion and visibility where they express the intent. Specify animated properties; avoid `transition: all` capturing unintended layout changes. These properties alone do not prove smooth rendering.
- Batch layout reads before writes; avoid alternating measurement and mutation each frame. Bound large blur/filter/shadow effects, persistent repainting and layer count.
- Apply `will-change` locally and temporarily when needed; pause decorative animation when hidden or offscreen.
- Interrupt or coalesce effects during repeated input. Animation must not block input, focus, scrolling or Escape. Under Reduce Motion, state and available operations remain understandable through text and immediate feedback.
- Diagnose observed issues with existing browser performance tools. No new benchmark, score, dependency or gate is implied.

## 7. Do's and Don'ts

### Do

- Use semantic tokens instead of raw values.
- Preserve the feeling of a branded, operational workspace.
- Make the shell memorable but not noisy.
- Use rounded geometry, precise spacing, and warm restraint.
- Let typography and surface design carry sophistication.
- Keep the UI implementable inside the current Vben + Tailwind + AntDV stack.
- Distinguish clearly between shipped implementation, runtime preset capability, and future brand direction.

### Don't

- Do not use generic AI-SaaS purple gradients.
- Do not revert pages into default Vben or AntDV aesthetics.
- Do not treat `openspec/changes/*/design.md` as the design contract for page visuals.
- Do not hardcode brand hex values in page code.
- Do not create app-local theme systems or second dark-mode mechanisms.
- Do not use excessive glow, blur, or ornamental gradients to fake polish.

## 8. Responsive Behavior

Touch (`src/web/apps/touch-console`) uses a dedicated mobile purchase experience described in [Touch design rules](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/design/touch-console/README.md). It consumes the shared `--touch-*` colors and font families; its mobile shell maps legacy semantic classes to these roles. Touch uses a centered container up to 430 CSS px, including on desktop viewports. Its accessibility and interaction direction follows Apple principles, adapted to mobile Web and the existing Vue / Ant Design Vue / Vben stack. Workspace sidebar breakpoints below apply to general Web consoles. Global brand, shared-token ownership, and engineering constraints continue to apply to Touch.

- The interface must work on desktop and mobile.
- `<=980px` is the shell structural contraction point.
- `<=720px` page-level compacting should be deliberate and content-aware.
- Touch targets should remain usable.
- Do not preserve desktop spacing blindly on narrow layouts.
- When collapsing layout, preserve clarity first, ornament second.
- Sidebar, filters, table actions, and modals must remain operable without layout confusion.
- The shared-shell and page thresholds above do not replace Surface breakpoints. Touch retains its [mobile frame, safe-area and keyboard rules](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/design/touch-console/07-implementation/responsive.md).
- Keep critical fields, permission explanations and actions reachable on narrow screens and with enlarged text. Avoid fixed-height text clipping and unintended whole-page horizontal overflow.
- Tables and matrices may retain a bounded horizontal scroll area with readable headers and relationships. Use an existing card mode only when it preserves that meaning.
- Account for soft keyboards, safe areas and actual fixed-header/footer heights so content and focused controls remain reachable. Preserve DOM, visual and focus order when rearranging filters or actions.
- Reuse the Surface's representative viewports and check near its breakpoints with long content and text enlargement; this does not introduce a common device matrix or testing gate.

## Semantic Interaction & Accessible Feedback

The existing [Shared accessibility baseline](https://github.com/66cafe/66cafe_development/blob/main/design/DESIGN.md#7-accessibility-baseline) and applicable Surface rules remain the sources for current requirements. Local Touch requirements are in [accessibility](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/design/touch-console/07-implementation/accessibility.md); analytical state and data rules are in the [analytical page standard](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/frontend-analytics-page-governance.md).

For source review and design handoff, identify the actual primitive / adapter / Surface component / page owner and record the evidence for Role, Accessible Name, State/Value, Relationship, Keyboard, Focus lifecycle and Dynamic announcement. This review coverage is not a claim of component support. The [integration plan §5 and §9](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/plans/2026-09-30-design-md-integration/plan.md) records proposed common rules and their outstanding audit/standardization dependencies; those proposals are not effective canonical requirements.

- Distinguish native elements from custom widgets, modal from non-modal overlays, static table from interactive grid, and composite keyboard patterns from ordinary Tab navigation. Consult the applicable [APG pattern](https://www.w3.org/WAI/ARIA/apg/patterns/) when reviewing a custom interaction.
- Review names against visible wording, and check label/help/error relationships. Record the actual keyboard path, initial/return/error focus and how dynamic loading/results/errors are perceived; do not infer behavior from ARIA attributes alone.
- For review probes, prefer role/name/label locators while retaining existing stable test-id contracts and justified fallbacks. Locator success proves only that probe; formal Browser policy follows its canonical owner.
- Record source, actual keyboard/focus, assistive-technology and automated-scan evidence separately. Component-library availability, ARIA presence, a successful locator or a correct screenshot cannot establish complete accessibility. Unverified support stays `UNKNOWN`; unexecuted checks stay `NOT_RUN`. Screenshots establish appearance; CDP establishes the diagnostics actually collected.

## 9. Agent Prompt Guide

### Visible Content

- Keep visible elements that serve an agreed user task, business decision, required state, operational feedback or accessibility need. This applies to titles, descriptions, badges, tips, icons, cards and metadata as well as primary controls.
- Omit additions with no such purpose. Do not add explanatory copy, development history or implementation terminology to fill space; technical identifiers remain appropriate when the user's actual task needs them.
- Give each fact or instruction one primary location. Repeat it only for a distinct reading or interaction need. A subtitle is optional; omit it when navigation, fields or actions already communicate its meaning.
- Preserve necessary labels, units, validation guidance, error recovery, permission and risk feedback, and accessible names even when the request does not enumerate them individually. Visual simplicity must preserve business meaning and safe operation.
- For ordinary CRUD and existing-page changes, reuse applicable shared layouts, components and interaction patterns. Use approved design and the user's latest explicit decision within repository security and engineering constraints; an existing page is a reference, not permission to copy its business-specific copy, decoration or known defects.
- During existing page acceptance, inspect the rendered changes and affected regions against these purposes. Keep findings in the current scoped review; expand changes only when authorized.

### Quick Implementation Order

When implementing a frontend task:

1. Read this file first.
   Select the Surface and page Profile, then read their canonical sources and the approved feature design. Name the component owner, token scope, applicable states and evidence required for the requested change.
2. Read `docs2/handbook/standards/frontend-standards.md`.
   For Backoffice modals, drawers and detail pages, use the [surface contract](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/frontend-modal-governance.md) and [source reference cards](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/guides/frontend-surface-reference.md); record the adopted structure and business differences.
3. Read:
   - `src/web/packages/@core/base/design/src/design-tokens/default.css`
   - `src/web/packages/@core/base/design/src/design-tokens/dark.css`
4. If Tailwind or AntDV behavior matters, read:
   - `src/web/internal/tailwind-config/src/index.ts`
   - `src/web/packages/effects/hooks/src/use-design-tokens.ts`
5. If brand narrative or extra design intent is needed, read:
   - `docs2/design/designer-prompt-v1.md`

Use the existing [page delivery skill](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/page-ui/SKILL.md) for page work. Handoff includes relevant keyboard/focus and feedback expectations with their sources; documentation and source review do not substitute for runtime acceptance.

### Good Prompt Style

Use prompts like:

- "Use the selected Surface, approved page design and shared components. Limit changes to the requested fields, actions and states."
- "Reuse the applicable CRUD anchor's shared layout and interaction patterns; select copy and business content for this page's user task."
- "Preserve the current shell and express the approved brand styling through existing semantic tokens."
- "Prioritize token-based implementation through CSS variables, Tailwind semantic classes, and AntDV token mapping."

### Avoid Prompt Style

Avoid prompts like:

- "Make it modern SaaS"
- "Use a cool purple gradient"
- "Make it look like a generic dashboard"
- "Just beautify it"

## 10. Implementation Notes For This Repo

### Token Ownership

Runtime token truth lives in:

- `src/web/packages/@core/base/design/src/design-tokens/default.css`
- `src/web/packages/@core/base/design/src/design-tokens/dark.css`

These CSS files define base values and dark overrides. Preferences and scoped styles participate in the computed result.

`DESIGN.md` can describe and constrain tokens, but it cannot replace these files.

`src/web/packages/@core/base/design/src/theme-schema.ts` is not the full visual truth source. It defines the runtime-editable token schema and default override object for a subset of the system.

### Token Schema

Structured runtime-editable token schema currently includes:

- primary / primaryForeground
- secondary / secondaryForeground
- background / foreground
- muted / mutedForeground
- accent / accentForeground
- success / successForeground
- warning / warningForeground
- destructive / destructiveForeground
- info / infoForeground
- card / cardForeground
- popover / popoverForeground
- border
- input
- ring
- radius

This schema does not cover every shipped CSS variable family such as shell, overlay-content, shadow, layout width, or typography families.

### Tailwind Bridge

Tailwind already maps CSS variables through shared config. Common semantic classes include:

- `bg-background`, `bg-background-deep`
- `text-foreground`
- `bg-card`, `text-card-foreground`
- `border-border`
- `bg-primary`, `text-primary-foreground`
- `bg-muted`, `text-muted-foreground`
- `bg-sidebar`, `bg-sidebar-deep`
- `bg-header`
- `rounded-sm`, `rounded-md`, `rounded-lg`, `rounded-xl`

If a UI can be expressed through these shared semantic classes, prefer that over local CSS.

### Ant Design Vue Bridge

[`useAntdDesignTokens()`](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/src/web/packages/effects/hooks/src/use-design-tokens.ts) reads `document.documentElement` styles and refreshes on its `preferences.theme` watcher. Its explicit mapping is:

| AntDV token | CSS variable |
|---|---|
| `colorPrimary` | `--primary` |
| `colorInfo` | `--primary` |
| `colorError` | `--destructive` |
| `colorWarning` | `--warning` |
| `colorSuccess` | `--success` |
| `colorTextBase` | `--foreground` |
| `colorTextSecondary`, `colorTextTertiary` | `--muted-foreground` |
| `colorTextPlaceholder` | `--input-placeholder` |
| `fontFamily` | `--font-family` |
| `fontFamilyCode` | `--font-family-mono` |
| `colorBorder`, `colorBorderSecondary` | `--border` |
| `colorBgElevated` | `--popover` |
| `colorBgContainer` | `--card` |
| `colorBgBase` | `--background` |
| `colorBgLayout` | `--background-deep` |
| `colorBgMask` | `--overlay` |
| `borderRadius` | `parseFloat(--radius) × 16` |
| `zIndexPopupBase` | `2000` |

Meaning:

- The fields above are explicitly bridged. `fontSize` and `controlHeight` remain component/provider defaults; CSS font inheritance is a separate mechanism.
- `colorInfo` deliberately describes the current mapping to `--primary`; CSS `--info` is a separate neutral role. Neither should be mechanically replaced with an external blue palette.
- `--primary-foreground` is not mapped to a returned AntDV token. Foreground and typography synchronization is limited to the explicit mappings above.
- Propagation depends on the root scope, watcher and consuming ConfigProvider. A local variable change or token's existence alone does not prove every overlay inherits it.
- Backoffice [app.vue](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/src/web/apps/backoffice-admin/src/app.vue) passes these tokens to ConfigProvider with the current AntDV default/dark algorithm and optional compact algorithm. Derived component states belong to that provider and component layer, not to a copied React v6 API.
- do not treat AntDV as a separate skinning layer unless doing a scoped fix.

### Builtin Theme Preset Layer

Builtin theme choices live in:

- `src/web/packages/@core/preferences/src/constants.ts`
- `src/web/packages/effects/layouts/src/widgets/preferences/blocks/theme/builtin.vue`

Meaning:

- adding or changing a builtin preset is not only a token-CSS task
- if a design change introduces or materially changes a preset-facing brand theme, review the preferences preset metadata and picker behavior as part of the same change

### Preference Initialization & Surface Scope

| Layer | Current source fact | Evidence |
|---|---|---|
| CSS | Base `--radius` is `0.625rem`; `.dark` overrides semantic colors | [default.css](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/src/web/packages/@core/base/design/src/design-tokens/default.css), [dark.css](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/src/web/packages/@core/base/design/src/design-tokens/dark.css) |
| Shared preferences | Default theme radius is `0.5`; initialization combines application overrides and defaults, then normalized cached preferences | [config.ts](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/src/web/packages/@core/preferences/src/config.ts), [preferences.ts](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/src/web/packages/@core/preferences/src/preferences.ts) |
| Application startup | Backoffice overrides radius to `0.625` and maroon primary. Both Backoffice and Touch await `initPreferences` before dynamic bootstrap import and mount | [Backoffice preferences](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/src/web/apps/backoffice-admin/src/preferences.ts), [Backoffice main](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/src/web/apps/backoffice-admin/src/main.ts), [Touch main](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/src/web/apps/touch-console/src/main.ts) |
| Root writes | Theme updates set `.dark`, `data-theme`, root color variables, `--radius` in rem and font-size variables; these inline values participate in the final cascade | [update-css-variables.ts](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/src/web/packages/@core/preferences/src/update-css-variables.ts) |
| Touch frame | `.touch-mobile-frame` remaps generic colors and fonts to `--touch-*`; local control/surface radii are `10px/12px`, with scoped `.rounded-control` / `.rounded-xl` overrides | [TouchMobileFrame.vue](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/src/web/apps/touch-console/src/features/ordering/components/mobile-shell/TouchMobileFrame.vue) |

Follow the component's actual classes, provider and DOM scope after these layers. CSS radius `0.625rem`, preference `0.5` and a Surface override are not interchangeable descriptions of the final control. Root font-size writes do not add the missing AntDV `fontSize` bridge; its radius conversion still multiplies by a fixed 16.

Touch descendants can inherit frame variables, while the AntDV bridge reads the root element. [SkuPickerSheet](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/src/web/apps/touch-console/src/features/ordering/components/menu/SkuPickerSheet.vue) renders ordinary transition content; the Touch [component adapter](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/src/web/apps/touch-console/src/adapter/component/index.ts) also creates preview/crop hosts under `document.body`, outside frame inheritance. Establish the actual container/provider and computed style for each overlay; runtime inheritance support remains `UNKNOWN` without that evidence.

### Runtime User Overrides

The repo already supports runtime theme token overrides through:

- `src/web/packages/stores/src/modules/theme.ts`

Capabilities already exist for:

- `updateToken`
- `resetToken`
- `resetAll`
- `isDirty`

Meaning:

- do not assume tokens are always static
- when introducing new tokens, think about whether they should participate in the override model

### Token Change Workflow

When adding or changing a token:

1. update `@core/base/design` token source files
2. if Tailwind should consume it, update `src/web/internal/tailwind-config/src/index.ts`
3. if it affects AntDV, update `src/web/packages/effects/hooks/src/use-design-tokens.ts`
4. if it should be runtime-editable, review `theme-schema.ts` and theme store coverage
5. if it changes builtin preset semantics, review `src/web/packages/@core/preferences/src/constants.ts` and related preferences UI
6. update this `DESIGN.md` so the design contract stays aligned

### Absolute Anti-Patterns

- claiming a runtime token change from a documentation-only update
- describing target brand styling as already shipped when only preferences metadata exists
- page-local theme forks
- app-local raw token invention
- hardcoded brand colors in feature pages
- introducing a second dark-mode system

### External References

| Source | Adopted scope | Adaptation |
|---|---|---|
| [Ant Design DESIGN.md](https://github.com/ant-design/ant-design/blob/master/DESIGN.md) | Organization of color roles, typography, component states, density and motion | Describes React v6 default light theme. Its APIs, `32px` controls, `6px` radius and motion defaults do not replace Vue/Vben/AntDV owners or Surface rules |
| [WCAG 2.2](https://www.w3.org/TR/WCAG22/) / [APG patterns](https://www.w3.org/WAI/ARIA/apg/patterns/) | Standards and pattern references for semantic review | Canonical project rules remain Shared/Surface-owned; a reference is not an application conformance verdict |
| [web.dev animation guidance](https://web.dev/articles/animations-guide) | Rendering cost, animated properties and temporary layer hints | Reuse current Vue components and performance tools; Touch keeps its own matrix |

UI Skills author checklists and their selection rationale remain in the [integration plan §7](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/plans/2026-09-30-design-md-integration/plan.md); they are supplementary references, not project standards or runtime API authority.

## 11. Surface Redesign Layer

本节记录 2026-10 共享主题与页面整理的实施约定。适用规范沿 §1–§10 的 Shared / Surface 来源；逐页改造范围与验收沿原 Issue。

### 11.1 Component library typography binding

- Ant Design Vue 必须经 `useAntdDesignTokens()` 把 `fontFamily` / `fontFamilyCode` 绑定到 `--font-family` / `--font-family-mono`；组件不得回退到自身默认系统字栈。
- `colorTextSecondary` / `colorTextTertiary` 绑定 `--muted-foreground`，`colorTextPlaceholder` 绑定 `--input-placeholder`。

### 11.2 Status chip contrast

- 亮色模式的状态徽标（`ant-tag-*`）采用语义色文字与边框，背景统一使用不透明 `--card`，保持悬停与选中行上可读。暗色模式沿用 AntDV darkAlgorithm 的派生状态色。
- 12–14px 状态文本在亮色底必须达到 4.5:1；`--success` / `--warning` / `--destructive` 取值见 §2。

### 11.3 Motion baseline

- 全局 `prefers-reduced-motion: reduce` 兜底：动画与过渡时长收敛到 `0.001ms`，`scroll-behavior: auto`，状态仍以文本与即时反馈表达。
- 页面交互动效使用 `transform` / `opacity`；不得新增 `transition: all` 或布局属性过渡。§11.7 咖啡吧为获准的实时绘图展示，运行边界与减少动态效果沿该节。

### 11.4 Shell density

- 顶栏用户区在 `md` 以上只显示用户名，租户上下文在 `lg` 以上显示；文本一律 `truncate` 并设最大宽度，窄视口不得把头部推出视口。
- 常驻头部不显示原始租户 GUID 等技术标识，技术 ID 放到详情或 `title`。
- 页面不得注入居中调试徽标或全局浮层文案。

### 11.5 Page composition

- 页面采用单一主标题；页面级主 CTA 由实际业务任务决定，查询页可仅保留筛选提交。页标题 Sora、正文 Manrope、技术数据 IBM Plex Mono。
- 间距落 4px 网格，单页间距档位 ≤4，同层级区块 padding 一致。


### 11.6 Touch surface palette（奶线 v2）

- Touch 表面配色以 [fusion-v2 概念稿](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/design/touch-console/design-directions/fusion-v2/README.md) 为实现目标：奶油画布 `--touch-canvas`、杏色光区 `--touch-gold` / `--touch-gold-deep`、暖梅棕行动色 `--touch-primary` / `--touch-primary-container`、暖墨正文 `--touch-on-surface` / `--touch-on-surface-variant`。取值真值在 `default.css` 的 `--touch-*` 块，页面与组件不得硬编码色值。
- 行动色以设计十六进制为准：`--touch-primary` 等价 `#663a43`，`--touch-primary-container` 等价 `#4d2a31`，`--touch-canvas` 等价 `#fcf5e9`，`--touch-gold` 等价 `#f3c3a1`。HSL 三元组必须与上列值逐项等价；改值后在实页核对 computed 背景色，不靠肉眼判断。
- 角色分工：正文与价格用正文色，主 CTA、选中态与购物金额栏用梅棕，杏色只承担光区、图像位与装饰；杏色上不排小字正文，需要文字时用正文色或梅棕。金色 token 不再表达成功、失败或可售状态。
- 材料：导航用浅奶油玻璃（`.touch-glass-nav`）、购物金额栏用梅棕玻璃（`.touch-glass-bar`）、弹层用可透暖色玻璃（`.touch-glass-sheet`）。支付信息、支付结果与取餐码共用轻透暖色信息卡（`.touch-glass-info`），用柔阴影表达层级。玻璃按 `@supports` 与 `prefers-reduced-transparency` 回落实色，回退时文字色保持匹配。
- 交互动效使用 `transform` / `opacity`，§11.7 咖啡吧保留原实时绘图；并遵守 §11.3 与 Touch [交互动效矩阵](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/design/touch-console/04-motion/global-interaction-motion.md)；`prefers-reduced-motion: reduce` 下静态展示。
- `dark.css` 保留既有暗色派生值；当前 Touch 只交付浅色表面，暗色表面另立项核对，不在本轮推导。

### 11.7 Touch home composition

- 首页保留奶油画布与杏色光区、紧凑欢迎语；唯一 `h1` 保留点单任务语义，视觉主标题随当前内容卡更新，置于画面外。
- 首屏内容位采用手动 Carousel：机器固定第一，随后按既有活动排序展示 `HOME_BANNER`；无自动切页、无限循环或克隆 iframe，单张隐藏分页。营销仅消费既有标题、摘要和安全海报URL，活动ID沿原详情入口；不接收可执行HTML、脚本或任意iframe。
- 机器直接运行受管 `coffee-bar.html`，保留原旋转机柜、机器人和投影。首页隐藏原标题、工具栏和模拟计数，标语为“看看你的咖啡是怎么做的 / See how your coffee is made”。点击进入 `/coffee-bar` 独立完整演示，默认透视并在首次可运行时自动播放一次 Full，保留 Full、See-through、缩放与返回；Colour/View 隐藏，移动端缩放与 See-through 同排，完整页不展示外层暂停。原 Learn 素材不写入。
- 展示帧与文本分开：固定画面区为完整旋转一圈预留边界与投影，文案和控件随窄屏、长标题与文字放大增长。首页画面手势交给外层，滑动不触发详情；首页播放/暂停图标与标语同行，具有随状态更新的可访问名称；翻页和进入按钮独立，命中区至少44px。
- 咖啡吧是实时绘图动效的局部例外，沿原18°/秒转台速度。仅当前首页、机器卡、视口可见、页面可见、用户未暂停且系统未要求减少动态效果时运行；切卡开始即暂停，后台、离屏、离页真实取消rAF及回退计时器，恢复保留角度。减少动态效果保留同HTML静止画面；卸载清理监听和观察器。
- 开始点单/去选门店固定在轮播外，沿原门店前置。门店条按 `selectedStore` 展示；完整推荐回到列表，首条不再排除。登录引导、推荐加载/空态/失败与刷新反馈、活动卡、四Tab和购物袋语义保持；HOME_BANNER不在下方重复。
- 颜色与字体沿Touch tokens。间距档位固定 `4 / 8 / 16 / 24`：页面外边距12–16，区块间20–24，组内8，微间距4；可访问性沿现行规范。

## 12. 页面清单（Page Inventory）

本节保留逐页调查索引：页面任务、主 CTA 候选、原调查依据与缺口。业务语义和规范沿对应业务卡、蓝图与 Surface 来源确认。本地截图映射与补取证引用见 §12.6；身份、run 与采集窗口缺失的记录保持待核验，逐页验收由设计/验收 owner 完成。

### 12.1 维护规则

- 清单范围：`backoffice-admin` 54 条视图记录 + `touch-console` 16 条 = 70 行，含 2 条包装入口；按表中去重口径为 52 + 16 = 68 个独立页面。该数值描述现有清单，完整路由覆盖待核对。
- 任务与主 CTA 为**归纳结论**，依据优先级：业务卡（`docs2/testing/cards/**`）> 蓝图域铁律（`docs2/decisions/blueprints/**`）> 页面实测截图。原截图尺寸要求为 1920×1080；已保全的 18 张 Touch 图为 430×932，尺寸要求未满足，待设计/验收 owner 处置。
- 缺口只记录可观察项（无 `h1`、主 CTA 非唯一、空/错态缺失、禁用无原因、密度异常），不记录推测。
- `TODO_PM` 仅在业务卡与蓝图都未给出动作约束、且截图无法判定业务优先级时使用。
- 主 CTA 列写「无」表示当前页面没有页面级主操作，只有筛选提交。

### 12.2 管理端（54 条视图记录，含 2 条包装入口）

| 路由 | 视图 | 域 | 一句话任务 | 主 CTA | 依据 | 缺口 |
|---|---|---|---|---|---|---|
| `/dashboard` | `dashboard/workspace` | D10 | 一屏判断经营健康度与待决策项 | 查询 | 截图 h1 36px | 主 CTA 是筛选提交，无页面级动作 |
| `/dashboard/growth` | `dashboard/growth` | D10 | 从增长视角读渠道贡献与趋势 | 无 | 截图 | h1 为英文 `Growth Performance`，与全站中文不一致 |
| `/dashboard/operations` | `dashboard/operations` | D10 | 现场运营：异常与履约健康 | TODO_PM | 截图 + 空态 | 主 CTA 语义待定 |
| `/business-cockpit/business-performance` | 同名 | D10 | 用同一查询快照读趋势、结构与矩阵 | 无 | AC-16 + 截图 | 无 `h1`；唯一实心按钮是「应用筛选」 |
| `/business-cockpit/cash-operations` | 同名 | D10/D11 | 追踪资金流水与网关对账状态 | 导出报告 | 截图 | 无 `h1`；两个实心主色按钮 |
| `/business-cockpit/channel-operations` | 同名 | D10 | 监控渠道运行状态与设备矩阵 | 无 | 截图 | 无主 CTA；存在空态 |
| `/business-cockpit/financial-facts` | 同名 | D11 | 复核不可变财务事实与审计队列 | 导出报告 | 截图 | 两个实心按钮；告警与空态并存 |
| `/profile` | `_core/profile` | D5 | 维护个人资料与安全设置 | 更新基本信息 | 截图 | 无 `h1` |
| `/identity/user` | `identity/user` | D5 | 维护用户、角色与禁用状态 | 新建用户 | 截图 | 两个实心按钮；2 个禁用 |
| `/identity/role` | `identity/role` | D5 | 维护角色与权限绑定 | 新建角色 | 截图 | 两个实心按钮；3 个禁用 |
| `/permission-management/definitions/permissions` | 同名 | D5 | 维护权限定义与归属 | 创建权限定义 | 截图（2026-10-28，1920×1080） | 「创建」「重置」及行内「编辑」「删除」均为实心，主次未区分 |
| `/permission-management/definitions/groups` | 同名 | D5 | 维护权限分组 | 创建权限组 | 截图（2026-10-28） | 空态「暂无权限组数据」与错误「获取权限组列表失败: groups.map is not a function」并存在同一列表 |
| `/permission-management/client-grants` | 同名 | D5 | 维护客户端授权范围 | TODO_PM | 截图（2026-10-28） | 无 `h1`；标题与按钮暴露未翻译键（`Client Permission Grants`、`page.permissionManagement.clientGrant…`），主 CTA 语义无法从界面判定 |
| `/feature-management/definitions/features` | 同名 | D1 | 维护特性开关定义 | 新建特性 | 截图（2026-10-28） | 主 CTA 文案为未翻译键（`page.featureManagement.definitions…`）；行内 `common.details` 未翻译；33 行表格与分组树同屏，密度最高 |
| `/feature-management/definitions/groups` | 同名 | D1 | 维护特性分组 | 创建功能组 | 截图（2026-10-28） | 「创建」「重置」与行内「修改」「删除」均为实心 |
| `/member/members` | `member/members` | D5 | 查询会员与等级、积分状态 | 查询 | Issue #84 + 截图 | 无页面级动作 |
| `/member/levels` | `member/levels` | D5 | 配置成长等级门槛与奖励并发布 | 发布版本 | 截图 + 告警 | 无 `h1`；4 个禁用无原因；告警为灰字 |
| `/member/points` | `member/points` | D5 | 查看积分余额与流水 | 查询 | Issue #84 + 截图 | 无页面级动作 |
| `/product/category` | `product/category` | D3 | 维护商品分类树 | 创建分类 | AC-01 + 截图 | 两个实心按钮 |
| `/product/goods` | `product/goods` | D3 | 维护商品与可售配置 | 新增商品 | AC-01 + 截图 | 搜索已降级；编码列已等宽截断 |
| `/product/recipe` | `product/recipe` | D3 | 维护配方与适用商品 | 创建配方 | AC-01 + 截图 | 两个实心按钮 |
| `/product/recipe-version` | 同名 | D3 | 发布配方版本并查看生效 | 发布版本 | AC-01 + 截图 | 空态；2 个禁用 |
| `/product/sku-base-price` | 同名 | D3 | 维护 SKU 基础价与生效区间 | 发布价格 | 截图（2026-10-28，租户模式） | 页面自述 `Legacy SKU price compatibility entry for diagnostics`，与「维护基础价」的任务不符；`h1` 为「价格事实诊断」；是否允许改价仍待定 |
| `/product/spec-template` | 同名 | D3 | 维护规格模板与 Draft 版本 | 创建 Draft | AC-01 + 截图 | 两个实心按钮 |
| `/order/sellability-audit` | 同名 | D3 | 查询可售性结论与依据 | 按订单号查询 | AC-02 + 截图 | 无 `h1`；依赖空态 |
| `/marketing/activities` | 同名 | D6 | 编排标准活动与资格规则 | 新建活动 | AC-17 + 截图 | 两个实心按钮 |
| `/marketing/coupons` | 同名 | D6 | 维护券定义与发布版本 | 新建优惠券 | 截图 | 两个实心按钮 |
| `/marketing/coupon-assets` | 同名 | D6 | 查看券资产与发放、核销记录 | TODO_PM | 截图 | 主 CTA 现为「补发优惠券」，与资产治理语义不符 |
| `/marketing/issuance` | 同名 | D6 | 查看领取与发放记录 | 查询 | AC-17 + 截图 | 无页面级动作 |
| `/marketing/promotions` | 同名 | D6 | 维护活动推广位 | 新建推广 | 截图 | 两个实心按钮 |
| `/marketing/notifications/config` | 同名 | D8 | 配置业务通知模板 | 保存模板 | 截图 | 1 个禁用无原因 |
| `/marketing/notifications/records` | 同名 | D8 | 查看通知投递记录 | 查询 | 截图 | 无页面级动作 |
| `/ops/orders` | `ops/orders` | D4 | 查询订单并处理异常 | 查询 | 截图 | 两个实心按钮；无详情主入口 |
| `/ops/payments/records` | 同名 | D4 | 核对支付记录与渠道 | 查询 | 截图 | 无页面级动作 |
| `/ops/payments/lifecycle` | 同名 | D4 | 追溯支付阶段与耗时 | 无 | 截图（2026-10-28，host 模式） | 租户管理员访问返回 403「无权限访问支付进度追踪」；7 行「查看详情」为描边按钮，无页面级主操作 |
| `/ops/refunds` | `ops/refunds` | D4 | 审批退款申请 | TODO_PM | 截图 | 无 `h1`；审批优先级待定 |
| `/ops/devices/fulfillment` | 同名 | D9 | 追踪设备履约结果与超时 | 查询 | AC-06/AC-10 + 截图 | 无页面级动作 |
| `/device/binding` | `device/binding` | D9 | 建立或解除设备与门店绑定 | 绑定设备 | 截图 | 两个实心按钮；2 个禁用 |
| `/device/registration` | 同名 | D9 | 注册设备并查看注册状态 | 注册设备 | 截图 | 两个实心按钮；2 个禁用 |
| `/device/fulfillment-channel` | 同名 | D9 | 维护履约渠道与协议配置 | 配置履约渠道 | 截图 | 两个实心按钮；2 个禁用 |
| `/device/fulfillment-channel/profiles` | 同名 | D9 | 管理渠道档案与商品映射 | 新增渠道 | AC-14 + 截图 | 两个实心按钮 |
| `/device/fulfillment-channel/:profileId/catalog` | 同名 | D9 | 维护渠道商品映射 | 手工录入 | 截图（2026-10-28，`profileId=3a248e25…`） | 3 个页级操作（手工录入/CSV 导入/同步渠道授权设备），仅手工录入为实心；表头混排英文枚举 `STORESTATUS`/`DEVICESTATUS`/`AUTHORIZATION` |
| `/device/fulfillment-channel/remote-orders/:orderid` | 同名 | D9 | 追溯远程订单执行事实 | 刷新履约记录 | AC-10 + 截图（2026-10-28） | 标题 24px 低于全站页面标题 28px；页面级动作是「刷新」，与「追溯」定位不符；无表格，事实以时间线/证据面板呈现 |
| `/organization/org` | `organization/org` | D2 | 维护组织树与节点属性 | 新增节点 | 截图 | 两个实心按钮；依赖空态 |
| `/organization/store` | `organization/store` | D2 | 维护门店与组织归属 | 新建门店 | 截图 | 两个实心按钮 |
| `/takeover/org` | `organization/takeover` | D2 | 接管门店/组织的运营上下文 | 无 | 截图（2026-10-28） | 无 `h1`；页标题为英文 `Takeover Org`；无页面级主按钮 |
| `/organization/org`（包装） | `org-store/org` | D2 | 同 `organization/org`，仅做壳层包装 | 同上 | 截图 | 与上一行同一页面，勿重复计数 |
| `/takeover/org`（包装） | `org-store/takeover` | D2 | 同 `organization/takeover`，仅做壳层包装 | 同上 | 截图（2026-10-28） | 与上一行同一页面，勿重复计数 |
| `/saas/tenants` | `saas/tenant` | D1 | 管理租户生命周期 | 新建租户 | AC-03 + 截图（2026-10-28，host 模式） | 表头混排英文枚举 `ORGSTATUS`；「新建」「重置」及行内「修改」「操作」均为实心 |
| `/saas/editions`（清单原记 `/saas`） | `saas/edition` | D1 | 维护租户版本与能力包 | 新建版本 | 截图（2026-10-28，host 模式） | 空态「暂无数据」与 2 行版本数据同屏，空态判定条件可疑 |
| `/settings-management/settings` | 同名 | D1 | 维护租户级设置快照并保存 | 保存设置 | 截图 | 无 `h1`；14 个禁用；无实心主 CTA |
| `/settings-management/point-policy` | 同名 | D5 | 配置积分比例策略 | 修改比例 | 截图 | 无 `h1` |
| `/settings/device-execution` | `settings-management/device-execution-policy` | D9 | 配置设备执行策略 | 保存 | 截图 | 主 CTA 唯一，符合规范 |
| `/settings/device-command-adapters` | `settings-management/device-command-adapters` | D1/D9 | 维护设备命令适配器 | 新增适配器 | 截图 | 两个实心按钮；依赖空态 |

### 12.3 Touch 顾客端（16）

| 路由 | 视图 | 域 | 一句话任务 | 主 CTA | 依据 | 缺口 |
|---|---|---|---|---|---|---|
| `/home` | `ordering/home` | D3 | 从首页进入点单 | 去选门店 | 截图 | 两个 `h1`（首页 + 问候），问候 24px 大于页标题 20px |
| `/stores` | `ordering/stores` | D2 | 选择门店作为点单上下文 | 进入门店 | 截图 | 错误横幅；空态与 toast 并存 |
| `/menu` | `ordering/menu` | D3 | 选品并加入购物车 | 加入购物车 | 截图（重定向 `/stores`） | 需先选门店；未取得独立截图 |
| `/checkout` | `ordering/checkout` | D4 | 确认订单并进入支付 | 去支付 | AC-04 + 截图 | 错误横幅；空态「请先选门店」 |
| `/activities/:activityId` | `ordering/activity` | D6 | 查看活动详情并参与 | 参与活动 | 源码（需活动 ID） | 未取得截图；活动入口依赖活动数据 |
| `/orders` | `ordering/orders` | D4 | 查看当前与历史订单 | 无 | 截图 | 错误横幅；无页面级动作 |
| `/me` | `ordering/me` | D5 | 会员服务入口 | 无 | 截图 | 错误横幅；退出与普通行同级 |
| `/me/points` | `ordering/me/points` | D5 | 查看积分余额与记录 | 无 | 截图 | 错误横幅 |
| `/me/membership` | `ordering/me/membership` | D5 | 查看等级与权益 | 无 | 截图 | 错误横幅 |
| `/me/coupons` | `ordering/me/coupons` | D6 | 查看可用与已用券 | TODO_PM | 截图 | 是否需要使用入口待定 |
| `/me/notifications` | `ordering/me/notifications` | D8 | 查看个人通知 | 无 | 截图（空页） | 页面渲染为空，无空态文案 |
| `/auth/login` | `_core/authentication/login` | D5 | 会员登录 | 登录 | 截图 | 主 CTA 未计到实心按钮 |
| `/auth/register` | `_core/authentication/register` | D5 | 会员注册 | 注册 | 截图 | 同上 |
| `/profile` | `_core/profile` | D5 | 查看与编辑会员资料 | 保存 | 截图 | 无 `h1` |
| `/catalog` | `catalog` | D9 | 目录投影诊断 | 无 | 截图（空白） | 页面几乎无内容 |
| `/dashboard/workspace` | `dashboard/workspace` | D10 | 会员工作台 | 无 | 截图（空白） | 页面几乎无内容 |

### 12.4 视图记录统计（含包装入口）

| 域 | 含义 | 管理端 | Touch | 合计 |
|---|---|---|---|---|
| D1 | Foundation / 平台与租户 | 5 | 0 | 5 |
| D2 | Organization / 组织与门店 | 5 | 1 | 6 |
| D3 | Product & Recipe / 商品与点单 | 7 | 2 | 9 |
| D4 | Order & Settlement / 订单与支付 | 4 | 2 | 6 |
| D5 | Member & Identity / 会员与身份 | 10 | 6 | 16 |
| D6 | Marketing & Rules / 营销 | 5 | 2 | 7 |
| D8 | Reach / 通知 | 2 | 1 | 3 |
| D9 | Device & Operations / 设备与履约 | 9 | 1 | 10 |
| D10 | Observability / 看板与分析 | 5 | 1 | 6 |
| D11 | Financial Ledger / 财务账本 | 2 | 0 | 2 |
| 合计 | — | 54 | 16 | **70** |

本表保留 70 条视图记录口径；去除 D2 的 2 条包装入口后，D2 为 4 个独立页面，总计 68 个。跨域行按主导域计入：`D1/D9`（设备命令适配器）计入 D9，`D10/D11`（资金运营）计入 D11。按此口径 D9 = 10、D11 = 2，与上表合计一致。

### 12.5 `TODO_PM` 清单（5 条）

| 页面 | 待定内容 |
|---|---|
| `/dashboard/operations` | 现场运营页的主 CTA 是「查看异常」还是「刷新监控」 |
| `/ops/refunds` | 退款页主 CTA 应是审批通过、批量审批，还是先审后批 |
| `/marketing/coupon-assets` | 资产页主 CTA：补发优惠券，还是资产治理（冻结/核销回查） |
| `/product/sku-base-price` | 基础价页是否允许直接改价，还是只能新建生效区间 |
| Touch `/me/coupons` | 券列表是否需要「去使用」入口，还是仅展示 |

### 12.6 宿主治理与参数路由补取证（2026-10-28）

本节关联前轮 10 条受阻记录及基础价、支付进度两页的补充图，共 12 项。

[本地保全索引](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/staging/evidence-index.json)及[逐图映射](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/staging/mapping.csv)保存 72 张图，关联 69/70 条清单记录。54 张为 1920×1080，18 张 Touch 图为 430×932，后者的尺寸要求未满足。

原始拍摄时间与多数身份/run 绑定缺失，部分 DOM 记录仍指向旧页面；下表保留原调查观察，逐页验收待完整证据与人工审查。正式证据目录尚未落位，当前引用为本机暂存，保全与缺口见[前置交接](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/RESULT.md)。

**原调查取证方式**

- 浏览器：Playwright 全新 context（无历史 cookie），IdP `http://127.0.0.1:7105`，应用 `http://127.0.0.1:7010`。
- 原调查将早期失败归因于残留 `__tenant` cookie：无历史 cookie 时 IdP 显示「当前为宿主模式」，host `admin` 可登录；原采样记录 `backend_Administration` 中该角色有 250 条 host 授权（含 `Saas.*`、`FeatureManagement.*`、`PermissionManagement.*`）。
- 原采样中 `CoffeeAdministrationRoleMenuAssignments` 有 3 条租户作用域记录、0 条 host 记录，SPA 默认 `accessMode=backend`。宿主治理 8 页的截图改用浏览器本地 `app.accessMode=frontend` 注册静态路由；该诊断配置下的页面图不证明默认 backend 菜单准入。后续源码归因及待批方案见 [Host 菜单分析](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/P2-host-menu.md)。
- 设备 2 页用租户 `e2e-inc264-fresh` 会话；`profileId=3a248e25…`、`orderid=dd677347…` 取自 `coffee_device` 现有业务数据，未造数。

| 页面 | 会话 | 原调查观察 / 本次图像回读 | 保全图 |
|---|---|---|---|
| `/permission-management/definitions/permissions` | host | `h1` 权限定义 28px；11 行权限定义，8 列表格 | [图](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/staging/screenshots/s12-admin-permission-management-definitions-permissions.png) |
| `/permission-management/definitions/groups` | host | 同一列表并存错误「获取权限组列表失败: groups.map is not a function」与空态「暂无权限组数据」 | [图](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/staging/screenshots/s12-admin-permission-management-definitions-groups.png) |
| `/permission-management/client-grants` | host | 无 `h1`；标题与按钮暴露未翻译键 `Client Permission Grants`、`page.permissionManagement.clientGrant…` | [图](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/staging/screenshots/s12-admin-permission-management-client-grants.png) |
| `/feature-management/definitions/features` | host | 33 行；主 CTA 文案为未翻译键，行内出现 `common.details` | [图](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/staging/screenshots/s12-admin-feature-management-definitions-features.png) |
| `/feature-management/definitions/groups` | host | 6 行；「创建功能组」+ 行内实心「修改/删除」 | [图](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/staging/screenshots/s12-admin-feature-management-definitions-groups.png) |
| `/saas/tenants` | host | 3 行租户；表头混排 `ORGSTATUS` | [图](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/staging/screenshots/s12-admin-saas-tenant.png) |
| `/saas/editions` | host | 2 行版本，空态「暂无数据」同时存在 | [图](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/staging/screenshots/s12-admin-saas-edition.png) |
| `/takeover/org` | host | 无 `h1`；标题为英文 `Takeover Org`；无页面级主按钮 | [图](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/staging/screenshots/s12-admin-org-store-takeover.png) |
| `/device/fulfillment-channel/:profileId/catalog` | tenant | 原记录 `h1` 渠道设备与商品 28px；保全图可见 2 行渠道设备，3 个页级操作中仅手工录入为实心 | [图](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/staging/screenshots/s12-admin-device-fulfillment-channel-catalog.png) |
| `/device/fulfillment-channel/remote-orders/:orderid` | tenant | `h1` 订单履约 / 渠道回执追踪 24px；无表格，事实以时间线与证据面板呈现 | [图](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/staging/screenshots/s12-admin-device-fulfillment-channel-remote-order.png) |
| `/product/sku-base-price` | tenant | `h1` 价格事实诊断；页面自述 `Legacy SKU price compatibility entry for diagnostics` | [图](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/staging/screenshots/s12-admin-product-sku-base-price.png) |
| `/ops/payments/lifecycle` | host | 租户管理员访问返回 403「无权限访问支付进度追踪」；host 下 `h1` 支付进度查询 28px、7 行「查看详情」 | [图](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/staging/screenshots/s12-admin-ops-payments-lifecycle.png) |

**原调查的环境发现与后续复核**

1. 原采样中 Host 缺少显式菜单分配，默认 backend 模式落到 `/auth/no-access`；250 条权限不等于菜单准入。历史采样及源码分析见上述 Host 菜单分析；后续实现、部署和当前准入由原权限/runtime owner 留证，本次文档提交不改变权限或种子。
2. 原调查记录已声明的 `@vben/common-ui` 安装链接缺失，`language-toggle.vue` 解析失败，补链接并重启后恢复。[后续依赖复核](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/test-reports/delivery/member-remaining-20261028/prereq-analysis/P3-dependency.md)确认链接已存在且 Node 解析成功；完整安装恢复与浏览器消费验证仍未执行。本次未安装或重启。
3. 原 DOM 调查记有 0×0 的 `#startup-error`「页面加载失败」节点，可能干扰 DOM 文本抽取；无障碍树影响待同页 AX 证据核对。
4. 原调查记录租户 `admin` 曾因连续失败登录锁定，随后到期恢复；本次不复验账号状态或改账号数据。

**仍未取证（1 页）**：Touch `/activities/:activityId` 需要具体活动 ID，活动数据入口未在本轮恢复范围内，保持「源码」依据。
