"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Activity, ArrowLeft, CalendarDays, Check, Copy, Eye, Globe, Layers, Package, Percent, Tag, Trash2, Users } from "lucide-react";
import { couponApi } from "@/apis/admin/couponApi";

const money = (value) => `Rs. ${Number(value || 0).toLocaleString()}`;
const dateTime = (value) => value ? new Date(value).toLocaleString() : "Not set";
const couponValue = (c) => c?.type === "percentage" ? `${c.value}% off` : c?.type === "fixed" ? `${money(c.value)} off` : c?.type === "free_shipping" ? "Free shipping" : `Buy ${c?.buyQuantity || 0}, get ${c?.getQuantity || 0}`;
const couponTypeLabel = (type) => ({ percentage: "Percentage", fixed: "Fixed amount", free_shipping: "Free shipping", buy_x_get_y: "Buy X get Y" }[type] || "Unknown");
const targetLabel = (c) => ({ all: "All products", products: "Selected products", categories: "Selected categories", brands: "Selected brands" }[c?.applyTo] || "All products");
const optionalCount = (value) => value == null || value === "" || !Number.isFinite(Number(value)) ? null : Math.max(0, Number(value));
const statusLabel = (c, now) => {
  if (!c?.isActive) return "Inactive";
  if (c?.endDate && new Date(c.endDate).getTime() < now) return "Expired";
  if (c?.startDate && new Date(c.startDate).getTime() > now) return "Scheduled";
  return "Active";
};
const remaining = (c, now) => {
  if (c?.endDate) {
    const diff = new Date(c.endDate).getTime() - now;
    if (diff <= 0) return "Expired";
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    return days ? `${days} day${days === 1 ? "" : "s"} remaining` : `${hours} hour${hours === 1 ? "" : "s"} remaining`;
  }
  if (c?.startDate && new Date(c.startDate).getTime() > now) return `Starts ${dateTime(c.startDate)}`;
  return "No expiry date";
};

