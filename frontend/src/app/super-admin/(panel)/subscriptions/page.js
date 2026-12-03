"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, RefreshCw, Search } from "lucide-react";
import { superAdminApi } from "@/apis/superadmin/superAdminApi";
import { PageHeader, Card, CardBody, CardHeader, Button, TextInput, SelectInput, StatusBadge, Alert, Badge, DropdownMenu, EmptyState } from "@/components/superadmin/ui";

const STATUSES = ["active", "trial", "expiring_soon", "pending_payment", "expired", "suspended", "cancelled"];
const PAYMENT_STATUSES = ["paid", "pending", "failed", "unverified", "refunded", "not_required"];
const LIMITS = [["maxProducts", "Products"], ["maxStaffAccounts", "Staff"], ["maxOrders", "Orders"], ["maxChats", "Chats"], ["maxLeads", "Leads"], ["maxQuotes", "Quotes"], ["maxInvoices", "Invoices"]];

const money = (p) => `${p?.currency || "PKR"} ${Number(p?.price || 0).toLocaleString()}`;
const dateLabel = (d) => d ? new Date(d).toLocaleDateString() : "No expiry";
const paymentLabel = (value) => ({ paid: "Paid", pending: "Pending", failed: "Failed", refunded: "Refunded", not_required: "Not required" }[value] || "Unverified");
const paymentTone = (value) => ({ paid: "success", pending: "warning", failed: "danger", refunded: "neutral", not_required: "neutral" }[value] || "warning");
const expiryFor = (start, interval) => {
  if (!start || ["lifetime", "one_time"].includes(interval)) return "";
  const date = new Date(`${start}T12:00:00`);
  const days = { weekly: 7, biweekly: 14, monthly: 30, quarterly: 91, semiannual: 182, yearly: 365, biennial: 730 }[interval];
  if (!days) return "";
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
};
const monthlyPrice = (plan) => {
  const factor = { weekly: 4.345, biweekly: 2.1725, monthly: 1, quarterly: 1 / 3, semiannual: 1 / 6, yearly: 1 / 12, biennial: 1 / 24 }[plan?.billingInterval] || 0;
  return Number(plan?.price || 0) * factor;
};

