# Order and Payment Rules

## Commands

- Create order
- Authorize payment
- Retry failed payment
- Cancel unpaid order
- Mark order as paid after provider callback

## Atomic rules

- An order total must not change after payment is fully captured.
- Authorized amount must never exceed the order total.
- An order cannot enter `Paid` unless at least one successful authorization or capture exists.

## Lifecycle notes

- Payment provider callbacks can arrive later and out of order.
- Payment retries are allowed without recreating the order.
- Fraud review can temporarily pause settlement without changing order line items.

## Design concern

- The current team keeps `Order` and `PaymentAttempt` in one transaction because they are worried about inconsistent state.
