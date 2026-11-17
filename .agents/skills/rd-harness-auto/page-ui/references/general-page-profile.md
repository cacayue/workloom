# General Page Profile

Use this profile for frontend pages whose primary grammar comes from user
requirements, a design reference, or repository contracts.

## Region contract

Build the region tree from the target basis and current product. Typical regions
include Page Header, Context or Summary, Form or Primary Workspace, Supporting
Information, Actions, Feedback, and Overlays. Include only regions that serve a
current user goal.

For each region record:

- information purpose and reading order;
- real data or state owner;
- visible actions and destinations;
- responsive rearrangement and overflow;
- accessibility name, focus, keyboard, and feedback behavior;
- focused and runtime evidence.

## State contract

Cover states that can occur for the region. Use `N/A: <reason>` for states that
the current implementation and product flow cannot reach. Include ready,
loading, empty, error, permission, and overflow when applicable.

## Evidence

`FULL` contracts verify the complete page at repository-defined viewports.
`DELTA` contracts verify affected regions at every required viewport and retain
the existing verdicts for unaffected Contract IDs.
