"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import cc from "currency-codes";
import {
  BadgeDollarSign,
  ClipboardList,
  ContactRound,
  FileText,
  Globe,
  Infinity as InfinityIcon,
  LayoutDashboard,
  ChevronDown,
  MessageCircle,
  Package,
  Receipt,
  Search,
  ShoppingCart,
  Users,
} from "lucide-react";
import { PLAN_MODULES, modulesFromPlan, modulesToPayload } from "@/lib/planModules";
import {
  PageHeader,
  Card,
  CardHeader,
  CardBody,
  Button,
  Alert,
  TextInput,
  SelectInput,
  Badge,
  StatusBadge,
} from "@/components/superadmin/ui";
import { superAdminApi } from "@/apis/superadmin/superAdminApi";

const LIST = "/super-admin/plans";

export const BILLING_INTERVALS = [
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];

const BILLING_PHRASE = {
  monthly: "every month",
  quarterly: "every quarter",
  semiannual: "every 6 months",
  yearly: "every year",
  weekly: "every week",
  biweekly: "every 2 weeks",
  biennial: "every 2 years",
  lifetime: "once, for the life of the store",
  one_time: "once",
  custom: "on a custom schedule",
};

const MODULE_GROUPS = [
  { id: "overview", label: "Overview" },
  { id: "catalog", label: "Catalog" },
  { id: "inventory", label: "Inventory", sections: ["operations"], keys: ["manageStock"] },
  { id: "sales", label: "Sales & Marketing", keys: ["discounts", "coupons", "deals", "banners", "loyalty", "referrals"] },
  { id: "operations", label: "Operations", sections: ["operations"], keys: ["orders", "chats", "shipping", "pos"] },
  { id: "purchasing", label: "Purchasing" },
  { id: "customers", label: "Customers", sections: ["pos"], keys: ["customers", "messages", "subscribers", "leads", "quotes", "invoices"] },
  { id: "store", label: "Store Management" },
  { id: "team", label: "Team Management" },
  { id: "reports", label: "Reports & Analytics", sections: ["finance"], keys: ["finance"] },
];

const MODULE_DESCRIPTIONS = {
  dashboard: "Store activity and key metrics.", brands: "Organize products by brand.", categories: "Manage the product catalog structure.",
  attributes: "Maintain product options and specifications.", products: "Create and manage store products.", featuredProducts: "Choose products highlighted in the store.",
  reviews: "Moderate customer product reviews.", discounts: "Create and manage promotions.", coupons: "Issue discount codes to shoppers.", deals: "Schedule special offers.",
  banners: "Manage storefront promotional banners.", loyalty: "Configure customer rewards.", referrals: "Manage customer referral rewards.", manageStock: "Track stock levels and adjustments.",
  orders: "Process and manage customer orders.", chats: "Reply to customer conversations.", shipping: "Configure shipping methods and rates.", pos: "Take in-person sales at checkout.",
  vendors: "Manage product suppliers.", purchaseOrders: "Create supplier purchase orders.", customers: "View and manage customer accounts.", messages: "Read contact form messages.",
  subscribers: "Manage newsletter subscribers.", leads: "Track sales enquiries.", quotes: "Prepare customer quotations.", invoices: "Issue and manage invoices.",
  finance: "Review store financial activity.", storeInfo: "Manage store profile and contact details.", terms: "Manage store terms and conditions.",
  storeEditor: "Customize theme and storefront sections.", pages: "Create custom storefront pages.", employees: "Manage staff accounts and access.", profile: "Update the administrator profile.",
};

const groupModules = (group) => PLAN_MODULES.filter((module) =>
  group.keys ? group.keys.includes(module.key) : (group.sections || [group.id]).includes(module.sectionId),
);

