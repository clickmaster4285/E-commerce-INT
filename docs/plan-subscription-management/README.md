# Plan and subscription management

## Overview

This feature extends the existing `Plan` catalog and `Store.planId` relationship. The current subscription snapshot is embedded in `Store.subscription`; Super Admin lifecycle actions are recorded in the existing `SuperAdminActivity` collection. No parallel Plan, Subscription, Payment, Permission, or history model was added.

The Super Admin can create plans with prices, billing intervals, trial days, setup fee, resource caps, supported module switches and existing feature flags. The subscriptions page assigns a plan to a store and permits suspension, reactivation, payment recording, renewal and cancellation.

## Workflow

1. Open **Plans** and create a plan. Choose the modules and resource caps, then save.
2. Open **Store Subscriptions**, select a registered store and active plan, then assign it.
3. Free plans activate on assignment. Paid plans start pending payment and protected access remains blocked.
4. Record a received manual payment with a reference to activate a paid subscription.
5. Suspend, reactivate, renew or cancel from the subscription table. Every lifecycle action is audited.

## Runtime behavior

Store navigation hides plan-disabled modules. Store admin pages redirect to Access denied when the current plan or subscription blocks them. Backend `checkPermission` and `requirePlanFeature` middleware enforce the same restriction on protected APIs. Existing user-role permissions still apply; plan access is an additional ceiling. The subscription detail view shows current owner, plan, module access, usage and audit timeline.

Product, staff, order, chat, lead, quote and invoice caps are checked by the existing resource-limit helper at the supported creation points. Expiry is processed by a leader-locked minute scheduler. Expiration restricts access and preserves store data.

## Current limits

The project has no SaaS billing gateway or invoice ledger. Payment recording is manual and requires an operator confirmation plus a reference; it does not create a gateway payment or invoice. The subscription summary reports a normalized monthly recurring plan value by currency for active subscriptions with manually verified payment; it is not collected revenue. Subscription detail pages, payment reconciliation, automated expiry notifications, scheduled plan changes, refunds and full revenue reports are not implemented. Read [IMPLEMENTATION_CHANGELOG.md](IMPLEMENTATION_CHANGELOG.md) for the verified scope.
