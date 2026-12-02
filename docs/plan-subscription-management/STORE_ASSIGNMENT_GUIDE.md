# Store assignment guide

1. Open Super Admin → Store Subscriptions.
2. Search for a store by its name/email, select the store, and choose an active plan.
3. Set the start date and optional internal note. Confirm the displayed price and module count.
4. Assign. This updates the store's existing `planId` and optional `subscription` snapshot, and records the assignment in Super Admin activity.

Free plan assignments activate immediately. Paid plans become `pending_payment`, with payment status `pending`; paid access remains restricted. Use **Record payment** only after receipt and verification, and provide the payment reference. This is a manual operator record, not a gateway transaction. Assignment changes the store's one current subscription snapshot; prior changes remain in Super Admin activity history.

The store selector displays up to 50 matching stores per request. If a store is outside the current result page, search by a specific name or email.
