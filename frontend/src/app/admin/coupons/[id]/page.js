"use client";

import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CalendarDays, Check, ClipboardList, Eye, Globe, Hash, Layers, Package, Percent, Tag, Trash2, UserRound } from "lucide-react";
import { couponApi } from "@/apis/admin/couponApi";

const money = (value) => `Rs. ${Number(value || 0).toLocaleString()}`;
const dateTime = (value) => value ? new Date(value).toLocaleString() : "—";
const couponValue = (c) => c?.type === "percentage" ? `${c.value}% off` : c?.type === "fixed" ? `${money(c.value)} off` : c?.type === "free_shipping" ? "Free shipping" : `Buy ${c?.buyQuantity || 0}, get ${c?.getQuantity || 0}`;
const targetLabel = (c) => ({ all: "All products", products: "Specific products", categories: "Specific categories", brands: "Specific brands" }[c?.applyTo] || "All products");
const statusLabel = (c) => !c?.isActive ? "Inactive" : new Date(c.endDate) < new Date() ? "Expired" : new Date(c.startDate) > new Date() ? "Scheduled" : "Active";

export default function CouponDetailsPage() {
  const { id } = useParams();
  const router = useRouter();
  const qc = useQueryClient();
  const { data: coupon, isLoading, isError } = useQuery({ queryKey: ["coupon", id], queryFn: () => couponApi.details(id), enabled: Boolean(id) });
  const { data: redemptions = [], isLoading: redemptionsLoading } = useQuery({ queryKey: ["couponRedemptions", id], queryFn: () => couponApi.redemptions(id), enabled: Boolean(id) });
  const refresh = async () => { await Promise.all([qc.invalidateQueries({ queryKey: ["coupon", id] }), qc.invalidateQueries({ queryKey: ["coupons"] })]); };
  const toggle = useMutation({ mutationFn: () => couponApi.setStatus(id, !coupon.isActive), onSuccess: async () => { await refresh(); toast.success("Coupon status updated."); }, onError: (e) => toast.error(e?.response?.data?.message || "Could not update coupon status.") });
  const archive = useMutation({ mutationFn: () => couponApi.archive(id), onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["coupons"] }); toast.success("Coupon archived."); router.push("/admin/coupons"); }, onError: (e) => toast.error(e?.response?.data?.message || "Could not archive coupon.") });

  if (isLoading) return <div className="p-6 text-sm" style={{ color: "var(--text-muted)" }}>Loading coupon details…</div>;
  if (isError || !coupon) return <main className="mx-auto max-w-3xl p-6"><button onClick={() => router.push("/admin/coupons")} className="mb-5 flex items-center gap-2 text-sm" style={{ color: "var(--accent)" }}><ArrowLeft size={16} /> Coupons</button><div className="rounded-xl border p-8 text-center" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}><h1 className="font-semibold">Coupon not found</h1><p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>It may have been archived or you may not have access.</p></div></main>;

  const targetGroups = [{ title: "Products", rows: coupon.productIds, icon: Package }, { title: "Categories", rows: coupon.categoryIds, icon: Layers }, { title: "Brands", rows: coupon.brandIds, icon: Tag }].filter((group) => group.rows?.length);
  const info = [
    { title: "Coupon code", value: coupon.code, icon: Hash },
    { title: "Discount", value: couponValue(coupon), icon: Percent },
    { title: "Applies to", value: targetLabel(coupon), icon: Package },
    { title: "Visibility", value: coupon.visibility === "public" ? "Public" : "Private · code required", icon: Globe },
    { title: "Minimum order", value: coupon.minOrderAmount ? money(coupon.minOrderAmount) : "No minimum", icon: Tag },
    { title: "Maximum discount", value: coupon.maxDiscountAmount == null ? "No cap" : money(coupon.maxDiscountAmount), icon: Percent },
    { title: "Total usage", value: `${coupon.usageCount || 0} / ${coupon.usageLimit || "Unlimited"}`, icon: ClipboardList },
    { title: "Per customer", value: coupon.perCustomerLimit || 1, icon: UserRound },
    { title: "Starts", value: dateTime(coupon.startDate), icon: CalendarDays },
    { title: "Expires", value: dateTime(coupon.endDate), icon: CalendarDays },
  ];

  return <main className="mx-auto w-full max-w-[1500px] space-y-5 p-4 sm:p-6" style={{ color: "var(--text-primary)" }}>
    <button onClick={() => router.push("/admin/coupons")} className="inline-flex items-center gap-2 text-[13px] font-medium hover:underline" style={{ color: "var(--text-muted)" }}><ArrowLeft size={16} />Coupons</button>
    <section className="flex flex-col justify-between gap-4 rounded-xl border p-5 sm:flex-row sm:items-center" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}>
      <div className="flex min-w-0 items-center gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl" style={{ color: "var(--accent)", backgroundColor: "var(--accent-soft)" }}><Tag size={20} /></span><div className="min-w-0"><p className="text-xs" style={{ color: "var(--text-muted)" }}>Coupon details</p><h1 className="truncate text-xl font-bold">{coupon.name || coupon.code}</h1><p className="mt-0.5 text-sm" style={{ color: "var(--text-muted)" }}>{coupon.code}</p></div></div>
      <div className="flex flex-wrap items-center gap-2"><span className="rounded-full px-3 py-1.5 text-[11px] font-bold uppercase" style={statusLabel(coupon) === "Active" ? { color: "var(--success-text)", backgroundColor: "var(--success-soft)" } : { color: "var(--text-muted)", backgroundColor: "var(--bg-tertiary)" }}>{statusLabel(coupon)}</span><button onClick={() => router.push(`/admin/coupons?edit=${coupon._id}`)} className="h-9 rounded-lg px-3 text-sm font-semibold" style={{ backgroundColor: "var(--accent)", color: "var(--accent-text)" }}>Edit coupon</button><button disabled={toggle.isPending} onClick={() => toggle.mutate()} className="h-9 rounded-lg border px-3 text-sm disabled:opacity-50" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}>{coupon.isActive ? "Deactivate" : "Activate"}</button><button disabled={archive.isPending} onClick={() => { if (window.confirm(`Archive ${coupon.code}?`)) archive.mutate(); }} aria-label="Archive coupon" className="grid h-9 w-9 place-items-center rounded-lg border text-red-600 disabled:opacity-50" style={{ borderColor: "var(--border-color)" }}><Trash2 size={16} /></button></div>
    </section>
    {coupon.description && <p className="rounded-lg border px-4 py-3 text-sm" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)", color: "var(--text-secondary)" }}>{coupon.description}</p>}
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{info.map(({ title, value, icon: Icon }) => <div key={title} className="flex min-w-0 items-start gap-3 rounded-xl border p-4" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}><span className="mt-0.5" style={{ color: "var(--accent)" }}><Icon size={17} /></span><div className="min-w-0"><p className="text-[11px]" style={{ color: "var(--text-muted)" }}>{title}</p><p className="mt-1 break-words text-[13px] font-semibold">{value}</p></div></div>)}</section>
    {targetGroups.length > 0 && <section className="rounded-xl border" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}><header className="border-b px-5 py-4" style={{ borderColor: "var(--border-color)" }}><h2 className="font-semibold">Target selection</h2><p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{targetLabel(coupon)}</p></header><div className="grid gap-4 p-5 md:grid-cols-3">{targetGroups.map(({ title, rows, icon: Icon }) => <div key={title}><p className="mb-2 text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>{title} ({rows.length})</p><ul className="space-y-2">{rows.map((item, index) => <li key={item?._id || String(item) || index} className="flex items-center gap-2 rounded-lg p-2.5 text-sm" style={{ backgroundColor: "var(--bg-tertiary)" }}><Icon size={14} style={{ color: "var(--accent)" }} /><span className="truncate">{item?.name || String(item)}</span></li>)}</ul></div>)}</div></section>}
    <section className="overflow-hidden rounded-xl border" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}><header className="flex items-center gap-2 border-b px-5 py-4" style={{ borderColor: "var(--border-color)" }}><ClipboardList size={17} style={{ color: "var(--accent)" }} /><div><h2 className="font-semibold">Redemption history</h2><p className="mt-0.5 text-xs" style={{ color: "var(--text-muted)" }}>Latest uses of this coupon</p></div></header><div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-[13px]"><thead style={{ backgroundColor: "var(--bg-tertiary)", color: "var(--text-muted)" }}><tr>{["Customer", "Order", "Discount", "Status", "Date"].map((h) => <th key={h} className="px-4 py-3 text-[10px] font-semibold uppercase tracking-wide">{h}</th>)}</tr></thead><tbody>{redemptionsLoading ? <tr><td colSpan="5" className="px-4 py-8 text-center" style={{ color: "var(--text-muted)" }}>Loading redemptions…</td></tr> : redemptions.length ? redemptions.map((row) => <tr key={row._id} className="border-t" style={{ borderColor: "var(--border-color)" }}><td className="px-4 py-3">{row.user_id?.name || row.user_id?.email || "Customer"}</td><td className="px-4 py-3">{row.order_id?.order_number || "—"}</td><td className="px-4 py-3">{money(row.discount_amount)}</td><td className="px-4 py-3 capitalize">{row.status || "—"}</td><td className="px-4 py-3 whitespace-nowrap">{dateTime(row.createdAt)}</td></tr>) : <tr><td colSpan="5" className="px-4 py-10 text-center" style={{ color: "var(--text-muted)" }}>No redemptions recorded yet.</td></tr>}</tbody></table></div></section>
    {(coupon.createdBy || coupon.updatedBy) && <p className="text-xs" style={{ color: "var(--text-muted)" }}>Created by {coupon.createdBy?.name || "—"}{coupon.createdAt ? ` · ${dateTime(coupon.createdAt)}` : ""}{coupon.updatedBy?.name ? ` · Updated by ${coupon.updatedBy.name}` : ""}</p>}
  </main>;
}