export default function CouponDetailsPage() {
  const { id } = useParams();
  const router = useRouter();
  const qc = useQueryClient();
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const { data: coupon, isLoading, isError } = useQuery({ queryKey: ["coupon", id], queryFn: () => couponApi.details(id), enabled: Boolean(id) });
  const refresh = async () => Promise.all([qc.invalidateQueries({ queryKey: ["coupon", id] }), qc.invalidateQueries({ queryKey: ["coupons"] })]);
  const toggle = useMutation({ mutationFn: () => couponApi.setStatus(id, !coupon.isActive), onSuccess: async () => { await refresh(); toast.success("Coupon status updated."); }, onError: (e) => toast.error(e?.response?.data?.message || "Could not update coupon status.") });
  const archive = useMutation({ mutationFn: () => couponApi.archive(id), onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["coupons"] }); toast.success("Coupon archived."); router.push("/admin/coupons"); }, onError: (e) => toast.error(e?.response?.data?.message || "Could not archive coupon.") });

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(coupon.code || "");
      setCopied(true);
      toast.success("Coupon code copied.");
      window.setTimeout(() => setCopied(false), 1600);
    } catch { toast.error("Could not copy coupon code."); }
  };

  if (isLoading) return <div className="p-6 text-sm" style={{ color: "var(--text-muted)" }}>Loading coupon details…</div>;
  if (isError || !coupon) return <main className="mx-auto max-w-3xl p-6"><button onClick={() => router.push("/admin/coupons")} className="mb-5 flex items-center gap-2 text-sm" style={{ color: "var(--accent)" }}><ArrowLeft size={16} /> Coupons</button><div className="rounded-xl border p-8 text-center" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}><h1 className="font-semibold">Coupon not found</h1><p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>It may have been archived or you may not have access.</p></div></main>;

  const status = statusLabel(coupon, now);
  const statusStyle = status === "Active" ? { color: "var(--success-text)", backgroundColor: "var(--success-soft)" } : { color: "var(--text-secondary)", backgroundColor: "var(--bg-tertiary)" };
  const targetGroups = [
    { title: "Products", rows: coupon.productIds, icon: Package },
    { title: "Categories", rows: coupon.categoryIds, icon: Layers },
    { title: "Brands", rows: coupon.brandIds, icon: Tag },
  ].filter((group) => group.rows?.length);
  const overview = [
    { title: "Discount", value: couponValue(coupon), icon: Percent },
    { title: "Applies to", value: targetLabel(coupon), icon: Package },
    { title: "Visibility", value: coupon.visibility === "public" ? "Public" : "Private · code required", icon: Globe },
    { title: "Minimum order", value: Number(coupon.minOrderAmount) > 0 ? money(coupon.minOrderAmount) : "No minimum", icon: Tag },
    { title: "Usage limit", value: optionalCount(coupon.usageLimit) == null ? "Not configured" : optionalCount(coupon.usageLimit).toLocaleString(), icon: Users },
    { title: "Total usage", value: optionalCount(coupon.usageCount) == null ? "Not available" : optionalCount(coupon.usageCount).toLocaleString(), icon: Activity },
  ];
  const usageCount = optionalCount(coupon.usageCount);
  const usageLimit = optionalCount(coupon.usageLimit);
  const remainingUses = usageCount == null || usageLimit == null ? null : Math.max(0, usageLimit - usageCount);
  const usagePercent = usageCount == null || usageLimit == null || usageLimit === 0 ? null : Math.min(100, (usageCount / usageLimit) * 100);
  const restrictionDetails = [
    Number(coupon.minOrderAmount) > 0 && { label: "Minimum purchase", value: money(coupon.minOrderAmount) },
    coupon.maxDiscountAmount != null && { label: "Maximum discount", value: money(coupon.maxDiscountAmount) },
    coupon.perCustomerLimit != null && { label: "Per-customer limit", value: `${coupon.perCustomerLimit} use${Number(coupon.perCustomerLimit) === 1 ? "" : "s"}` },
    typeof coupon.stackable === "boolean" && { label: "Combination", value: coupon.stackable ? "May combine with other coupons" : "Cannot combine with other coupons" },
    typeof coupon.customerType === "string" && { label: "Customer eligibility", value: coupon.customerType.replaceAll("_", " ") },
  ].filter(Boolean);
  const activityItems = [
    coupon.createdAt && { label: "Coupon created", at: coupon.createdAt, actor: coupon.createdBy?.name },
    coupon.updatedAt && new Date(coupon.updatedAt).getTime() > new Date(coupon.createdAt || 0).getTime() && {
      label: "Coupon last updated",
      at: coupon.updatedAt,
      actor: coupon.updatedBy?.name,
    },
  ].filter(Boolean);

  return <main className="w-full min-w-0 space-y-4 p-3 sm:p-5" style={{ color: "var(--text-primary)" }}>
    <div className="flex flex-wrap items-center gap-2 text-[13px]" style={{ color: "var(--text-muted)" }}>
      <button onClick={() => router.push("/admin/coupons")} className="inline-flex items-center gap-1.5 hover:underline"><ArrowLeft size={15} />Coupons</button><span>/</span><span style={{ color: "var(--text-secondary)" }}>Coupon Details</span>
    </div>

    <section className="rounded-xl border p-3.5 sm:p-4" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}>
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg" style={{ color: "var(--accent)", backgroundColor: "var(--accent-soft)" }}><Tag size={17} /></span>
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-2"><h1 className="text-lg font-bold sm:text-xl">{coupon.name || coupon.code}</h1><span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide" style={statusStyle}>{status}</span></div>
            {coupon.description && <p className="mb-1.5 max-w-4xl text-[13px] leading-5" style={{ color: "var(--text-secondary)" }}>{coupon.description}</p>}
            <div className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1" style={{ backgroundColor: "var(--bg-tertiary)", borderColor: "var(--border-color)" }}>
              <span className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>Code</span><span className="font-mono text-[13px] font-bold tracking-wide">{coupon.code}</span>
              <button onClick={copyCode} aria-label="Copy coupon code" title="Copy code" className="ml-1 inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium" style={{ color: "var(--accent)" }}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy"}</button>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
          <button onClick={() => router.push(`/admin/coupons?edit=${coupon._id}`)} className="h-8 rounded-lg px-3 text-[12px] font-semibold" style={{ backgroundColor: "var(--accent)", color: "var(--accent-text)" }}>Edit coupon</button>
          <button disabled={toggle.isPending} onClick={() => toggle.mutate()} className="h-8 rounded-lg border px-2.5 text-[12px] font-medium disabled:opacity-50" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}>{coupon.isActive ? "Deactivate" : "Activate"}</button>
          <button disabled={archive.isPending} onClick={() => { if (window.confirm(`Archive ${coupon.code}?`)) archive.mutate(); }} aria-label="Archive coupon" title="Archive coupon" className="grid h-8 w-8 place-items-center rounded-lg border disabled:opacity-50" style={{ color: "var(--text-secondary)", borderColor: "var(--border-color)" }}><Trash2 size={15} /></button>
        </div>
      </div>
    </section>

    <section>
      <div className="mb-2"><h2 className="text-sm font-semibold">Coupon overview</h2></div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5 2xl:grid-cols-6">
        {overview.map(({ title, value, icon: Icon }) => <div key={title} className="flex min-w-0 items-center gap-2 rounded-xl border p-2.5 sm:p-3" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}><span className="shrink-0" style={{ color: "var(--accent)" }}><Icon size={15} /></span><div className="min-w-0"><p className="text-[10px]" style={{ color: "var(--text-muted)" }}>{title}</p><p className="mt-0.5 break-words text-[12px] font-semibold sm:text-[13px]">{value}</p></div></div>)}
      </div>
    </section>

    <div className="grid items-start gap-4 lg:grid-cols-12">
      <section className="min-w-0 overflow-hidden rounded-xl border lg:col-span-7" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}>
        <header className="flex items-center gap-2 border-b px-3.5 py-2.5 sm:px-4" style={{ borderColor: "var(--border-color)" }}><span style={{ color: "var(--accent)" }}><Package size={15} /></span><h2 className="text-sm font-semibold">Eligibility & restrictions</h2></header>
        <div className="space-y-2.5 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-2.5 py-2" style={{ backgroundColor: "var(--bg-tertiary)" }}><span className="text-[11px]" style={{ color: "var(--text-secondary)" }}>Eligible items</span><span className="text-[12px] font-semibold">{targetLabel(coupon)}</span></div>
          {targetGroups.length > 0 ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{targetGroups.map(({ title, rows, icon: Icon }) => <div key={title} className="min-w-0"><p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}><Icon size={13} />{title} · {rows.length}</p><ul className="space-y-1">{rows.map((item, index) => <li key={item?._id || String(item) || index} className="rounded-md border px-2.5 py-1.5 text-[11px]" style={{ borderColor: "var(--border-color)" }}>{item?.name || "Name unavailable"}</li>)}</ul></div>)}</div> : coupon.applyTo === "all" ? <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>This coupon is eligible on all products.</p> : <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>No linked eligible items are available to display.</p>}
          {restrictionDetails.length > 0 && <dl className="grid gap-x-4 gap-y-2 border-t pt-2.5 sm:grid-cols-2" style={{ borderColor: "var(--border-color)" }}>{restrictionDetails.map(({ label, value }) => <div key={label} className="flex min-w-0 items-start justify-between gap-3 text-[11px]"><dt style={{ color: "var(--text-secondary)" }}>{label}</dt><dd className="text-right font-medium capitalize">{value}</dd></div>)}</dl>}
        </div>
      </section>

      <section className="min-w-0 overflow-hidden rounded-xl border lg:col-span-5" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}>
        <header className="flex items-center gap-2 border-b px-3.5 py-2.5 sm:px-4" style={{ borderColor: "var(--border-color)" }}><span style={{ color: "var(--accent)" }}><Percent size={15} /></span><h2 className="text-sm font-semibold">Discount configuration</h2></header>
        <dl className="grid gap-x-4 gap-y-2 p-3.5 text-[11px] sm:grid-cols-2 sm:p-4">
          <div><dt style={{ color: "var(--text-secondary)" }}>Discount type</dt><dd className="mt-0.5 font-semibold">{couponTypeLabel(coupon.type)}</dd></div>
          <div><dt style={{ color: "var(--text-secondary)" }}>Value</dt><dd className="mt-0.5 font-semibold">{couponValue(coupon)}</dd></div>
          {coupon.maxDiscountAmount != null && <div><dt style={{ color: "var(--text-secondary)" }}>Maximum discount</dt><dd className="mt-0.5 font-semibold">{money(coupon.maxDiscountAmount)}</dd></div>}
          <div><dt style={{ color: "var(--text-secondary)" }}>Minimum order</dt><dd className="mt-0.5 font-semibold">{Number(coupon.minOrderAmount) > 0 ? money(coupon.minOrderAmount) : "No minimum"}</dd></div>
          <div className="sm:col-span-2"><dt style={{ color: "var(--text-secondary)" }}>Applicable scope</dt><dd className="mt-0.5 font-semibold">{targetLabel(coupon)}</dd></div>
          {coupon.type === "buy_x_get_y" && <div className="sm:col-span-2"><dt style={{ color: "var(--text-secondary)" }}>Quantity rule</dt><dd className="mt-0.5 font-semibold">Buy {coupon.buyQuantity} eligible items, get {coupon.getQuantity} free</dd></div>}
        </dl>
      </section>
    </div>

    <div className="grid items-start gap-4 lg:grid-cols-12">
      <section className="min-w-0 overflow-hidden rounded-xl border lg:col-span-7" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}>
        <header className="flex items-center gap-2 border-b px-3.5 py-2.5 sm:px-4" style={{ borderColor: "var(--border-color)" }}><span style={{ color: "var(--accent)" }}><Activity size={15} /></span><h2 className="text-sm font-semibold">Coupon usage & performance</h2></header>
        <div className="space-y-3 p-3.5 sm:p-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[{ label: "Successful redemptions", value: usageCount == null ? "Not available" : usageCount.toLocaleString() }, { label: "Usage limit", value: usageLimit == null ? "Not configured" : usageLimit.toLocaleString() }, { label: "Remaining", value: remainingUses == null ? "Not available" : remainingUses.toLocaleString() }, { label: "Unique customers", value: "Not available" }].map((item) => <div key={item.label} className="rounded-lg border px-2.5 py-2" style={{ borderColor: "var(--border-color)" }}><p className="text-[10px]" style={{ color: "var(--text-muted)" }}>{item.label}</p><p className="mt-0.5 text-[12px] font-semibold">{item.value}</p></div>)}
          </div>
          {usagePercent != null && <div><div className="mb-1.5 flex items-center justify-between text-[11px]"><span style={{ color: "var(--text-secondary)" }}>Usage capacity</span><span className="font-semibold">{Math.round(usagePercent)}%</span></div><div className="h-1.5 overflow-hidden rounded-full" style={{ backgroundColor: "var(--bg-tertiary)" }}><div className="h-full rounded-full" style={{ width: `${usagePercent}%`, backgroundColor: "var(--accent)" }} /></div></div>}
          <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Redemption history isn’t included in the available coupon details data.</p>
        </div>
      </section>

      <section className="min-w-0 overflow-hidden rounded-xl border lg:col-span-5" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}>
        <header className="flex items-center gap-2 border-b px-3.5 py-2.5 sm:px-4" style={{ borderColor: "var(--border-color)" }}><span style={{ color: "var(--accent)" }}><CalendarDays size={15} /></span><h2 className="text-sm font-semibold">Validity & schedule</h2></header>
        <div className="grid gap-2 p-3.5 sm:grid-cols-2 sm:p-4">
          {[{ label: "Starts", value: dateTime(coupon.startDate) }, { label: "Expires", value: dateTime(coupon.endDate) }].map((item) => <div key={item.label} className="min-w-0 rounded-lg border px-2.5 py-2" style={{ borderColor: "var(--border-color)" }}><p className="text-[10px]" style={{ color: "var(--text-muted)" }}>{item.label}</p><p className="mt-0.5 break-words text-[11px] font-semibold sm:text-[12px]">{item.value}</p></div>)}
          <div className="col-span-full flex flex-wrap items-center justify-between gap-2 rounded-lg px-2.5 py-2" style={{ backgroundColor: "var(--bg-tertiary)" }}><span className="text-[11px]" style={{ color: "var(--text-secondary)" }}>Current availability</span><span className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold"><span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={statusStyle}>{status}</span>{remaining(coupon, now)}</span></div>
        </div>
      </section>
    </div>

    <section className="overflow-hidden rounded-xl border" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}>
      <header className="flex items-center gap-2 border-b px-3.5 py-2.5 sm:px-4" style={{ borderColor: "var(--border-color)" }}><span style={{ color: "var(--accent)" }}><Eye size={15} /></span><h2 className="text-sm font-semibold">Recent coupon activity</h2></header>
      {activityItems.length ? <ol className="grid gap-2 p-3.5 sm:grid-cols-2 sm:p-4">{activityItems.map((item) => <li key={item.label} className="flex min-w-0 items-start gap-2.5 rounded-lg border px-3 py-2.5" style={{ borderColor: "var(--border-color)" }}><span className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }}><Activity size={14} /></span><div className="min-w-0"><p className="text-[11px] font-semibold">{item.label}</p><p className="mt-0.5 text-[10px]" style={{ color: "var(--text-muted)" }}>{dateTime(item.at)}{item.actor ? ` · ${item.actor}` : ""}</p></div></li>)}</ol> : <p className="p-3.5 text-[11px]" style={{ color: "var(--text-muted)" }}>No activity timestamps are available.</p>}
    </section>
  </main>;
}
