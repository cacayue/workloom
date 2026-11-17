# Touch carousel motion

When a banner feels stiff, watch one drag, release and reverse. Locate the first discontinuity: track movement, selection feedback, copy replacement or a neighbouring action changing position. A still image can establish geometry; use a recording or sampled transition for timing.

| Phase | Implement | Check |
| --- | --- | --- |
| Drag | Let the existing carousel own horizontal movement. Keep vertical page scroll and drag/click discrimination. | Drag partway and cancel: the existing selection and destination survive. |
| Settle | Use a decelerating curve without overshoot; try 300 ms for a single card. Start the visual indicator when the target is known. Keep focus, announcements and the action destination tied to the committed item. | Swipe, arrow and pagination reach the same item. Reversal or data replacement leaves one coherent selection. |
| Read and act | Fade only changing copy, briefly (try 120 ms); keep adjacent primary actions anchored across card variants. Preserve text wrapping and tap targets when reserving space. | Compare machine, poster and text cards at narrow widths. Reduced motion switches directly and keeps all controls usable. |

Carry the selected timings, affected surfaces and reduced-motion behavior into the existing implementation brief. During review, distinguish component checks, rendered motion and physical-device feel. Keep the existing LIGHT or STANDARD record.

## Design provenance

Adapted principles from Meng To’s MengToSkills (revision d6324a0, MIT): `agent-skills/web-design/cinematic-gsap-lenis-motion-system` for restrained deceleration and reading order; `agent-skills/web-design/horizontal-scroll-scenes` for a common transition driver and reversible progress. The timings above are local starting points. Keep the installed UI component; the source demos’ scroll hijacking alternatives, WebGL scenes and external animation stacks are outside this pattern.
