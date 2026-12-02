# System architecture

## Frontend

Next.js App Router renders `/super-admin/plans` and `/super-admin/subscriptions`. `PlanForm` edits existing catalog fields plus module and subscription pricing configuration. The subscription page calls the existing Super Admin API client. Store admin navigation and route handling reuse `adminModules.js`, the existing sidebar, and the admin layout's route map.

## Backend

Express mounts plan and subscription operations under the authenticated `/super-admin` router. `superAdminController.js` validates plan and assignment changes. Plan limits remain in `utils/planLimits.js`; existing permission middleware enforces both user permissions and plan module availability. The minute expiry job uses `withLeaderLock` and unscoped platform queries.

## Permission flow

The host selects a tenant in `resolveStore`; AsyncLocalStorage scopes store data. A store admin request passes authentication, the existing role permission check, then the plan module and subscription-state check. UI visibility and direct page redirects mirror this decision, but backend checks are authoritative. A missing legacy subscription snapshot retains existing access behavior for backward compatibility.

## Store isolation

Store-owned resource counts execute inside the current tenant context, and existing tenant scope filters queries. Super Admin subscription queries run on the platform host with platform scope. Assignment endpoints accept a store ID only behind Super Admin authentication and load that store explicitly. Store admins never receive the cross-store subscription list.
