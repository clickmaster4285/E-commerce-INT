# Resource limits

`Plan.limits` is the existing limit configuration. `null` means unlimited; zero is a valid cap. Usage reads the current tenant's existing records.

| Resource | Count model | Create enforcement |
|---|---|---|
| Products | Product | Existing product controller check |
| Staff accounts | Employee | Existing employee controller check |
| Orders | Order | Checkout order placement |
| Chats | ChatConversation | Guest and customer conversation creation |
| Leads | Lead | Lead creation |
| Quotes | Quote | Quote creation |
| Invoices | Invoice | Invoice creation |

When usage reaches the cap, further supported creation returns HTTP 403 with `PLAN_LIMIT_REACHED`. Existing records remain. Product and staff usage are the only usage values currently surfaced by their pre-existing flows; a consolidated usage detail panel is not implemented.

Counts are tenant-scoped. Customers are stored in a separate Customer model and do not affect staff limits. Counts and subsequent writes are not a single atomic reservation, so simultaneous create requests at the boundary can race; use a transactional/atomic quota reservation if strict concurrency guarantees become necessary.
