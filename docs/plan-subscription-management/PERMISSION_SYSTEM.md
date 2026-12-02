# Permission system

`Plan.modules` uses keys from the existing admin module catalog. Missing entries are allowed for backward compatibility; new plans created in the form send explicit enable/disable values.

In the store UI, `Sidebar` filters modules using plan access and subscription state. `AdminLayoutClient` redirects direct page visits when the plan or subscription blocks that route. On the server, existing `checkPermission` middleware checks the employee's existing permission first, then blocks inactive subscription states and explicitly disabled plan modules. `requirePlanFeature` applies equivalent subscription-state checks to the existing Store Editor and Pages APIs.

Plan availability is the maximum feature set. Individual role permissions can further restrict staff. Customers are not counted as staff. Super Admin APIs require the existing Super Admin session.

Enforced module access is limited to routes already protected by `checkPermission` or `requirePlanFeature`; review route middleware before adding a new store admin endpoint. CRUD-level plan permissions are not implemented because the application does not have a plan-specific CRUD permission shape.
