"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, CreditCard, Gauge, Store, Users } from "lucide-react";
import { toast } from "sonner";
import { superAdminApi } from "@/apis/superadmin/superAdminApi";
import { showSubscriptionActionToast } from "@/components/superadmin/SubscriptionActionToast";
import { PageHeader, Card, CardBody, Button, Alert, StatusBadge, Badge } from "@/components/superadmin/ui";

const money = (amount, currency) => `${currency || "PKR"} ${Number(amount || 0).toLocaleString()}`;
const date = (value) => value ? new Date(value).toLocaleString() : "No expiry";
const RESOURCE = { products: "Products", staff: "Staff accounts", orders: "Orders", chats: "Chats", leads: "Leads", quotes: "Quotes", invoices: "Invoices" };

export default function SubscriptionDetailPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ["superadmin-subscription", id], queryFn: () => superAdminApi.getSubscriptionDetail(id), enabled: Boolean(id) });
  const detail = query.data?.data;
  const change = useMutation({ mutationFn: (payload) => superAdminApi.updateSubscription(id, payload), onSuccess: (result) => { toast.success(result.message || "Subscription updated."); qc.invalidateQueries({ queryKey: ["superadmin-subscription", id] }); qc.invalidateQueries({ queryKey: ["superadmin-subscriptions"] }); }, onError: (err) => toast.error(err?.response?.data?.message || "Could not update the subscription.") });
  const perform = (action) => {
    const label = action === "activate" ? "Activate subscription" : action === "deactivate" ? "Deactivate subscription" : "Cancel subscription";
    const description = action === "activate"
      ? "Restore access for this paid, unexpired subscription?"
      : action === "deactivate"
        ? "Temporarily turn off access for this subscription? You can activate it again later."
        : "This will cancel the store’s current subscription.";
    showSubscriptionActionToast({
      title: `${label} · ${detail?.store?.name}`,
      description,
      confirmLabel: label,
      danger: action === "cancel",
      onConfirm: () => change.mutate({ action }),
    });
  };
  const recordPayment = () => {
    showSubscriptionActionToast({ title: `Verify payment · ${detail?.store?.name}`, description: "Confirm the payment was received, then enter its reference.", inputLabel: "Payment reference", confirmLabel: "Verify payment", onConfirm: (paymentReference) => {
      if (!paymentReference.trim()) return toast.error("Enter the received payment reference.");
      change.mutate({ action: "record_payment", paymentVerified: true, paymentReference: paymentReference.trim() });
    } });
  };
  const subscription = detail?.subscription || {};
  const plan = detail?.plan;
  const subscriptionStatus = subscription.status;
  const canDeactivate = ["active", "expiring_soon", "trial"].includes(subscriptionStatus);
  const canActivate = subscriptionStatus === "suspended"
    && ["paid", "not_required"].includes(subscription.paymentStatus)
    && (!subscription.endDate || new Date(subscription.endDate) > new Date());

  if (query.isLoading) return <div className="p-8 text-sm text-fg-muted">Loading subscription…</div>;
  if (!detail) return <div className="space-y-4"><PageHeader title="Subscription unavailable" description={query.error?.response?.data?.message || "The store or subscription could not be found."} backHref="/super-admin/subscriptions" backLabel="Back to subscriptions" /><Button variant="secondary" href="/super-admin/subscriptions">Return to subscriptions</Button></div>;

  return <div className="space-y-5">
    <PageHeader title={detail.store.name} description="Store subscription, module access, usage and administrative history." backHref="/super-admin/subscriptions" backLabel="Subscriptions" actions={<Button variant="secondary" icon={ArrowLeft} href="/super-admin/subscriptions">All subscriptions</Button>} />
    {change.isError && <Alert tone="danger">{change.error?.response?.data?.message || "The subscription could not be updated."}</Alert>}
    <div className="grid gap-4 lg:grid-cols-3">
      <Card><CardBody><div className="flex items-center gap-2 text-fg-muted"><Store size={16} /><h2 className="text-sm font-semibold text-fg">Store</h2></div><p className="mt-3 font-semibold">{detail.store.name}</p><p className="text-sm text-fg-muted">{detail.store.owner?.name || "Owner unavailable"} · {detail.store.owner?.email || detail.store.email}</p><p className="mt-2 text-xs text-fg-muted">{detail.store.subdomain || "No subdomain"} · Store {detail.store.status || "unknown"}</p></CardBody></Card>
      <Card><CardBody><div className="flex items-center gap-2 text-fg-muted"><CreditCard size={16} /><h2 className="text-sm font-semibold text-fg">Current subscription</h2></div><p className="mt-3 font-semibold">{plan?.name || "—"}</p><p className="text-lg font-bold">{money(subscription.price ?? plan?.price, subscription.currency || plan?.currency)} <span className="text-xs font-medium text-fg-muted">/ {subscription.billingInterval || plan?.billingInterval}</span></p><div className="mt-2 flex flex-wrap gap-2"><StatusBadge value={subscription.status} /><Badge tone={subscription.paymentStatus === "paid" ? "success" : subscription.paymentStatus === "failed" ? "danger" : subscription.paymentStatus === "pending" ? "warning" : "neutral"} dot={false}>Payment: {String(subscription.paymentStatus || "unverified").replace("_", " ")}</Badge></div><p className="mt-2 text-xs text-fg-muted">{date(subscription.startDate)} – {date(subscription.endDate)}</p><p className="mt-1 text-xs text-fg-muted">{subscription.paymentReference ? `Reference: ${subscription.paymentReference}` : "No payment reference recorded"}</p>{subscription.internalNotes && <p className="mt-3 border-t border-line pt-2 text-xs text-fg-muted">Admin notes: {subscription.internalNotes}</p>}</CardBody></Card>
      <Card><CardBody><div className="flex items-center gap-2 text-fg-muted"><CalendarDays size={16} /><h2 className="text-sm font-semibold text-fg">Subscription actions</h2></div><div className="mt-3 flex flex-wrap gap-2">{subscription.paymentStatus === "pending" && <Button size="sm" variant="primary" onClick={recordPayment}>Record payment</Button>}{canDeactivate && <Button size="sm" variant="secondary" loading={change.isPending} onClick={() => perform("deactivate")}>Deactivate</Button>}{canActivate && <Button size="sm" variant="primary" loading={change.isPending} onClick={() => perform("activate")}>Activate</Button>}{!["cancelled", "expired"].includes(subscriptionStatus) && <Button size="sm" variant="danger" loading={change.isPending} onClick={() => perform("cancel")}>Cancel subscription</Button>}</div><p className="mt-3 text-xs text-fg-muted">Plan changes can be made from the Assign or change a plan form.</p></CardBody></Card>
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      <Card><CardBody><div className="mb-3 flex items-center gap-2"><Gauge size={17} className="text-fg-muted" /><h2 className="text-sm font-semibold">Resource usage</h2></div><div className="space-y-3">{Object.entries(detail.resourceUsage || {}).map(([key, item]) => { const label = RESOURCE[key] || key; const pct = item.limit == null ? 0 : Math.min(100, item.limit ? Math.round(item.used / item.limit * 100) : 100); return <div key={key}><div className="mb-1 flex justify-between text-xs"><span>{label}</span><span className="font-semibold tabular-nums">{item.used} / {item.limit == null ? "Unlimited" : item.limit}</span></div>{item.limit != null && <div className="h-1.5 overflow-hidden rounded-full bg-subtle"><div className={`h-full rounded-full ${pct >= 100 ? "bg-danger" : "bg-accent"}`} style={{ width: `${pct}%` }} /></div>}</div>; })}</div></CardBody></Card>
      <Card><CardBody><div className="mb-3 flex items-center gap-2"><Users size={17} className="text-fg-muted" /><h2 className="text-sm font-semibold">Modules & additional features</h2></div><div className="flex flex-wrap gap-2">{Object.entries(detail.modules || {}).map(([key, value]) => <Badge key={key} tone={value?.enabled ? "success" : "neutral"} dot={false}>{key.replace(/([A-Z])/g, " $1")} · {value?.enabled ? "Enabled" : "Disabled"}</Badge>)}{!Object.keys(detail.modules || {}).length && <p className="text-sm text-fg-muted">This legacy plan has no explicit module switches.</p>}</div><div className="mt-3 flex flex-wrap gap-2">{Object.entries(plan?.features || {}).filter(([, value]) => value === true || value === "advanced").map(([key]) => <Badge key={key} tone="accent" dot={false}>{key.replace(/([A-Z])/g, " $1")}</Badge>)}{!Object.entries(plan?.features || {}).some(([, value]) => value === true || value === "advanced") && <span className="text-xs text-fg-muted">No additional feature flags enabled.</span>}</div></CardBody></Card>
    </div>
    <Card><CardBody><h2 className="mb-3 text-sm font-semibold">Subscription timeline</h2><ol className="space-y-3">{(detail.timeline || []).map((event) => <li key={event.id} className="border-s-2 border-line ps-3"><p className="text-sm font-medium">{event.action}</p><p className="text-xs text-fg-muted">{event.description || "Subscription event"} · {date(event.at)}</p></li>)}{!detail.timeline?.length && <li className="py-5 text-center text-sm text-fg-muted">No subscription events recorded yet.</li>}</ol><p className="mt-4 border-t border-line pt-3 text-xs text-fg-muted">No SaaS invoice or gateway transaction records exist for this subscription.</p></CardBody></Card>
    <Link href="/super-admin/subscriptions" className="sr-only">Back to store subscriptions</Link>
  </div>;
}
