# D9 Device Fulfillment Example

Use this reference only for D9, device fulfillment, recipe dispatch, device observation, fault facts, or manual-test readiness for the device chain.

Device fulfillment chain:

```text
Touch order
  -> payment / cashier confirmation
  -> fulfillment intent
  -> execution snapshot
  -> SKU recipe / device profile resolution
  -> device dispatch
  -> device execution
  -> observation events
  -> timeout / fault facts
  -> operator search pages
  -> task card and manual test evidence
```

Host / tenant ownership example:

```text
Host
  -> global device registry
  -> plugin set / model / capability governance
  -> cross-tenant diagnostics

Tenant
  -> store device binding
  -> order fulfillment records
  -> device reports and recovery workflow
```

For D9 progress reviews, treat this as a starting pattern. Replace each node with the exact source path, API route, service, event, UI page, or test artifact found during the current investigation.
