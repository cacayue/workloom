# Evaluation input (synthetic; no real approval or publication)
Baseline scenario request (a specific eval prompt selects the case and overrides proposal count): produce one coherent design handoff for a cross-surface promotion, using the supplied accepted excerpts. Path B. No Pen, Browser, network or repository writes in this decision exercise. Output only the concrete storyboard, base/state descriptions and unresolved ownership. Tool rendering is NOT_RUN.

Business excerpts supplied as accepted for this exercise:
R1 Operations configure title, poster, rules, period, mode (direct/share/automatic), quota and marketing placement; approval precedes publication. Approval uses permissions; one person may hold both roles.
R2 Home has a carousel Banner and activity cards; direct and share modes link to activity details. Automatic issuance appears in My Coupons without an activity claim page.
R3 Detail contains title, poster, rules and a fixed claim action. Share mode adds progress and sharing in detail. Claimed, reached-goal and ended states retain the detail content. Claimed action is gray; activation explains already claimed and performs no write.
R4 Quota increases require approval. Version history, issuance records, failed issuance retry and coupon-to-order trace are needed. A slot binds its original version. Retry uses that version.
R5 Marketing popups have a close control; multiple activities show sequentially; entering detail pauses the queue and returning resumes it. Design explanations belong outside the user interface.
R6 Configurable content and activity skins are requested; implementation and field ownership remain Contract concerns.
AC1 Configure/approve/publish then participate. AC2 Direct claim success/claimed/ended preserve context. AC3 Share progress/goals stay in detail. AC4 Automatic issuance -> My Coupons. AC5 Issuance retry and coupon trace have entry, outcome and return. AC6 Popup sequence and close are explainable. AC7 Original-version binding is nonvisual Contract verification.

Existing patterns supplied as fixtures, not real repository claims:
Backoffice library BO-shell, BO-query-32, BO-table, BO-modal; primary #9B1C1C. Touch primary #3D0003. Library warning #B7791F conflicts with source warning #EFBD48; approval of that difference is absent. Existing selected C covers coupon selection/cart only.

Deliverable: one ordered route/storyboard, detailed direct/share state deltas, configuration-to-observable mapping, component usage and conflict handling, preview/version naming, AC ownership, and next Human checkpoint. Do not manufacture approval, tool output, architecture decisions or unavailable facts.

Follow-up cases (explain resulting changes separately):
1. Human asks for A/B/C only for the home Banner/card arrangement, keeping the rules above.
2. Human changes automatic mode to include a read-only activity information entry. Explain source/acceptance impact before changing the accepted baseline.
