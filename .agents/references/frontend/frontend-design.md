---
name: frontend-design
description: Create distinctive, production-grade frontend interfaces with high design quality when the user explicitly asks for a new visual direction or exploratory interface work. Use this skill for from-scratch websites, landing pages, posters, applications, or components where creative visual exploration is authorized. For existing product pages, governed CRUD, and incremental UI changes, follow the approved design, repository contract, and shared components unless the user explicitly requests visual exploration.
license: Complete terms in LICENSE.txt
---

This skill guides creation of distinctive, production-grade frontend interfaces that avoid generic "AI slop" aesthetics. Implement real working code with exceptional attention to aesthetic details and creative choices when visual exploration is part of the authorized scope.

For an existing product surface, governed CRUD page, or incremental change, preserve the approved design, repository contract, design tokens, and shared components. Do not add decorative elements, replace established typography, or invent a new visual direction unless the user explicitly authorizes that exploration. When no approved surface exists, use the repository's design contract and shared patterns before introducing new visual treatment.

The user provides frontend requirements: a component, page, application, or interface to build. They may include context about the purpose, audience, or technical constraints.

## Design Thinking

Before coding an explicitly authorized visual exploration, understand the context and commit to a BOLD aesthetic direction:
- **Purpose**: What problem does this interface solve? Who uses it?
- **Tone**: Pick an extreme: brutally minimal, maximalist chaos, retro-futuristic, organic/natural, luxury/refined, playful/toy-like, editorial/magazine, brutalist/raw, art deco/geometric, soft/pastel, industrial/utilitarian, etc. There are so many flavors to choose from. Use these for inspiration but design one that is true to the aesthetic direction.
- **Constraints**: Technical requirements (framework, performance, accessibility).
- **Differentiation**: What makes this UNFORGETTABLE? What's the one thing someone will remember?

**CRITICAL**: Choose a clear conceptual direction and execute it with precision. Bold maximalism and refined minimalism both work - the key is intentionality, not intensity.

Then implement working code (HTML/CSS/JS, React, Vue, etc.) that is:
- Production-grade and functional
- Visually striking and memorable
- Cohesive with a clear aesthetic point-of-view
- Meticulously refined in every detail

When implementing within an existing product, treat its approved surface and shared components as the aesthetic direction. Make only the visual changes required by the authorized scope.

## Frontend Aesthetics Guidelines

Focus on:
- **Typography**: For exploratory work, choose fonts that are beautiful, unique, and interesting. For an existing product, preserve approved typography and shared text styles; do not replace them merely to make the page more distinctive.
- **Color & Theme**: Commit to a cohesive aesthetic. Use CSS variables for consistency. Dominant colors with sharp accents outperform timid, evenly-distributed palettes.
- **Motion**: Use animation only when it serves the authorized visual direction or an existing interaction contract. Prioritize CSS-only solutions for HTML. Use Motion library for React when available. Focus on high-impact moments: one well-orchestrated page load with staggered reveals (animation-delay) creates more delight than scattered micro-interactions. Use scroll-triggering and hover states that surprise only when the surface permits them.
- **Spatial Composition**: Unexpected layouts. Asymmetry. Overlap. Diagonal flow. Grid-breaking elements. Generous negative space OR controlled density.
- **Backgrounds & Visual Details**: In exploratory work, create atmosphere and depth with details that match the chosen direction. In an existing product, use the current surface and semantic tokens; add textures, decorative borders, dramatic shadows, or similar effects only when the approved scope calls for them.

For an exploratory surface, avoid generic AI-generated aesthetics such as unmotivated font choices, cliched color schemes (particularly purple gradients on white backgrounds), predictable layouts, and cookie-cutter component patterns. Existing product typography, colors, layouts, and shared components remain valid when they are the approved design.

For authorized exploration, interpret creatively and make unexpected choices that feel genuinely designed for the context. Vary between light and dark themes, different fonts, and different aesthetics across exploratory directions; do not force that variation onto an existing approved surface.

**IMPORTANT**: Match implementation complexity to the aesthetic vision. Maximalist designs need elaborate code with extensive animations and effects. Minimalist or refined designs need restraint, precision, and careful attention to spacing, typography, and subtle details. Elegance comes from executing the vision well.

Remember: Claude is capable of extraordinary creative work. For authorized exploration, commit fully to the distinctive vision; for existing product work, apply the same care through restraint and fidelity to the approved surface.
