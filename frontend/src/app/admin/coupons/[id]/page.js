"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CalendarDays, Check, Copy, Eye, Globe, Layers, Package, Percent, Tag, Trash2 } from "lucide-react";
import { couponApi } from "@/apis/admin/couponApi";

const money = (value) => `Rs. ${Number(value || 0).toLocaleString()}`;
const dateTime = (value) => value ? new Date(value).toLocaleString() : "Not set";
const couponValue = (c) => c?.type === "percentage" ? `${c.value}% off` : c?.type === "fixed" ? `${money(c.value)} off` : c?.type === "free_shipping" ? "Free shipping" : `Buy ${c?.buyQuantity || 0}, get ${c?.getQuantity || 0}`;
const targetLabel = (c) => ({ all: "All products", products: "Selected products", categories: "Selected categories", brands: "Selected brands" }[c?.applyTo] || "All products");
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
    ...(coupon.maxDiscountAmount != null ? [{ title: "Maximum discount", value: money(coupon.maxDiscountAmount), icon: Percent }] : []),
  ];

  return <main className="mx-auto w-full max-w-[1500px] space-y-4 p-3 sm:p-5" style={{ color: "var(--text-primary)" }}>
    <div className="flex flex-wrap items-center gap-2 text-[13px]" style={{ color: "var(--text-muted)" }}>
      <button onClick={() => router.push("/admin/coupons")} className="inline-flex items-center gap-1.5 hover:underline"><ArrowLeft size={15} />Coupons</button><span>/</span><span style={{ color: "var(--text-secondary)" }}>Coupon Details</span>
    </div>

    <section className="rounded-xl border p-4 sm:p-5" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}>
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl" style={{ color: "var(--accent)", backgroundColor: "var(--accent-soft)" }}><Tag size={19} /></span>
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-2"><h1 className="text-lg font-bold sm:text-xl">{coupon.name || coupon.code}</h1><span className="rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide" style={statusStyle}>{status}</span></div>
            {coupon.description && <p className="mb-2 max-w-3xl text-[13px] leading-5" style={{ color: "var(--text-secondary)" }}>{coupon.description}</p>}
            <div className="inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5" style={{ backgroundColor: "var(--bg-tertiary)", borderColor: "var(--border-color)" }}>
              <span className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>Code</span><span className="font-mono text-[13px] font-bold tracking-wide">{coupon.code}</span>
              <button onClick={copyCode} aria-label="Copy coupon code" title="Copy code" className="ml-1 inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium" style={{ color: "var(--accent)" }}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy"}</button>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
          <button onClick={() => router.push(`/admin/coupons?edit=${coupon._id}`)} className="h-9 rounded-lg px-3.5 text-[13px] font-semibold" style={{ backgroundColor: "var(--accent)", color: "var(--accent-text)" }}>Edit coupon</button>
          <button disabled={toggle.isPending} onClick={() => toggle.mutate()} className="h-9 rounded-lg border px-3 text-[13px] font-medium disabled:opacity-50" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}>{coupon.isActive ? "Deactivate" : "Activate"}</button>
          <button disabled={archive.isPending} onClick={() => { if (window.confirm(`Archive ${coupon.code}?`)) archive.mutate(); }} aria-label="Archive coupon" title="Archive coupon" className="grid h-9 w-9 place-items-center rounded-lg border disabled:opacity-50" style={{ color: "var(--text-secondary)", borderColor: "var(--border-color)" }}><Trash2 size={16} /></button>
        </div>
      </div>
    </section>

    <section>
      <div className="mb-2 flex items-center justify-between"><h2 className="text-sm font-semibold">Coupon overview</h2></div>
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
        {overview.map(({ title, value, icon: Icon }) => <div key={title} className="flex min-w-0 items-start gap-2.5 rounded-xl border p-3" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}><span className="mt-0.5" style={{ color: "var(--accent)" }}><Icon size={16} /></span><div className="min-w-0"><p className="text-[10px]" style={{ color: "var(--text-muted)" }}>{title}</p><p className="mt-0.5 break-words text-[13px] font-semibold">{value}</p></div></div>)}
      </div>
    </section>

    <div className="grid items-start gap-4 lg:grid-cols-[1.35fr_1fr]">
      <section className="overflow-hidden rounded-xl border" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}>
        <header className="flex items-center gap-2.5 border-b px-4 py-3" style={{ borderColor: "var(--border-color)" }}><span style={{ color: "var(--accent)" }}><Package size={16} /></span><div><h2 className="text-sm font-semibold">Eligibility & restrictions</h2><p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Who and what qualifies for this coupon</p></div></header>
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2.5" style={{ backgroundColor: "var(--bg-tertiary)" }}><span className="text-[12px]" style={{ color: "var(--text-secondary)" }}>Eligible items</span><span className="text-[12px] font-semibold">{targetLabel(coupon)}</span></div>
          {Number(coupon.minOrderAmount) > 0 && <div className="flex items-center justify-between gap-2 px-1 text-[12px]"><span style={{ color: "var(--text-secondary)" }}>Minimum purchase</span><span className="font-semibold">{money(coupon.minOrderAmount)}</span></div>}
          {targetGroups.length > 0 ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{targetGroups.map(({ title, rows, icon: Icon }) => <div key={title} className="min-w-0"><p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}><Icon size={13} />{title} · {rows.length}</p><ul className="space-y-1.5">{rows.map((item, index) => <li key={item?._id || String(item) || index} className="rounded-md border px-2.5 py-2 text-[12px]" style={{ borderColor: "var(--border-color)" }}>{item?.name || "Name unavailable"}</li>)}</ul></div>)}</div> : coupon.applyTo === "all" ? <p className="rounded-lg border border-dashed px-3 py-3 text-[12px]" style={{ borderColor: "var(--border-color)", color: "var(--text-secondary)" }}>This coupon is eligible on all products.</p> : <p className="rounded-lg border border-dashed px-3 py-3 text-[12px]" style={{ borderColor: "var(--border-color)", color: "var(--text-muted)" }}>No linked eligible items are available to display.</p>}
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}>
        <header className="flex items-center gap-2.5 border-b px-4 py-3" style={{ borderColor: "var(--border-color)" }}><span style={{ color: "var(--accent)" }}><CalendarDays size={16} /></span><div><h2 className="text-sm font-semibold">Validity & schedule</h2><p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Availability window and current status</p></div></header>
        <div className="grid gap-2 p-4 sm:grid-cols-2">
          {[{ label: "Starts", value: dateTime(coupon.startDate) }, { label: "Expires", value: dateTime(coupon.endDate) }].map((item) => <div key={item.label} className="rounded-lg border p-3" style={{ borderColor: "var(--border-color)" }}><p className="text-[10px]" style={{ color: "var(--text-muted)" }}>{item.label}</p><p className="mt-1 text-[12px] font-semibold">{item.value}</p></div>)}
          <div className="col-span-full flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2.5" style={{ backgroundColor: "var(--bg-tertiary)" }}><span className="text-[12px]" style={{ color: "var(--text-secondary)" }}>Current availability</span><span className="flex items-center gap-2 text-[12px] font-semibold"><span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={statusStyle}>{status}</span>{remaining(coupon, now)}</span></div>
        </div>
      </section>
    </div>

    {(coupon.createdBy || coupon.updatedBy) && <p className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--text-muted)" }}><Eye size={13} />Created by {coupon.createdBy?.name || "—"}{coupon.createdAt ? ` · ${dateTime(coupon.createdAt)}` : ""}{coupon.updatedBy?.name ? ` · Updated by ${coupon.updatedBy.name}` : ""}</p>}
  </main>;
}
