"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Search } from "lucide-react";
import { toast } from "sonner";
import { superAdminApi } from "@/apis/superadmin/superAdminApi";
import { PageHeader, Card, CardBody, Button, Alert } from "@/components/superadmin/ui";

const durationFor = (interval) => ({
  weekly: "1 week",
  biweekly: "2 weeks",
  monthly: "1 month",
  quarterly: "3 months",
  semiannual: "6 months",
  yearly: "1 year",
  biennial: "2 years",
  lifetime: "No expiry",
  one_time: "No expiry",
}[interval] || null);

const dateInputValue = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const addCalendarMonths = (date, count) => {
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + count);
  date.setDate(Math.min(day, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()));
  return date;
};

const addCalendarYears = (date, count) => {
  const day = date.getDate();
  const month = date.getMonth();
  date.setDate(1);
  date.setFullYear(date.getFullYear() + count, month, 1);
  date.setDate(Math.min(day, new Date(date.getFullYear(), month + 1, 0).getDate()));
  return date;
};

const expiryFor = (start, interval) => {
  if (!start || ["lifetime", "one_time"].includes(interval)) return null;
  const date = new Date(`${start}T12:00:00`);
  if (!Number.isFinite(date.getTime())) return null;
  if (interval === "weekly") date.setDate(date.getDate() + 7);
  else if (interval === "biweekly") date.setDate(date.getDate() + 14);
  else if (interval === "monthly") addCalendarMonths(date, 1);
  else if (interval === "quarterly") addCalendarMonths(date, 3);
  else if (interval === "semiannual") addCalendarMonths(date, 6);
  else if (interval === "yearly") addCalendarYears(date, 1);
  else if (interval === "biennial") addCalendarYears(date, 2);
  else return null;
  return dateInputValue(date);
};

const displayDate = (value) => value ? new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "No expiry";
const money = (plan) => `${plan?.currency || "PKR"} ${Number(plan?.price || 0).toLocaleString()}`;
const intervalLabel = (value) => ({ monthly: "Monthly", yearly: "Yearly", weekly: "Weekly", biweekly: "Every 2 weeks", quarterly: "Quarterly", semiannual: "Half-yearly", biennial: "Every 2 years", lifetime: "Lifetime", one_time: "One-time" }[value] || value);