export default function SubscriptionsPage() {
  const qc = useQueryClient();
  const [assignOpen, setAssignOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [storeSearch, setStoreSearch] = useState("");
  const [storeSearchQuery, setStoreSearchQuery] = useState("");
  const [storeMenuOpen, setStoreMenuOpen] = useState(false);
  const [selectedStore, setSelectedStore] = useState(null);
  const [form, setForm] = useState({ planId: "", startDate: new Date().toISOString().slice(0, 10), endDate: "", status: "auto", paymentStatus: "pending", paymentReference: "", paymentVerified: false, notes: "" });
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [filters, setFilters] = useState({ search: "", planId: "", status: "", paymentStatus: "", sort: "expiry_asc", page: 1 });
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => { const timer = setTimeout(() => setStoreSearchQuery(storeSearch.trim()), 250); return () => clearTimeout(timer); }, [storeSearch]);
  useEffect(() => { const timer = setTimeout(() => setSearchQuery(filters.search.trim()), 250); return () => clearTimeout(timer); }, [filters.search]);

  const storesQ = useQuery({ queryKey: ["superadmin-stores", "subscription-picker", storeSearchQuery], queryFn: () => superAdminApi.listStores({ limit: 50, search: storeSearchQuery }), enabled: assignOpen, staleTime: 30_000 });
  const plansQ = useQuery({ queryKey: ["superadmin-plans"], queryFn: () => superAdminApi.listPlans(), staleTime: 30_000 });
  const subsQ = useQuery({
    queryKey: ["superadmin-subscriptions", { ...filters, search: searchQuery }],
    queryFn: () => superAdminApi.listSubscriptions({ limit: 20, ...filters, search: searchQuery || undefined }),
    staleTime: 20_000,
  });
  const stores = storesQ.data?.data?.items || [];
  const allPlans = plansQ.data?.data?.items || [];
  const plans = allPlans.filter((plan) => plan.status === "active");
  const selectedPlan = plans.find((plan) => String(plan.id) === form.planId);
  const selectedStoreName = selectedStore?.store_name || selectedStore?.storeName || "Selected store";
  const currentPlanId = selectedStore?.planId || selectedStore?.plan?.id || selectedStore?.plan?._id;
  const selectedCurrentPlan = allPlans.find((plan) => String(plan.id || plan._id) === String(currentPlanId)) || selectedStore?.plan || null;
  const currentPlan = selectedCurrentPlan ? { ...selectedCurrentPlan, ...(selectedStore?.plan || {}), modules: selectedCurrentPlan.modules, limits: selectedCurrentPlan.limits, features: selectedCurrentPlan.features } : null;
  const items = subsQ.data?.data?.items || [];
  const summary = subsQ.data?.data?.summary || {};
  const pages = subsQ.data?.data?.pages || 1;
  const recurringValue = (summary.verifiedMonthlyRecurringByCurrency || []).map((row) => `${row.currency} ${Number(row.total).toLocaleString()}`).join(" · ") || "0";
  const effectiveEnd = form.endDate || (form.status === "trial" && selectedPlan?.trialDays ? (() => { const d = new Date(`${form.startDate}T12:00:00`); d.setDate(d.getDate() + Number(selectedPlan.trialDays)); return d.toISOString().slice(0, 10); })() : expiryFor(form.startDate, selectedPlan?.billingInterval));
  const isPaid = Number(selectedPlan?.price) > 0;
  const currentModules = new Set(Object.entries(currentPlan?.modules || {}).filter(([, value]) => value?.enabled).map(([key]) => key));
  const nextModules = new Set(Object.entries(selectedPlan?.modules || {}).filter(([, value]) => value?.enabled).map(([key]) => key));
  const addedModules = [...nextModules].filter((key) => !currentModules.has(key));
  const removedModules = [...currentModules].filter((key) => !nextModules.has(key));

  const assignment = useMutation({
    mutationFn: ({ storeId, payload }) => superAdminApi.assignStorePlan(storeId, payload),
    onSuccess: (result) => {
      setNotice(result.message || "Plan assigned."); setError(""); setAssignOpen(false); setStep(1); setSelectedStore(null); setStoreSearch("");
      setForm({ planId: "", startDate: new Date().toISOString().slice(0, 10), endDate: "", status: "auto", paymentStatus: "pending", paymentReference: "", paymentVerified: false, notes: "" });
      qc.invalidateQueries({ queryKey: ["superadmin-subscriptions"] }); qc.invalidateQueries({ queryKey: ["superadmin-stores"] });
    },
    onError: (err) => { setError(err?.response?.data?.message || "Plan assignment failed."); setNotice(""); },
  });

  const action = useMutation({
    mutationFn: ({ storeId, action: actionName, ...payload }) => superAdminApi.updateSubscription(storeId, { action: actionName, ...payload }),
    onSuccess: (result) => { setNotice(result.message || "Subscription updated."); setError(""); qc.invalidateQueries({ queryKey: ["superadmin-subscriptions"] }); qc.invalidateQueries({ queryKey: ["superadmin-stores"] }); },
    onError: (err) => { setError(err?.response?.data?.message || "Could not update the subscription."); setNotice(""); },
  });

  const selectStore = (store) => { setSelectedStore(store); setStoreSearch(store.store_name); setStoreMenuOpen(false); setStep(2); };
  const beginAssignment = (store = null) => {
    setError(""); setNotice(""); setSelectedStore(store); setStoreSearch(store?.store_name || store?.storeName || ""); setForm((current) => ({ ...current, planId: "", endDate: "", status: "auto", paymentStatus: "pending", paymentReference: "", paymentVerified: false }));
    setStep(store ? 2 : 1); setAssignOpen(true);
  };
  const choosePlan = (planId) => {
    const plan = plans.find((item) => String(item.id) === String(planId));
    setForm((current) => ({ ...current, planId: String(planId), endDate: "", status: "auto", paymentStatus: Number(plan?.price) > 0 ? "pending" : "not_required", paymentVerified: false, paymentReference: "" }));
  };
  const confirmAssignment = (event) => {
    event.preventDefault(); setError("");
    if (!selectedStore?.id || !selectedPlan) { setError("Select a store and an active plan before continuing."); return; }
    if (!form.startDate || (selectedPlan.billingInterval === "custom" && !form.endDate)) { setError("Enter a valid subscription start and end date."); return; }
    if (form.endDate && new Date(`${form.endDate}T00:00:00`) <= new Date(`${form.startDate}T00:00:00`)) { setError("Expiry date must be after the start date."); return; }
    if (form.status === "trial" && !selectedPlan.trialDays) { setError("This plan does not include a trial period."); return; }
    if (form.paymentStatus === "paid" && (!form.paymentVerified || !form.paymentReference.trim())) { setError("Confirm the payment was received and enter its reference before marking it verified."); return; }
    if (isPaid && form.status === "active" && form.paymentStatus !== "paid") { setError("A paid plan can only be activated after payment is verified."); return; }
    const nextStatus = form.status === "auto" ? (isPaid && form.paymentStatus !== "paid" ? "pending_payment" : "active") : form.status;
    const newMonthly = monthlyPrice(selectedPlan);
    const oldMonthly = monthlyPrice(currentPlan);
    const comparison = !currentPlan ? "New assignment" : currentPlan.currency !== selectedPlan.currency ? "Plan change" : newMonthly > oldMonthly ? "Upgrade" : newMonthly < oldMonthly ? "Downgrade" : "Plan change";
    const paymentText = form.paymentStatus === "paid" ? "Payment verified" : isPaid ? `Payment ${paymentLabel(form.paymentStatus).toLowerCase()}; access awaits verification` : "Free assignment; no payment required";
    const endText = form.status === "trial" ? effectiveEnd : (effectiveEnd || "No expiry");
    const confirm = window.confirm(`${comparison}: ${selectedStoreName}\n\nCurrent plan: ${currentPlan?.name || "None"}${currentPlan ? ` · ${money(currentPlan)}` : ""}\nNew plan: ${selectedPlan.name} · ${money(selectedPlan)} / ${selectedPlan.billingInterval}\nStatus: ${nextStatus.replace("_", " ")} · ${paymentText}\nStart: ${form.startDate}\nExpiry: ${endText}\n\nThis updates the store's existing subscription. Store data is retained. Confirm assignment?`);
    if (!confirm) return;
    assignment.mutate({ storeId: selectedStore.id, payload: { planId: form.planId, startDate: form.startDate, endDate: form.endDate || undefined, status: nextStatus, paymentStatus: form.paymentStatus, paymentVerified: form.paymentStatus === "paid" && form.paymentVerified, paymentReference: form.paymentReference.trim(), internalNotes: form.notes } });
  };

  const recordPayment = (row) => {
    const paymentReference = window.prompt("Enter the received payment reference:");
    if (!paymentReference?.trim() || !window.confirm(`Confirm payment was received and verified for ${row.storeName}?`)) return;
    action.mutate({ storeId: row.id, action: "record_payment", paymentVerified: true, paymentReference: paymentReference.trim() });
  };
  const renew = (row) => {
    const paid = Number(row.subscription?.price ?? row.plan?.price) > 0;
    const paymentReference = paid ? window.prompt("Enter the received renewal payment reference:") : "free-renewal";
    if (!paymentReference?.trim() || !window.confirm(`Renew ${row.storeName}'s subscription?`)) return;
    action.mutate({ storeId: row.id, action: "renew", paymentVerified: paid, paymentReference: paymentReference.trim() });
  };
  const extend = (row) => {
    const days = Number(window.prompt("How many days should expiry be extended?", "30"));
    if (!Number.isInteger(days) || days < 1 || days > 3650 || !window.confirm(`Extend ${row.storeName}'s subscription by ${days} days?`)) return;
    action.mutate({ storeId: row.id, action: "extend", days });
  };
  const confirmStatusAction = (row, actionName) => {
    if (window.confirm(`${actionName[0].toUpperCase()}${actionName.slice(1)} ${row.storeName}'s subscription?`)) action.mutate({ storeId: row.id, action: actionName });
  };

  const filterChange = (key, value) => setFilters((current) => ({ ...current, [key]: value, page: 1 }));
  const enabledModules = Object.entries(selectedPlan?.modules || {}).filter(([, value]) => value?.enabled).length;

  return <div className="space-y-4">
    <PageHeader title="Store Subscriptions" description="Assign plans, monitor subscription status and manage renewals for all stores." actions={<><Button variant="primary" onClick={() => beginAssignment()}>Assign Plan</Button><Button variant="secondary" icon={RefreshCw} onClick={() => { qc.invalidateQueries({ queryKey: ["superadmin-subscriptions"] }); qc.invalidateQueries({ queryKey: ["superadmin-plans"] }); }}>Refresh</Button></>} />
    {error && <Alert tone="danger" onDismiss={() => setError("")}>{error}</Alert>}{notice && <Alert tone="success" onDismiss={() => setNotice("")}>{notice}</Alert>}

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{[["Total subscriptions", summary.total ?? "—"], ["Active subscriptions", summary.active ?? "—"], ["Expiring soon", summary.expiringSoon ?? "—"], ["Pending payments", summary.pendingPayment ?? "—"], ["Verified recurring revenue", recurringValue]].map(([label, value]) => <Card key={label} className="min-h-[88px]"><CardBody className="p-4"><p className="text-xs text-fg-muted">{label}</p><p className="mt-1 text-xl font-semibold leading-6 text-fg">{value}</p>{label === "Verified recurring revenue" && <p className="mt-0.5 text-[10px] text-fg-muted">Monthly equivalent · grouped by currency</p>}</CardBody></Card>)}</div>

    {assignOpen && <Card>
      <CardHeader title="Assign or change a plan" description="This updates the selected store’s existing subscription; it does not create a second record." action={<button type="button" className="text-xs font-semibold text-fg-muted hover:text-fg" onClick={() => { setAssignOpen(false); setError(""); }}>Close</button>} />
      <CardBody className="space-y-4 p-4">
        <ol className="grid grid-cols-2 gap-2 md:grid-cols-4">{["Select store", "Select plan", "Subscription details", "Review & confirm"].map((label, i) => <li key={label} className={`rounded-lg px-3 py-2 text-xs ${step === i + 1 ? "bg-accent-soft font-semibold text-accent" : step > i + 1 ? "bg-subtle font-medium text-fg" : "bg-subtle text-fg-muted"}`}><span className="me-1.5">{i + 1}.</span>{label}</li>)}</ol>
        {step === 1 && <section className="max-w-2xl space-y-3">
          <h3 className="text-sm font-semibold text-fg">1. Find a store</h3>
          <div className="relative"><label htmlFor="store-search" className="mb-1.5 block text-xs font-medium text-fg">Store name or email</label><div className="relative"><Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-fg-muted" /><input id="store-search" role="combobox" aria-expanded={storeMenuOpen} aria-controls="store-search-results" value={storeSearch} onFocus={() => setStoreMenuOpen(true)} onChange={(event) => { setStoreSearch(event.target.value); setStoreMenuOpen(true); setSelectedStore(null); }} placeholder="Search registered stores…" className="sa-input ps-9" /></div>
            {storeMenuOpen && <div id="store-search-results" role="listbox" className="absolute inset-x-0 z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-line bg-card shadow-lg">{storesQ.isLoading ? <p className="p-3 text-sm text-fg-muted">Searching stores…</p> : stores.length ? stores.map((store) => <button type="button" role="option" aria-selected={selectedStore?.id === store.id} key={store.id} onClick={() => selectStore(store)} className="block w-full border-b border-line px-3 py-2.5 text-start last:border-0 hover:bg-subtle"><span className="block text-sm font-medium text-fg">{store.store_name}</span><span className="block text-xs text-fg-muted">{store.owner_name || store.owner_email || store.email} · {store.owner_email || store.email}</span></button>) : <p className="p-3 text-sm text-fg-muted">No stores found.</p>}</div>}
          </div>
          {selectedStore && <div className="grid gap-3 rounded-lg border border-line bg-subtle p-3 sm:grid-cols-2"><p className="text-xs"><span className="block text-fg-muted">Store</span><strong className="text-fg">{selectedStoreName}</strong></p><p className="text-xs"><span className="block text-fg-muted">Store owner</span><strong className="text-fg">{selectedStore.owner_name || selectedStore.ownerName || selectedStore.owner?.name || "Owner unavailable"}</strong></p><p className="text-xs"><span className="block text-fg-muted">Email</span><strong className="text-fg">{selectedStore.owner_email || selectedStore.ownerEmail || selectedStore.owner?.email || selectedStore.email}</strong></p><p className="text-xs"><span className="block text-fg-muted">Current plan & status</span><strong className="text-fg">{selectedStore.plan?.name || "No plan"}</strong> · {selectedStore.subscription?.status || "Unassigned"}</p></div>}
          <div className="flex justify-end"><Button variant="primary" disabled={!selectedStore} onClick={() => { setStep(2); setStoreMenuOpen(false); }}>Continue</Button></div>
        </section>}

        {step === 2 && <section className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-semibold text-fg">2. Choose an active plan</h3><p className="text-xs text-fg-muted">For {selectedStoreName} · choose a plan to see its limits and included modules.</p>{currentPlan && <p className="mt-1 text-xs text-fg-muted">Current plan: <strong className="text-fg">{currentPlan.name}</strong> · {money(currentPlan)} / {currentPlan.billingInterval} · {selectedStore?.subscription?.status || "assigned"}</p>}</div><button type="button" className="text-xs font-semibold text-accent" onClick={() => setStep(1)}>Change store</button></div>
          {plansQ.isLoading ? <p className="py-6 text-sm text-fg-muted">Loading plans…</p> : <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{plans.map((plan) => { const active = String(plan.id) === form.planId; const moduleCount = Object.values(plan.modules || {}).filter((module) => module?.enabled).length; return <button key={plan.id} type="button" onClick={() => choosePlan(plan.id)} className={`rounded-lg border p-3 text-start transition-colors ${active ? "border-accent bg-accent-soft ring-1 ring-accent" : "border-line hover:border-line-strong hover:bg-subtle"}`}><span className="flex items-start justify-between gap-2"><span className="text-sm font-semibold text-fg">{plan.name}</span><span className="text-xs font-semibold text-accent">{money(plan)}</span></span><span className="mt-1 block text-xs text-fg-muted">{plan.billingInterval} · {moduleCount} enabled modules</span><span className="mt-2 block text-[11px] text-fg-muted">{LIMITS.map(([key, label]) => `${label} ${plan.limits?.[key] == null ? "∞" : plan.limits[key]}`).join(" · ")}</span><span className="mt-1 block text-[11px] text-fg-muted">{[plan.features?.pos && "POS", plan.features?.storeEditor !== false && "Store editor", plan.features?.customDomain && "Custom domain"].filter(Boolean).join(" · ") || "Core store access"}</span></button>; })}</div>}
          <div className="flex justify-between"><Button variant="secondary" onClick={() => setStep(1)}>Back</Button><Button variant="primary" disabled={!selectedPlan} onClick={() => setStep(3)}>Continue</Button></div>
        </section>}

        {step === 3 && selectedPlan && <section className="space-y-3"><div><h3 className="text-sm font-semibold text-fg">3. Subscription details</h3><p className="text-xs text-fg-muted">{selectedPlan.name} · {money(selectedPlan)} / {selectedPlan.billingInterval}{isPaid ? " · Paid subscription" : " · Free assignment"}</p></div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <TextInput label="Subscription start date" type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} />
            <TextInput label={selectedPlan.billingInterval === "custom" ? "Expiry date (required)" : "Expiry date (optional)"} type="date" value={form.endDate || (form.status === "trial" ? effectiveEnd : "")} onChange={(event) => setForm({ ...form, endDate: event.target.value })} hint={selectedPlan.billingInterval === "custom" ? "Set the custom period end." : selectedPlan.billingInterval === "lifetime" ? "Lifetime plans have no automatic expiry." : "Leave blank to calculate from the billing cycle."} />
            <SelectInput label="Subscription status" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="auto">Automatic</option>{selectedPlan.trialDays > 0 && <option value="trial">Trial ({selectedPlan.trialDays} days)</option>}{isPaid && <option value="pending_payment">Pending payment</option>}{!isPaid || form.paymentStatus === "paid" ? <option value="active">Active</option> : null}</SelectInput>
            <SelectInput label="Payment status" value={form.paymentStatus} disabled={!isPaid} onChange={(event) => setForm({ ...form, paymentStatus: event.target.value, paymentVerified: event.target.value === "paid" ? form.paymentVerified : false, status: event.target.value === "paid" ? (form.status === "trial" ? "trial" : "active") : form.status === "active" ? "auto" : form.status })}>{isPaid ? <><option value="pending">Pending</option><option value="failed">Failed</option><option value="paid">Verified paid</option></> : <option value="not_required">Not required</option>}</SelectInput>
          </div>
          {form.paymentStatus === "paid" && isPaid && <div className="grid gap-3 rounded-lg border border-warning/30 bg-subtle p-3 md:grid-cols-2"><TextInput label="Payment reference" value={form.paymentReference} onChange={(event) => setForm({ ...form, paymentReference: event.target.value })} placeholder="Transaction or receipt reference" /><label className="flex items-center gap-2 self-end pb-2 text-xs text-fg"><input type="checkbox" checked={form.paymentVerified} onChange={(event) => setForm({ ...form, paymentVerified: event.target.checked })} />I confirm this payment was received and verified.</label></div>}
          <TextInput label="Internal admin notes" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Optional, visible to Super Admins only" />
          <div className="flex justify-between"><Button variant="secondary" onClick={() => setStep(2)}>Back</Button><Button variant="primary" onClick={() => { if (!form.startDate || (selectedPlan.billingInterval === "custom" && !form.endDate)) { setError("Enter a valid start date and custom expiry date."); return; } if (form.paymentStatus === "paid" && (!form.paymentVerified || !form.paymentReference.trim())) { setError("Verify the payment and enter its reference before continuing."); return; } setError(""); setStep(4); }}>Review assignment</Button></div>
        </section>}

        {step === 4 && selectedStore && selectedPlan && <section className="space-y-3">
          <div><h3 className="text-sm font-semibold text-fg">4. Review & confirm</h3><p className="text-xs text-fg-muted">Check the plan change and payment state before applying it.</p></div>
          <div className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryItem label="Store" value={`${selectedStoreName} · ${selectedStore.ownerEmail || selectedStore.owner_email || selectedStore.email || ""}`} />
            <SummaryItem label="Current plan" value={currentPlan?.name || "None"} />
            <SummaryItem label="New plan" value={`${selectedPlan.name} · ${money(selectedPlan)} / ${selectedPlan.billingInterval}`} />
            <SummaryItem label="Status" value={`${form.status === "auto" ? (isPaid && form.paymentStatus !== "paid" ? "Pending payment" : "Active") : form.status.replace("_", " ")} · ${paymentLabel(form.paymentStatus)}`} />
            <SummaryItem label="Start date" value={dateLabel(form.startDate)} />
            <SummaryItem label="Expiry date" value={dateLabel(form.status === "trial" ? effectiveEnd : (form.endDate || expiryFor(form.startDate, selectedPlan.billingInterval)))} />
            <SummaryItem label="Enabled modules" value={`${enabledModules} modules`} />
            <SummaryItem label="Payment reference" value={form.paymentStatus === "paid" ? form.paymentReference : "Not recorded"} />
          </div>
          {currentPlan && <div className="rounded-lg bg-subtle p-3 text-xs text-fg-secondary"><p><strong>Module changes:</strong> {addedModules.length ? `Adds ${addedModules.join(", ")}` : "No modules added"}{removedModules.length ? ` · Removes ${removedModules.join(", ")}` : " · No modules removed"}</p><p className="mt-1"><strong>Resource limits:</strong> {LIMITS.map(([key, label]) => `${label} ${currentPlan.limits?.[key] == null ? "Unlimited" : currentPlan.limits[key]} → ${selectedPlan.limits?.[key] == null ? "Unlimited" : selectedPlan.limits[key]}`).join(" · ")}</p></div>}
          <div className="flex justify-between"><Button variant="secondary" onClick={() => setStep(3)}>Back to details</Button><Button variant="primary" loading={assignment.isPending} onClick={confirmAssignment}>Confirm assignment</Button></div>
        </section>}
      </CardBody>
    </Card>}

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
            { label: "Change plan", onClick: () => { beginAssignment(row); } },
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

function SummaryItem({ label, value }) {
  return <p className="min-w-0 text-xs"><span className="block text-fg-muted">{label}</span><strong className="block truncate text-fg">{value || "—"}</strong></p>;
}
