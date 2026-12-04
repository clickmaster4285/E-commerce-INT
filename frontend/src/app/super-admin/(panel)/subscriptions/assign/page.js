"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Info,
  Search,
  SearchX,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import { superAdminApi } from "@/apis/superadmin/superAdminApi";
import { PageHeader, Card, CardHeader, CardBody, CardFooter, Button, Alert, Badge } from "@/components/superadmin/ui";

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
  const selectedStoreId = selectedStore?.id || storeIdFromUrl;
  const storeDetailsQuery = useQuery({
    queryKey: ["superadmin-store", selectedStoreId],
    queryFn: () => superAdminApi.getStore(selectedStoreId),
    enabled: Boolean(selectedStoreId),
    staleTime: 30_000,
  });

  const stores = useMemo(() => (storesQuery.data?.data?.items || []).filter((store) => store.status !== "deleted"), [storesQuery.data]);
  const activePlans = plansQuery.data?.data?.items || [];
  const plans = useMemo(() => activePlans.filter((plan) => plan.status === "active" && durationFor(plan.billingInterval)), [activePlans]);
  const unavailableDurationCount = activePlans.filter((plan) => plan.status === "active" && !durationFor(plan.billingInterval)).length;
  const selectedPlan = plans.find((plan) => String(plan.id) === selectedPlanId) || null;
  const expiryDate = selectedPlan ? expiryFor(assignmentDate, selectedPlan.billingInterval) : null;
  const currentStore = storeDetailsQuery.data?.data || selectedStore;
  const currentPlanName = currentStore?.plan?.name || (currentStore?.planId ? "Assigned plan unavailable" : "No plan assigned");
  const currentPlanHint = currentStore?.plan?.name
    ? `Current status: ${String(currentStore.subscription?.status || "active").replaceAll("_", " ")}`
    : currentStore?.planId
      ? "This store references a plan that could not be loaded."
      : selectedPlan
        ? `${selectedPlan.name} becomes current after assignment.`
        : selectedStore
          ? "Choose a plan to assign."
          : "Select a store to view";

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
    mutationFn: ({ storeId, planId }) => superAdminApi.assignStorePlan(storeId, { planId }),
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
    assignMutation.mutate({ storeId: selectedStore.id, planId: selectedPlan.id });
  };

  const storeOptionsSource = selectedStore && !stores.some((store) => String(store.id) === String(selectedStore.id)) ? [...stores, selectedStore] : stores;
  const storeOptions = storeOptionsSource.map((store) => {
    const email = store.owner_email || store.email || "";
    const planName = store.plan?.name || "";
    return {
      value: String(store.id),
      label: store.store_name || "Unnamed store",
      detail: email || "No email on file",
      searchText: planName,
      badge: planName ? `Plan: ${planName}` : "No plan",
      badgeTone: planName ? "success" : "neutral",
    };
  });
  const planOptions = plans.map((plan) => ({
    value: String(plan.id),
    label: plan.name,
    detail: `${money(plan)} · ${intervalLabel(plan.billingInterval)}`,
  }));
  const ready = Boolean(selectedStore && selectedPlan);

  return (
    <div className="w-full space-y-4">
      <div className="space-y-2">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-[12px] text-fg-muted">
          <Link href="/super-admin/dashboard" className="transition-colors hover:text-fg">Super Admin</Link>
          <ChevronRight size={12} className="shrink-0 text-fg-muted/70 rtl:rotate-180" aria-hidden="true" />
          <Link href="/super-admin/subscriptions" className="transition-colors hover:text-fg">Store Subscriptions</Link>
          <ChevronRight size={12} className="shrink-0 text-fg-muted/70 rtl:rotate-180" aria-hidden="true" />
          <span aria-current="page" className="font-semibold text-fg">Assign Plan</span>
        </nav>
        <PageHeader
          title="Assign a Plan"
          description="Link an active subscription plan to a store."
          actions={<Badge tone={ready ? "success" : "neutral"} dot={ready}>{ready ? "Ready to assign" : "Incomplete"}</Badge>}
        />
      </div>

      {formError && <Alert tone="danger" onDismiss={() => setFormError("")}>{formError}</Alert>}
      {storesQuery.isError && <Alert tone="danger">Could not load eligible stores. Please refresh and try again.</Alert>}
      {plansQuery.isError && <Alert tone="danger">Could not load active plans. Please refresh and try again.</Alert>}
      {storeDetailsQuery.isError && <Alert tone="danger">Could not load the selected store. Choose a store from the list instead.</Alert>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SummaryTile
          icon={Building2}
          label="Store"
          tone="accent"
          value={selectedStore?.store_name || "No store selected"}
          hint={selectedStore ? (selectedStore.owner_email || selectedStore.email || "No email on file") : "Select a store"}
        />
        <SummaryTile
          icon={CreditCard}
          label="Current plan"
          tone="neutral"
          value={currentPlanName}
          hint={currentPlanHint}
        />
        <SummaryTile
          icon={CalendarClock}
          label="New plan"
          tone={selectedPlan ? "success" : "neutral"}
          value={selectedPlan?.name || "No plan selected"}
          hint={selectedPlan ? `${money(selectedPlan)} · ${intervalLabel(selectedPlan.billingInterval)}` : "Choose an active plan"}
        />
      </div>

      <Card>
        <CardHeader
          icon={SlidersHorizontal}
          title="Assignment details"
          className="!px-4 !py-3"
        />
        <form onSubmit={submit}>
          <CardBody className="space-y-4 !p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <SearchablePicker
                icon={Building2}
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
                emptyMessage="No stores found"
              />
              <SearchablePicker
                icon={CreditCard}
                label="Subscription plan"
                placeholder="Select an active plan"
                searchPlaceholder="Search plans…"
                options={planOptions}
                value={selectedPlanId}
                onChange={(value) => { setSelectedPlanId(value); setFormError(""); }}
                loading={plansQuery.isLoading}
                emptyMessage="No active plans available"
              />
            </div>

            <section aria-label="Plan information" className="rounded-xl border border-line bg-subtle/50 p-3.5">
              <p className="mb-2 text-[12px] font-semibold text-fg">Plan information</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <Detail label="Plan price" value={selectedPlan ? money(selectedPlan) : "—"} />
                <Detail label="Billing period" value={selectedPlan ? intervalLabel(selectedPlan.billingInterval) : "—"} />
                <Detail label="Plan duration" value={selectedPlan ? durationFor(selectedPlan.billingInterval) : "—"} />
                <Detail label="Start date" value={selectedPlan ? displayDate(assignmentDate) : "—"} />
                <Detail label="Expiry date" value={selectedPlan ? displayDate(expiryDate) : "—"} />
              </div>
              {currentStore?.planId && <p className="mt-2.5 border-t border-line pt-2.5 text-xs text-fg-muted">This replaces the store’s current plan on the same subscription record.</p>}
            </section>

            {unavailableDurationCount > 0 && <p className="text-[11px] text-fg-muted">{unavailableDurationCount} active {unavailableDurationCount === 1 ? "plan has" : "plans have"} no configured automatic duration and can’t be assigned here.</p>}
          </CardBody>

          <CardFooter className="!px-4 rounded-b-xl bg-card-alt">
            <p className="inline-flex items-center gap-1.5 text-[12px] font-medium text-fg-muted">
              <Info size={13} aria-hidden="true" /> Both fields are required.
            </p>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              <Button variant="secondary" href="/super-admin/subscriptions" className="w-full sm:w-auto">Cancel</Button>
              <Button type="submit" variant="primary" loading={assignMutation.isPending} disabled={!selectedStore || !selectedPlan} className="w-full sm:w-auto">
                Assign Plan
              </Button>
            </div>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}

const SUMMARY_TONES = {
  accent: "bg-accent-soft text-accent",
  neutral: "bg-subtle text-fg-muted",
  success: "bg-success-soft text-success",
};

function SummaryTile({ icon: Icon, label, value, hint, tone = "accent" }) {
  return (
    <div className="sa-card flex min-w-0 items-center gap-3 p-3.5">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${SUMMARY_TONES[tone] || SUMMARY_TONES.accent}`}>
        <Icon size={16} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-muted">{label}</p>
        <p className="mt-0.5 truncate text-[14px] font-semibold leading-5 text-fg">{value}</p>
        {hint ? <p className="mt-0.5 truncate text-[11.5px] leading-4 text-fg-muted">{hint}</p> : null}
      </div>
    </div>
  );
}

function Detail({ label, value }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-muted">{label}</p>
      <p className="mt-0.5 text-[13.5px] font-semibold text-fg">{value || "—"}</p>
    </div>
  );
}

function SearchablePicker({ icon: Icon, label, placeholder, searchPlaceholder, options, value, onChange, onSearch, loading, emptyMessage }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef(null);
  const searchRef = useRef(null);
  const listboxId = useId();
  const selected = options.find((option) => option.value === value);
  const filtered = options.filter((option) => `${option.label} ${option.detail || ""} ${option.searchText || ""}`.toLowerCase().includes(query.trim().toLowerCase()));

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
      <label className="mb-1.5 block text-[12.5px] font-semibold text-fg-secondary">{label}</label>
      <button type="button" role="combobox" aria-expanded={open} aria-controls={listboxId} aria-haspopup="listbox" onClick={() => open ? close() : setOpen(true)} className={`sa-input relative flex h-11 w-full items-center justify-between gap-2 text-start ${Icon ? "ps-10" : ""}`}>
        {Icon ? <Icon size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-fg-muted" aria-hidden="true" /> : null}
        <span className={`truncate ${selected ? "text-fg" : "text-fg-muted"}`}>{selected?.label || placeholder}</span>
        <ChevronDown size={16} className={`shrink-0 text-fg-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && <div className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-line bg-card shadow-[var(--shadow-pop)]">
        <div className="border-b border-line p-2">
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
            <input ref={searchRef} type="search" value={query} onChange={changeSearch} placeholder={searchPlaceholder} aria-label={`Search ${label.toLowerCase()}`} className="sa-input h-10 ps-9 text-[13px]" />
          </div>
        </div>
        <div role="listbox" id={listboxId} aria-label={label} className="max-h-64 overflow-y-auto overscroll-contain scroll-smooth p-1.5">
          {loading && !options.length ? <p className="px-3 py-4 text-center text-[12.5px] text-fg-muted">Loading…</p> : filtered.length ? filtered.map((option) => (
            <button key={option.value} type="button" role="option" aria-selected={option.value === value} onClick={() => choose(option)} className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${option.value === value ? "bg-accent-soft" : "hover:bg-subtle"}`}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-semibold text-fg">{option.label}</span>
                {option.detail ? <span className="mt-0.5 block truncate text-[12px] text-fg-muted">{option.detail}</span> : null}
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {option.badge ? <Badge tone={option.badgeTone || "neutral"} dot={false}><span className="max-w-[150px] truncate">{option.badge}</span></Badge> : null}
                {option.value === value ? <Check size={16} className="shrink-0 text-accent" aria-hidden="true" /> : null}
              </span>
            </button>
          )) : <div className="flex flex-col items-center justify-center gap-1.5 px-3 py-8 text-center">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-subtle text-fg-muted"><SearchX size={16} aria-hidden="true" /></span>
            <p className="text-[12.5px] font-medium text-fg-muted">{emptyMessage}</p>
          </div>}
        </div>
      </div>}
    </div>
  );
}