export default function AssignPlanPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [storeSearch, setStoreSearch] = useState("");
  const [storeQuery, setStoreQuery] = useState("");
  const [selectedStore, setSelectedStore] = useState(null);
  const [storeIdFromUrl, setStoreIdFromUrl] = useState("");
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [formError, setFormError] = useState("");
  const [assignmentDate, setAssignmentDate] = useState(() => dateInputValue(new Date()));

  useEffect(() => {
    setStoreIdFromUrl(new URLSearchParams(window.location.search).get("storeId") || "");
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setStoreQuery(storeSearch.trim()), 250);
    return () => clearTimeout(timer);
  }, [storeSearch]);

  const storesQuery = useQuery({
    queryKey: ["superadmin-stores", "assign-plan", storeQuery],
    queryFn: () => superAdminApi.listStores({ limit: 50, search: storeQuery || undefined }),
    staleTime: 20_000,
  });
  const plansQuery = useQuery({
    queryKey: ["superadmin-plans", "assign-plan"],
    queryFn: () => superAdminApi.listPlans({ status: "active" }),
    staleTime: 30_000,
  });
  const storeDetailsQuery = useQuery({
    queryKey: ["superadmin-store", storeIdFromUrl],
    queryFn: () => superAdminApi.getStore(storeIdFromUrl),
    enabled: Boolean(storeIdFromUrl),
    staleTime: 30_000,
  });

  const stores = useMemo(() => (storesQuery.data?.data?.items || []).filter((store) => store.status !== "deleted"), [storesQuery.data]);
  const activePlans = plansQuery.data?.data?.items || [];
  const plans = useMemo(() => activePlans.filter((plan) => plan.status === "active" && durationFor(plan.billingInterval)), [activePlans]);
  const unavailableDurationCount = activePlans.filter((plan) => plan.status === "active" && !durationFor(plan.billingInterval)).length;
  const selectedPlan = plans.find((plan) => String(plan.id) === selectedPlanId) || null;
  const expiryDate = selectedPlan ? expiryFor(assignmentDate, selectedPlan.billingInterval) : null;

  useEffect(() => {
    if (!storeIdFromUrl || selectedStore) return;
    const match = storeDetailsQuery.data?.data || stores.find((store) => String(store.id) === storeIdFromUrl);
    if (match) {
      if (match.is_deleted) {
        setFormError("This store is not eligible for a subscription.");
        return;
      }
      setSelectedStore(match);
      setStoreSearch(match.store_name || "");
    }
  }, [storeIdFromUrl, selectedStore, stores, storeDetailsQuery.data]);

  const assignMutation = useMutation({
    mutationFn: ({ storeId, planId, startDate }) => superAdminApi.assignStorePlan(storeId, { planId, startDate }),
    onSuccess: (result) => {
      toast.success(result.message || "Plan assigned successfully.");
      queryClient.invalidateQueries({ queryKey: ["superadmin-subscriptions"] });
      queryClient.invalidateQueries({ queryKey: ["superadmin-stores"] });
      router.push("/super-admin/subscriptions");
    },
    onError: (error) => setFormError(error?.response?.data?.message || "Could not assign the plan. Please try again."),
  });

  const submit = (event) => {
    event.preventDefault();
    setFormError("");
    if (!selectedStore?.id) return setFormError("Select a store to continue.");
    if (!selectedPlan) return setFormError("Select an active plan with an automatic duration.");
    const startDate = dateInputValue(new Date());
    setAssignmentDate(startDate);
    assignMutation.mutate({ storeId: selectedStore.id, planId: selectedPlan.id, startDate });
  };

  const storeOptionsSource = selectedStore && !stores.some((store) => String(store.id) === String(selectedStore.id)) ? [...stores, selectedStore] : stores;
  const storeOptions = storeOptionsSource.map((store) => ({
    value: String(store.id),
    label: store.store_name || "Unnamed store",
    detail: [store.owner_email || store.email, store.plan?.name ? `Current plan: ${store.plan.name}` : "No current plan"].filter(Boolean).join(" · "),
  }));
  const planOptions = plans.map((plan) => ({
    value: String(plan.id),
    label: plan.name,
    detail: `${money(plan)} · ${intervalLabel(plan.billingInterval)}`,
  }));

  return (
    <div className="space-y-5">
      <PageHeader title="Assign a plan" backHref="/super-admin/subscriptions" backLabel="Subscriptions" />

      {formError && <Alert tone="danger" onDismiss={() => setFormError("")}>{formError}</Alert>}
      {storesQuery.isError && <Alert tone="danger">Could not load eligible stores. Please refresh and try again.</Alert>}
      {plansQuery.isError && <Alert tone="danger">Could not load active plans. Please refresh and try again.</Alert>}
      {storeDetailsQuery.isError && <Alert tone="danger">Could not load the selected store. Choose a store from the list instead.</Alert>}

      <Card className="mx-auto max-w-3xl">
        <CardBody className="space-y-5 p-5 sm:p-6">
          <form onSubmit={submit} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <SearchablePicker
                label="Store"
                placeholder="Select a store"
                searchPlaceholder="Search by store name or email…"
                options={storeOptions}
                value={selectedStore?.id ? String(selectedStore.id) : ""}
                onSearch={setStoreSearch}
                onChange={(value) => {
                  const store = storeOptionsSource.find((item) => String(item.id) === value);
                  setSelectedStore(store || null);
                  setFormError("");
                }}
                loading={storesQuery.isLoading || storesQuery.isFetching}
                emptyMessage="No eligible stores found."
              />
              <SearchablePicker
                label="Subscription plan"
                placeholder="Select an active plan"
                searchPlaceholder="Search plans…"
                options={planOptions}
                value={selectedPlanId}
                onChange={(value) => { setSelectedPlanId(value); setFormError(""); }}
                loading={plansQuery.isLoading}
                emptyMessage="No active plans with automatic durations are available."
              />
            </div>
            {unavailableDurationCount > 0 && <p className="text-[11px] text-fg-muted">{unavailableDurationCount} active {unavailableDurationCount === 1 ? "plan has" : "plans have"} no configured automatic duration and can’t be assigned here.</p>}

            {selectedPlan && <section aria-label="Selected plan details" className="rounded-lg border border-line bg-subtle/50 p-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <Detail label="Plan price" value={money(selectedPlan)} />
                <Detail label="Billing period" value={intervalLabel(selectedPlan.billingInterval)} />
                <Detail label="Plan duration" value={durationFor(selectedPlan.billingInterval)} />
                <Detail label="Start date" value={displayDate(assignmentDate)} />
                <Detail label="Expiry date" value={displayDate(expiryDate)} />
              </div>
              {selectedStore?.planId && <p className="mt-3 border-t border-line pt-3 text-xs text-fg-muted">This replaces the store’s current plan on the same subscription record.</p>}
            </section>}

            <div className="flex justify-end border-t border-line pt-4">
              <Button type="submit" variant="primary" loading={assignMutation.isPending} disabled={!selectedStore || !selectedPlan}>
                Assign Plan
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}

