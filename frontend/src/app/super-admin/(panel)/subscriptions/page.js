"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { superAdminApi } from "@/apis/superadmin/superAdminApi";
import { showSubscriptionActionToast } from "@/components/superadmin/SubscriptionActionToast";
import { PageHeader, Card, CardBody, CardHeader, Button, TextInput, SelectInput, StatusBadge, Alert, Badge, DropdownMenu, EmptyState } from "@/components/superadmin/ui";

const STATUSES = ["active", "trial", "expiring_soon", "pending_payment", "expired", "suspended", "cancelled"];
const PAYMENT_STATUSES = ["paid", "pending", "failed", "unverified", "refunded", "not_required"];
const money = (p) => `${p?.currency || "PKR"} ${Number(p?.price || 0).toLocaleString()}`;
const dateLabel = (d) => d ? new Date(d).toLocaleDateString() : "No expiry";
const paymentLabel = (value) => ({ paid: "Paid", pending: "Pending", failed: "Failed", refunded: "Refunded", not_required: "Not required" }[value] || "Unverified");
const paymentTone = (value) => ({ paid: "success", pending: "warning", failed: "danger", refunded: "neutral", not_required: "neutral" }[value] || "warning");

export default function SubscriptionsPage() {
  const qc = useQueryClient();
  const [filters, setFilters] = useState({ search: "", planId: "", status: "", paymentStatus: "", sort: "expiry_asc", page: 1 });
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => { const timer = setTimeout(() => setSearchQuery(filters.search.trim()), 250); return () => clearTimeout(timer); }, [filters.search]);

  const plansQ = useQuery({ queryKey: ["superadmin-plans"], queryFn: () => superAdminApi.listPlans(), staleTime: 30_000 });
  const subsQ = useQuery({
    queryKey: ["superadmin-subscriptions", { ...filters, search: searchQuery }],
    queryFn: () => superAdminApi.listSubscriptions({ limit: 20, ...filters, search: searchQuery || undefined }),
    staleTime: 20_000,
  });
  const allPlans = plansQ.data?.data?.items || [];
  const items = subsQ.data?.data?.items || [];
  const summary = subsQ.data?.data?.summary || {};
  const pages = subsQ.data?.data?.pages || 1;
  const recurringValue = (summary.verifiedMonthlyRecurringByCurrency || []).map((row) => `${row.currency} ${Number(row.total).toLocaleString()}`).join(" · ") || "0";
  const action = useMutation({
    mutationFn: ({ storeId, action: actionName, ...payload }) => superAdminApi.updateSubscription(storeId, { action: actionName, ...payload }),
    onSuccess: (result) => { toast.success(result.message || "Subscription updated."); qc.invalidateQueries({ queryKey: ["superadmin-subscriptions"] }); qc.invalidateQueries({ queryKey: ["superadmin-stores"] }); },
    onError: (err) => { toast.error(err?.response?.data?.message || "Could not update the subscription."); },
  });

  const recordPayment = (row) => {
    showSubscriptionActionToast({ title: `Verify payment · ${row.storeName}`, description: "Confirm the payment was received, then enter its reference.", inputLabel: "Payment reference", confirmLabel: "Verify payment", onConfirm: (paymentReference) => {
      if (!paymentReference.trim()) return toast.error("Enter the received payment reference.");
      action.mutate({ storeId: row.id, action: "record_payment", paymentVerified: true, paymentReference: paymentReference.trim() });
    } });
  };
  const renew = (row) => {
    const paid = Number(row.subscription?.price ?? row.plan?.price) > 0;
    showSubscriptionActionToast({ title: `Renew subscription · ${row.storeName}`, description: paid ? "Enter the received renewal payment reference to continue." : "This free subscription will be renewed.", inputLabel: paid ? "Renewal payment reference" : undefined, confirmLabel: "Renew subscription", onConfirm: (paymentReference) => {
      if (paid && !paymentReference.trim()) return toast.error("Enter the received renewal payment reference.");
      action.mutate({ storeId: row.id, action: "renew", paymentVerified: paid, paymentReference: paid ? paymentReference.trim() : "free-renewal" });
    } });
  };
  const extend = (row) => {
    showSubscriptionActionToast({ title: `Extend subscription · ${row.storeName}`, description: "Choose how many days to add to the current expiry date (1–3650).", inputLabel: "Days to extend", initialValue: "30", inputType: "number", confirmLabel: "Extend expiry", onConfirm: (value) => {
      const days = Number(value);
      if (!Number.isInteger(days) || days < 1 || days > 3650) return toast.error("Enter a whole number from 1 to 3650 days.");
      action.mutate({ storeId: row.id, action: "extend", days });
    } });
  };
  const confirmStatusAction = (row, actionName) => {
    const label = `${actionName[0].toUpperCase()}${actionName.slice(1)} subscription`;
    showSubscriptionActionToast({ title: `${label} · ${row.storeName}`, description: actionName === "cancel" ? "This will cancel the store’s current subscription." : `This will ${actionName} the store’s current subscription.`, confirmLabel: label, danger: actionName === "cancel" || actionName === "suspend", onConfirm: () => action.mutate({ storeId: row.id, action: actionName }) });
  };

  const filterChange = (key, value) => setFilters((current) => ({ ...current, [key]: value, page: 1 }));

  return <div className="space-y-4">
    <PageHeader title="Store Subscriptions" description="Assign plans, monitor subscription status and manage renewals for all stores." actions={<><Button variant="primary" href="/super-admin/subscriptions/assign">Assign Plan</Button><Button variant="secondary" icon={RefreshCw} onClick={() => { qc.invalidateQueries({ queryKey: ["superadmin-subscriptions"] }); qc.invalidateQueries({ queryKey: ["superadmin-plans"] }); }}>Refresh</Button></>} />

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{[["Total subscriptions", summary.total ?? "—"], ["Active subscriptions", summary.active ?? "—"], ["Expiring soon", summary.expiringSoon ?? "—"], ["Pending payments", summary.pendingPayment ?? "—"], ["Verified recurring revenue", recurringValue]].map(([label, value]) => <Card key={label} className="min-h-[88px]"><CardBody className="p-4"><p className="text-xs text-fg-muted">{label}</p><p className="mt-1 text-xl font-semibold leading-6 text-fg">{value}</p>{label === "Verified recurring revenue" && <p className="mt-0.5 text-[10px] text-fg-muted">Monthly equivalent · grouped by currency</p>}</CardBody></Card>)}</div>

    <Card>
      <CardHeader title="All subscriptions" description={`${subsQ.data?.data?.total ?? "—"} stores · filter, sort and manage existing plans.`} />
      <CardBody className="space-y-3 p-4">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          <div className="relative"><Search size={14} className="pointer-events-none absolute start-3 top-[34px] text-fg-muted" /><TextInput label="Search store" value={filters.search} onChange={(event) => filterChange("search", event.target.value)} placeholder="Store name or email" className="ps-8" /></div>
          <SelectInput label="Plan" value={filters.planId} onChange={(event) => filterChange("planId", event.target.value)}><option value="">All plans</option>{allPlans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}{plan.status === "inactive" ? " (inactive)" : ""}</option>)}</SelectInput>
          <SelectInput label="Subscription status" value={filters.status} onChange={(event) => filterChange("status", event.target.value)}><option value="">All statuses</option>{STATUSES.map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}</SelectInput>
          <SelectInput label="Payment status" value={filters.paymentStatus} onChange={(event) => filterChange("paymentStatus", event.target.value)}><option value="">All payments</option>{PAYMENT_STATUSES.map((status) => <option key={status} value={status}>{paymentLabel(status)}</option>)}</SelectInput>
          <SelectInput label="Expiry date" value={filters.sort} onChange={(event) => filterChange("sort", event.target.value)}><option value="expiry_asc">Soonest first</option><option value="expiry_desc">Latest first</option></SelectInput>
        </div>
        {subsQ.isError && <Alert tone="danger">Could not load subscriptions. Refresh to try again.</Alert>}
        <div className="overflow-x-auto"><table className="w-full min-w-[950px] text-left text-[13px]"><thead className="border-b border-line bg-subtle text-[11px] font-semibold uppercase tracking-wide text-fg-muted"><tr>{["Store", "Plan", "Price", "Billing period", "Start date", "Expiry date", "Payment", "Subscription", "Actions"].map((label) => <th key={label} className="px-3 py-2.5">{label}</th>)}</tr></thead><tbody className="divide-y divide-line">{items.map((row) => {
          const payStatus = row.subscription?.paymentStatus || "unverified";
          const subStatus = row.status || row.subscription?.status || "pending_payment";
          const actionItems = [
            { label: "View details", href: `/super-admin/subscriptions/${row.id}` },
            { label: "Change plan", href: `/super-admin/subscriptions/assign?storeId=${row.id}` },
            { label: "Renew subscription", onClick: () => renew(row), disabled: ["cancelled", "suspended"].includes(subStatus) },
            { label: "Extend expiry", onClick: () => extend(row), disabled: !row.subscription?.endDate || (Number(row.subscription?.price) > 0 && payStatus !== "paid" && subStatus !== "trial"), hint: "Verify payment before extending this paid subscription." },
            ...(payStatus === "pending" || payStatus === "failed" ? [{ label: "Record payment", onClick: () => recordPayment(row) }] : []),
            { separator: true },
            ...(subStatus === "active" || subStatus === "expiring_soon" || subStatus === "trial" ? [{ label: "Suspend", onClick: () => confirmStatusAction(row, "suspend") }] : []),
            ...(["suspended", "pending_payment", "expired"].includes(subStatus) && (payStatus === "paid" || payStatus === "not_required") ? [{ label: "Reactivate", onClick: () => confirmStatusAction(row, "reactivate") }] : []),
            ...(!["cancelled", "expired"].includes(subStatus) ? [{ label: "Cancel subscription", tone: "danger", onClick: () => confirmStatusAction(row, "cancel") }] : []),
          ];
          return <tr key={row.id} className="hover:bg-subtle/60"><td className="px-3 py-3"><Link href={`/super-admin/subscriptions/${row.id}`} className="font-semibold text-accent hover:underline">{row.storeName}</Link><p className="text-[11px] text-fg-muted">{row.ownerEmail || row.email}</p></td><td className="px-3 py-3"><span className="font-medium text-fg">{row.plan?.name || "—"}</span><p className="text-[11px] text-fg-muted">{row.subscription?.billingInterval || row.plan?.billingInterval || "—"}</p></td><td className="px-3 py-3 whitespace-nowrap">{money(row.subscription ? { price: row.subscription.price, currency: row.subscription.currency } : row.plan)}</td><td className="px-3 py-3">{row.subscription?.billingInterval || row.plan?.billingInterval || "—"}</td><td className="px-3 py-3 whitespace-nowrap text-xs">{dateLabel(row.subscription?.startDate)}</td><td className="px-3 py-3 whitespace-nowrap text-xs">{dateLabel(row.subscription?.endDate)}</td><td className="px-3 py-3"><Badge tone={paymentTone(payStatus)} dot={false}>{paymentLabel(payStatus)}</Badge></td><td className="px-3 py-3"><StatusBadge value={subStatus} /></td><td className="px-3 py-3"><DropdownMenu label={`Actions for ${row.storeName}`} items={actionItems} /></td></tr>;
        })}{!items.length && <tr><td colSpan={9} className="px-3 py-8">{subsQ.isLoading ? <p className="text-center text-sm text-fg-muted">Loading subscriptions…</p> : <EmptyState icon={Building2} title="No subscriptions found" description="Try a different search or filter, or assign a plan to a store." />}</td></tr>}</tbody></table></div>
        <div className="flex items-center justify-between border-t border-line pt-3 text-xs text-fg-muted"><span>Page {subsQ.data?.data?.page || filters.page} of {pages}</span><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={filters.page <= 1 || subsQ.isFetching} onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}>Previous</Button><Button size="sm" variant="secondary" disabled={filters.page >= pages || subsQ.isFetching} onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}>Next</Button></div></div>
      </CardBody>
    </Card>
  </div>;
}