/** Limit rows — key matches backend Plan.limits. null on save means unlimited. */
export const LIMIT_FIELDS = [
  { key: "maxProducts", label: "Products", placeholder: "500", icon: Package },
  { key: "maxStaffAccounts", label: "Staff accounts", placeholder: "5", icon: Users },
  { key: "maxOrders", label: "Orders", placeholder: "500", icon: ShoppingCart },
  { key: "maxChats", label: "Chats", placeholder: "100", icon: MessageCircle },
  { key: "maxLeads", label: "Leads", placeholder: "200", icon: ContactRound },
  { key: "maxQuotes", label: "Quotes", placeholder: "100", icon: FileText },
  { key: "maxInvoices", label: "Invoices", placeholder: "100", icon: Receipt },
];

const MODULE_DEPENDENTS = {
  products: ["featuredProducts", "reviews"],
  quotes: ["invoices"],
  storeInfo: ["storeEditor", "pages"],
};
const MODULE_PARENTS = Object.fromEntries(Object.entries(MODULE_DEPENDENTS).flatMap(([parent, children]) => children.map((child) => [child, parent])));

const emptyLimits = () => {
  const out = {};
  for (const { key } of LIMIT_FIELDS) {
    out[`${key}Unlimited`] = true;
    out[key] = "";
  }
  return out;
};

const EMPTY = {
  name: "",
  publicDescription: "",
  status: "active",
  sortOrder: "0",
  price: "0",
  billingInterval: "monthly",
  currency: "PKR",
  ...emptyLimits(),
  customDomain: false,
  trialDays: "0",
  setupFee: "0",
  modules: Object.fromEntries(PLAN_MODULES.map((m) => [m.key, { enabled: m.key === "dashboard" || m.key === "storeEditor", unlimited: true, limit: "" }])),
};

const fromPlan = (plan) => {
  if (!plan) return { ...EMPTY };
  const limits = emptyLimits();
  for (const { key } of LIMIT_FIELDS) {
    const v = plan.limits?.[key];
    limits[`${key}Unlimited`] = v == null;
    limits[key] = v == null ? "" : String(v);
  }
  const modules = modulesFromPlan(plan);
  if (plan.features?.pos === false) modules.pos.enabled = false;
  if (plan.features?.storeEditor === false) modules.storeEditor.enabled = false;
  return {
    name: plan.name || "",
    publicDescription: plan.publicDescription || "",
    status: plan.status || "active",
    sortOrder: String(plan.sortOrder ?? 0),
    price: String(plan.price ?? 0),
    billingInterval: ["monthly", "yearly"].includes(plan.billingInterval) ? plan.billingInterval : "monthly",
    currency: plan.currency || "PKR",
    ...limits,
    customDomain: Boolean(plan.features?.customDomain),
    trialDays: String(plan.trialDays ?? 0),
    setupFee: String(plan.setupFee ?? 0),
    modules,
  };
};