function Detail({ label, value }) {
  return <div><p className="text-[11px] font-medium text-fg-muted">{label}</p><p className="mt-1 text-sm font-semibold text-fg">{value || "—"}</p></div>;
}

function SearchablePicker({ label, placeholder, searchPlaceholder, options, value, onChange, onSearch, loading, emptyMessage }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef(null);
  const searchRef = useRef(null);
  const selected = options.find((option) => option.value === value);
  const filtered = options.filter((option) => `${option.label} ${option.detail || ""}`.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => {
    if (!open) return undefined;
    searchRef.current?.focus();
    const outside = (event) => {
      if (!rootRef.current?.contains(event.target)) {
        setOpen(false);
        setQuery("");
        onSearch?.("");
      }
    };
    const escape = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        setQuery("");
        onSearch?.("");
      }
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, onSearch]);

  const changeSearch = (event) => {
    const next = event.target.value;
    setQuery(next);
    onSearch?.(next);
  };
  const close = () => {
    setOpen(false);
    setQuery("");
    onSearch?.("");
  };
  const choose = (option) => {
    onChange(option.value);
    close();
  };

  return (
    <div ref={rootRef} className="relative min-w-0">
      <label className="mb-1.5 block text-xs font-medium text-fg">{label}</label>
      <button type="button" role="combobox" aria-expanded={open} aria-haspopup="listbox" onClick={() => open ? close() : setOpen(true)} className="sa-input flex h-10 w-full items-center justify-between gap-2 text-start">
        <span className={`truncate ${selected ? "text-fg" : "text-fg-muted"}`}>{selected?.label || placeholder}</span>
        <ChevronDown size={15} className={`shrink-0 text-fg-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && <div className="absolute inset-x-0 top-full z-50 mt-1 rounded-lg border border-line bg-card p-2 shadow-xl">
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
          <input ref={searchRef} type="search" value={query} onChange={changeSearch} placeholder={searchPlaceholder} aria-label={`Search ${label.toLowerCase()}`} className="sa-input h-9 ps-8 text-xs" />
        </div>
        <div role="listbox" aria-label={label} className="mt-1.5 max-h-56 overflow-y-auto">
          {loading && !options.length ? <p className="px-2.5 py-3 text-xs text-fg-muted">Loading…</p> : filtered.length ? filtered.map((option) => <button key={option.value} type="button" role="option" aria-selected={option.value === value} onClick={() => choose(option)} className={`block w-full rounded-md px-2.5 py-2 text-start hover:bg-subtle ${option.value === value ? "bg-accent-soft" : ""}`}>
            <span className="block truncate text-xs font-semibold text-fg">{option.label}</span>
            {option.detail && <span className="mt-0.5 block truncate text-[11px] text-fg-muted">{option.detail}</span>}
          </button>) : <p className="px-2.5 py-3 text-xs text-fg-muted">{emptyMessage}</p>}
        </div>
      </div>}
    </div>
  );
}
