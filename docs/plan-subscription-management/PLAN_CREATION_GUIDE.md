# Plan creation guide

1. Open Super Admin → Plans → Create plan.
2. Enter a unique plan name, internal description, optional public description, status and display order.
3. Set nonnegative price, ISO currency code, and an existing billing interval. Set trial days (0–365) and optional setup fee.
4. Choose unlimited or capped values for products, staff, orders, chats, leads, quotes and invoices.
5. In Module access, enable only the existing store admin areas included in the plan. Category controls support enabling/disabling a whole group.
6. Configure existing POS and Store Editor feature switches; preview the price, interval and limits; save.

The backend rejects duplicate names, invalid intervals, invalid caps, invalid module keys and malformed module settings. An inactive plan cannot be newly assigned. Existing stores retain an inactive plan until an administrator changes it.

The current module catalog is sourced from `frontend/src/lib/adminModules.js`. Per-module CRUD levels are not supported by this application; role permissions continue to govern those actions.