const moneyLabel = (price, currency) => {
  const amount = Number(price);
  if (!Number.isFinite(amount)) return "—";
  if (amount === 0) return "Free";
  const cur = String(currency || "PKR").trim().toUpperCase() || "PKR";
  return `${cur} ${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
};

const billingSentence = (price, currency, interval) => {
  const amount = Number(price);
  if (!Number.isFinite(amount)) return "Enter a price to preview what stores will pay.";
  if (amount === 0) return "Stores on this plan are not charged.";
  const phrase = BILLING_PHRASE[interval] || "on the selected schedule";
  return `Stores on this plan pay ${moneyLabel(amount, currency)} ${phrase}.`;
};

/** Full-page create / edit form for platform plans. */
export default function PlanForm({ plan = null }) {
  const editing = Boolean(plan);
  const router = useRouter();
  const qc = useQueryClient();
  const formRef = useRef(null);
  const alertRef = useRef(null);
  const inputRefs = useRef({});
  const pendingFocus = useRef(null);
  const [form, setForm] = useState(() => fromPlan(plan));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");

  const currencyOptions = useMemo(() => {
    let displayNames;
    try {
      displayNames = new Intl.DisplayNames(["en"], { type: "currency" });
    } catch {
      displayNames = null;
    }
    return cc
      .codes()
      .map((code) => {
        const currency = cc.code(code);
        if (!currency?.code) return null;
        const name = displayNames?.of(currency.code) || currency.currency;
        return { value: currency.code, label: `${currency.code} — ${name}` };
      })
      .filter(Boolean)
      .sort((a, b) => a.value.localeCompare(b.value));
  }, []);

  useEffect(() => {
    const key = pendingFocus.current;
    if (!key || form[`${key}Unlimited`]) return;
    pendingFocus.current = null;
    const node = inputRefs.current[key];
    node?.focus();
    node?.select?.();
  }, [form]);

  useEffect(() => {
    if (!formError) return;
    alertRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [formError]);

  const update = (key, value) => {
    setForm((p) => ({ ...p, [key]: value }));
    setErrors((p) => ({ ...p, [key]: "" }));
  };
  const set = (key) => (e) => update(key, e.target.type === "checkbox" ? e.target.checked : e.target.value);

  const setUnlimited = (key, unlimited) => {
    if (!unlimited) pendingFocus.current = key;
    setForm((p) => ({ ...p, [`${key}Unlimited`]: unlimited }));
    setErrors((p) => ({ ...p, [key]: "" }));
  };

  const applyModuleSelection = (keys, enabled) => {
    const selected = new Set(keys);
    const dependents = [...selected].flatMap((key) => MODULE_DEPENDENTS[key] || []).filter((key) => !selected.has(key) && form.modules[key]?.enabled);
    if (!enabled && dependents.length && typeof window !== "undefined") {
      const names = dependents.map((key) => PLAN_MODULES.find((module) => module.key === key)?.name || key).join(", ");
      if (!window.confirm(`Disabling this module will also disable ${names}. Continue?`)) return;
    }
    const next = { ...form.modules };
    for (const key of keys) {
      next[key] = { ...(next[key] || {}), enabled };
      const parentKey = MODULE_PARENTS[key];
      if (enabled && parentKey) next[parentKey] = { ...(next[parentKey] || {}), enabled: true };
      if (!enabled) for (const child of MODULE_DEPENDENTS[key] || []) next[child] = { ...(next[child] || {}), enabled: false };
    }
    setForm((current) => ({ ...current, modules: next }));
  };

  const setAllUnlimited = () => {
    setForm((p) => {
      const next = { ...p };
      for (const { key } of LIMIT_FIELDS) next[`${key}Unlimited`] = true;
      return next;
    });
    setErrors((p) => {
      const next = { ...p };
      for (const { key } of LIMIT_FIELDS) next[key] = "";
      return next;
    });
  };

  const mutation = useMutation({
    mutationFn: (payload) => (editing ? superAdminApi.updatePlan(plan.id, payload) : superAdminApi.createPlan(payload)),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["superadmin-plans"] });
      const savedId = editing ? plan.id : res?.data?.id;
      if (savedId) {
        qc.invalidateQueries({ queryKey: ["superadmin-plan", String(savedId)] });
        qc.invalidateQueries({ queryKey: ["superadmin-plan-activity", String(savedId)] });
        router.push(`/super-admin/plans/${savedId}`);
        return;
      }
      router.push(LIST);
    },
    onError: (err) => {
      const d = err?.response?.data || {};
      setErrors(d.errors || {});
      setFormError(d.message || "Could not save the plan.");
    },
  });

  const submit = (e) => {
    e.preventDefault();
    const saveDraft = e.nativeEvent?.submitter?.value === "draft";
    setFormError("");
    const next = {};
    if (form.name.trim().length < 2) next.name = "Name must be at least 2 characters.";

    for (const { key, label } of LIMIT_FIELDS) {
      if (form[`${key}Unlimited`]) continue;
      const n = Number(form[key]);
      if (String(form[key]).trim() === "" || !Number.isInteger(n) || n < 0) next[key] = `Enter a whole number for ${label.toLowerCase()}, or choose unlimited.`;
    }

    const price = Number(form.price);
    if (!Number.isFinite(price) || price < 0) next.price = "Price must be zero or greater.";
    const sortOrder = Number(form.sortOrder);
    if (!Number.isInteger(sortOrder)) next.sortOrder = "Sort order must be a whole number.";
    if (!/^[A-Z]{3}$/.test(String(form.currency || "").trim().toUpperCase())) next.currency = "Pick a valid currency.";
    const trialDays = Number(form.trialDays);
    if (!lifetime && price > 0 && (!Number.isInteger(trialDays) || trialDays < 0 || trialDays > 365)) next.trialDays = "Enter a whole number from 0 to 365.";
    const setupFee = Number(form.setupFee);
    if (!lifetime && price > 0 && (!Number.isFinite(setupFee) || setupFee < 0)) next.setupFee = "Setup fee must be zero or greater.";

    setErrors(next);
    if (Object.keys(next).length) {
      setFormError("Please fix the highlighted fields.");
      return;
    }

    const limits = {};
    for (const { key } of LIMIT_FIELDS) {
      limits[key] = form[`${key}Unlimited`] ? null : Number(form[key]);
    }

    mutation.mutate({
      name: form.name.trim(),
      publicDescription: form.publicDescription.trim(),
      status: saveDraft ? "inactive" : form.status,
      sortOrder,
      price,
      billingInterval: form.billingInterval,
      currency: form.currency.trim().toUpperCase(),
      limits,
      features: {
        pos: form.modules.pos?.enabled !== false,
        storeEditor: form.modules.storeEditor?.enabled !== false,
        customDomain: form.customDomain,
      },
      modules: modulesToPayload(form.modules),
      trialDays: lifetime || price === 0 ? 0 : (Number(form.trialDays) || 0),
      setupFee: lifetime || price === 0 ? 0 : (Number(form.setupFee) || 0),
    });
  };

  const cappedCount = LIMIT_FIELDS.filter(({ key }) => !form[`${key}Unlimited`]).length;
  const allUnlimited = cappedCount === 0;
  const enabledModules = PLAN_MODULES.filter((module) => form.modules[module.key]?.enabled !== false);
  const billingOptions = BILLING_INTERVALS;
  const resolvedIntervalLabel = billingOptions.find((option) => option.value === form.billingInterval)?.label || "Monthly";
  const cancelHref = editing ? `/super-admin/plans/${plan.id}` : LIST;
  const lifetime = form.billingInterval === "lifetime";

  return (
    <form ref={formRef} onSubmit={submit} className="mx-auto w-full max-w-[1440px] space-y-4">
      <PageHeader
        title={editing ? `Edit ${plan.name}` : "Create a plan"}
        description="Configure pricing, store capacity, and the admin tools included in this plan."
        actions={
          <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
            <Button type="button" variant="secondary" href={cancelHref} disabled={mutation.isPending}>Cancel</Button>
            {!editing && <Button type="submit" name="intent" value="draft" variant="secondary" loading={mutation.isPending}>Save draft</Button>}
            <Button type="submit" variant="primary" loading={mutation.isPending}>{editing ? "Save changes" : "Create plan"}</Button>
          </div>
        }
      />

      {formError && (
        <div ref={alertRef}>
          <Alert tone="danger" onDismiss={() => setFormError("")}>{formError}</Alert>
        </div>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2.25fr)_minmax(280px,1fr)]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="Basic plan details" icon={ClipboardList} />
            <CardBody className="space-y-3 p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <TextInput label="Plan name" required value={form.name} onChange={set("name")} error={errors.name} placeholder="e.g. Starter" autoFocus={!editing} />
                <TextInput label="Short description" value={form.publicDescription} onChange={set("publicDescription")} placeholder="Shown to store owners" />
              </div>
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_140px]">
                <SelectInput label="Status" value={form.status} onChange={set("status")}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </SelectInput>
                <TextInput label="Display order" type="number" value={form.sortOrder} onChange={set("sortOrder")} error={errors.sortOrder} />
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Pricing & billing" icon={BadgeDollarSign} action={<Badge tone={Number(form.price) === 0 ? "neutral" : "accent"} dot={false}>{Number(form.price) === 0 ? "Free plan" : "Paid plan"}</Badge>} />
            <CardBody className="space-y-3 p-4">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1.5fr)]">
                <TextInput label="Price" type="number" min="0" step="0.01" value={form.price} onChange={set("price")} error={errors.price} />
                <CurrencyPicker options={currencyOptions} value={form.currency} onChange={(value) => update("currency", value)} error={errors.currency} />
                <SelectInput label="Billing cycle" value={form.billingInterval} onChange={set("billingInterval")} error={errors.billingInterval}>
                  {billingOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </SelectInput>
              </div>
              <p className="text-xs text-fg-muted">
                {billingSentence(form.price, form.currency, form.billingInterval)}
              </p>
              {!lifetime && Number(form.price) > 0 && <div className="grid gap-3 sm:grid-cols-2">
                <TextInput label="Trial days" type="number" min="0" max="365" value={form.trialDays} onChange={set("trialDays")} error={errors.trialDays} />
                <TextInput label="Setup fee" type="number" min="0" step="0.01" value={form.setupFee} onChange={set("setupFee")} error={errors.setupFee} />
              </div>}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Resource limits"
              description={`${cappedCount} limited · ${LIMIT_FIELDS.length - cappedCount} unlimited`}
              icon={InfinityIcon}
              action={
                <button type="button" className="text-xs font-semibold text-accent disabled:opacity-50" onClick={setAllUnlimited} disabled={allUnlimited || mutation.isPending}>Set all unlimited</button>
              }
            />
            <div className="overflow-x-auto"><table className="w-full min-w-[500px] text-left text-[13px]">
              <thead className="bg-subtle text-[11px] font-semibold uppercase tracking-wide text-fg-muted"><tr><th className="px-4 py-2.5">Resource</th><th className="px-4 py-2.5">Limit type</th><th className="px-4 py-2.5">Maximum</th></tr></thead>
              <tbody className="divide-y divide-line">{LIMIT_FIELDS.map((field) => { const unlimited = form[`${field.key}Unlimited`]; return <tr key={field.key}>
                <th scope="row" className="px-4 py-2.5 font-medium text-fg">{field.label}</th>
                <td className="px-4 py-2.5"><select aria-label={`${field.label} limit type`} value={unlimited ? "unlimited" : "limited"} onChange={(event) => setUnlimited(field.key, event.target.value === "unlimited")} className="sa-input h-8 w-32 py-1 text-xs"><option value="unlimited">Unlimited</option><option value="limited">Limited</option></select></td>
                <td className="px-4 py-2.5">{unlimited ? <span className="text-fg-muted">—</span> : <div className="flex items-center gap-2"><input ref={(node) => { inputRefs.current[field.key] = node; }} aria-label={`${field.label} maximum`} aria-invalid={errors[field.key] ? "true" : undefined} type="number" min="0" step="1" inputMode="numeric" value={form[field.key]} onChange={set(field.key)} placeholder={field.placeholder} className="sa-input h-8 w-28 py-1 text-xs" />{errors[field.key] && <span className="text-xs text-danger">{errors[field.key]}</span>}</div>}</td>
              </tr>; })}</tbody>
            </table></div>
          </Card>

          <Card>
            <CardHeader title="Module access" description={`${enabledModules.length} of ${PLAN_MODULES.length} modules enabled`} icon={LayoutDashboard} action={<div className="flex gap-3"><button type="button" className="text-xs font-semibold text-accent" onClick={() => applyModuleSelection(PLAN_MODULES.map((module) => module.key), true)}>Enable all</button><button type="button" className="text-xs font-semibold text-fg-muted" onClick={() => applyModuleSelection(PLAN_MODULES.map((module) => module.key), false)}>Disable all</button></div>} />
            <CardBody className="space-y-2 p-3">
              {MODULE_GROUPS.map((group) => {
                const rows = groupModules(group);
                const selectedCount = rows.filter((module) => form.modules[module.key]?.enabled !== false).length;
                if (!rows.length) return null;
                return <div key={group.id} className="rounded-lg border border-line">
                  <div className="flex items-center gap-2 px-3 py-2.5">
                    <details open={group.id === "overview" || group.id === "catalog"} className="group min-w-0 flex-1">
                      <summary className="flex cursor-pointer list-none items-center gap-2 hover:text-fg [&::-webkit-details-marker]:hidden">
                        <ChevronDown size={15} className="shrink-0 text-fg-muted transition-transform group-open:rotate-180" aria-hidden="true" />
                        <span className="min-w-0 flex-1 text-[13px] font-semibold text-fg">{group.label}</span><span className="text-xs tabular-nums text-fg-muted">{selectedCount}/{rows.length}</span>
                      </summary>
                    <div className="grid gap-1 border-t border-line p-2 md:grid-cols-2">{rows.map((module) => {
                    const parentOff = Boolean(MODULE_PARENTS[module.key] && form.modules[MODULE_PARENTS[module.key]]?.enabled === false);
                    return <div key={module.key} className="flex min-w-0 items-center gap-3 rounded-md px-2 py-2 hover:bg-subtle">
                      <span className="min-w-0 flex-1"><span className="block text-[12.5px] font-medium text-fg">{module.label}</span><span className="block text-[11px] leading-4 text-fg-muted">{MODULE_DESCRIPTIONS[module.key] || "Store admin workspace access."}</span></span>
                      <Switch checked={form.modules[module.key]?.enabled !== false} disabled={parentOff} label={`${module.label} access`} onChange={(enabled) => applyModuleSelection([module.key], enabled)} />
                    </div>;
                    })}</div>
                    </details>
                    <button type="button" className="shrink-0 text-xs font-semibold text-accent" onClick={() => applyModuleSelection(rows.map((module) => module.key), selectedCount !== rows.length)}>{selectedCount === rows.length ? "Disable" : "Enable"}</button>
                  </div>
                </div>;
              })}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Additional features" description="Plan capabilities that are not separate admin modules." icon={Globe} />
            <div className="divide-y divide-line">
              <FeatureRow title="Custom domain" description="Let stores connect and verify their own domain." checked={form.customDomain} onChange={(enabled) => update("customDomain", enabled)} />
            </div>
          </Card>
        </div>

        <aside className="order-first xl:order-last xl:sticky xl:top-4">
          <Card className="overflow-hidden">
            <div className="border-b border-line px-4 py-4"><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-fg-muted">Live plan summary</p><h2 className="mt-1 truncate text-[17px] font-semibold tracking-tight text-fg">{form.name.trim() || "Untitled plan"}</h2><div className="mt-3 flex items-end justify-between gap-2"><p className="text-[24px] font-semibold leading-none tracking-tight tabular-nums text-fg">{moneyLabel(form.price, form.currency)}</p><StatusBadge value={form.status} /></div><p className="mt-1.5 text-xs text-fg-muted">{resolvedIntervalLabel}{!lifetime && Number(form.trialDays) > 0 ? ` · ${form.trialDays}-day trial` : ""}</p>{Number(form.setupFee) > 0 && <p className="mt-1 text-[11px] text-fg-muted">{moneyLabel(form.setupFee, form.currency)} one-time setup fee</p>}</div>
            <div className="border-b border-line px-4 py-3"><div className="flex items-center justify-between"><h3 className="text-xs font-semibold text-fg">Resource limits</h3><span className="text-[11px] text-fg-muted">{cappedCount} limited</span></div><ul className="mt-2 space-y-1.5">{LIMIT_FIELDS.map(({ key, label }) => <li key={key} className="flex justify-between gap-3 text-[11.5px]"><span className="truncate text-fg-muted">{label}</span><span className="shrink-0 font-medium tabular-nums text-fg">{form[`${key}Unlimited`] ? "Unlimited" : (form[key] || "—")}</span></li>)}</ul></div>
            <div className="border-b border-line px-4 py-3"><h3 className="text-xs font-semibold text-fg">Included access</h3><p className="mt-1 text-[11.5px] text-fg-muted">{enabledModules.length} of {PLAN_MODULES.length} modules</p><div className="mt-2 flex flex-wrap gap-1">{MODULE_GROUPS.map((group) => { const count = groupModules(group).filter((module) => form.modules[module.key]?.enabled !== false).length; return count ? <Badge key={group.id} tone="neutral" dot={false} className="text-[10px]">{group.label} · {count}</Badge> : null; })}</div><details className="mt-2"><summary className="cursor-pointer text-[11px] font-semibold text-accent">View enabled modules</summary><p className="mt-1.5 text-[11px] leading-5 text-fg-muted">{enabledModules.map((module) => module.label).join(", ") || "No modules enabled"}</p></details></div>
            <div className="px-4 py-3"><h3 className="text-xs font-semibold text-fg">Additional features</h3><p className="mt-1 text-[11.5px] text-fg-muted">{form.customDomain ? "Custom domain" : "None enabled"}</p><p className="mt-2 text-[11px] text-fg-muted">{form.publicDescription || "Stores receive the selected modules and limits when assigned this plan."}</p></div>
          </Card>
        </aside>
      </div>
    </form>
  );
}

function CurrencyPicker({ options, value, onChange, error }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef(null);
  const searchRef = useRef(null);
  const selected = options.find((option) => option.value === value);
  const filtered = options.filter((option) => `${option.value} ${option.label}`.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => {
    if (!open) return undefined;
    searchRef.current?.focus();
    const closeOnOutsideClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    setQuery("");
  };

  return (
    <div ref={rootRef} className="relative min-w-0">
      <span className="mb-1.5 block text-xs font-medium text-fg">Currency</span>
      <button type="button" role="combobox" aria-expanded={open} aria-haspopup="listbox" aria-invalid={error ? "true" : undefined} onClick={() => setOpen((current) => !current)} className={`sa-input flex h-10 w-full items-center justify-between gap-2 text-start ${error ? "border-danger" : ""}`}>
        <span className="truncate">{selected?.label || value || "Select currency"}</span>
        <ChevronDown size={15} className={`shrink-0 text-fg-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {error && <span className="mt-1 block text-xs text-danger">{error}</span>}
      {open && <div className="absolute inset-x-0 top-full z-50 mt-1 rounded-lg border border-line bg-card p-2 shadow-xl">
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
          <input ref={searchRef} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search currency or code…" aria-label="Search currencies" className="sa-input h-9 ps-8 text-xs" />
        </div>
        <div role="listbox" aria-label="Currencies" className="mt-1.5 max-h-52 overflow-y-auto">
          {filtered.length ? filtered.map((option) => <button key={option.value} type="button" role="option" aria-selected={option.value === value} onClick={() => { onChange(option.value); close(); }} className={`flex min-h-9 w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-subtle ${option.value === value ? "bg-accent-soft font-semibold text-accent" : "text-fg"}`}>
            <span className="truncate">{option.label}</span>{option.value === value && <span aria-hidden="true">✓</span>}
          </button>) : <p className="px-2.5 py-3 text-xs text-fg-muted">No currencies match “{query}”.</p>}
        </div>
      </div>}
    </div>
  );
}

function Switch({ checked, disabled = false, label, onChange }) {
  return <label className={`relative inline-flex shrink-0 ${disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer"}`}>
    <input type="checkbox" role="switch" aria-label={label} className="peer sr-only" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
    <span className="block h-5 w-9 rounded-full bg-subtle ring-1 ring-line-strong transition-colors peer-checked:bg-accent peer-checked:ring-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-card" />
    <span className="pointer-events-none absolute start-0.5 top-0.5 size-4 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-4 rtl:peer-checked:-translate-x-4" />
  </label>;
}

function FeatureRow({ title, description, checked, onChange }) {
  return <div className="flex items-center gap-3 px-4 py-3"><span className="min-w-0 flex-1"><span className="block text-[13px] font-medium text-fg">{title}</span><span className="block text-[11.5px] text-fg-muted">{description}</span></span><Switch checked={checked} label={title} onChange={onChange} /></div>;
}
