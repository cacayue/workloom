# CRUD Tree Profile

Use this profile only after CRUD preflight returns the tree archetype.

## Page grammar

Use the repository tree archetype and anchor. The canonical reading path is
Hero, Search or Query Form, Tree, Selected-node Context, and Workbench.

## Query and selection

Record search, expansion, selected node, route/deep-link selection, refresh, and
dependent workbench data in Query Transaction rows. Define stable node identity,
selection fallback, and selection persistence.

## Actions

Give create child, rename, reparent, reorder, archive, delete, and workbench
actions an Action Legitimacy row when present. Record node identity, parent
context, permission, destination or mutation owner, feedback, and selection
recovery.

## Profile parity

Verify applicable regions: page shell, hero, query, state feedback, tree,
selected-node context, workbench, and overlays. Tree pages carry no list-only
pagination or row-action requirement.

Keep business fields, permissions, copy, and data binding in the page Adapter.
Keep workspace geometry and interaction baselines in shared Modules.
