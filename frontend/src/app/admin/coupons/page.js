"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Award, CalendarDays, ChevronDown, ClipboardList, Eye, Folder, Info, Layers, MoreVertical, Package, Plus, Search, Tag, Trash2, X } from "lucide-react";
import { couponApi } from "@/apis/admin/couponApi";
import { SelectionModal } from "../discounts/_components/discountModals";

const emptyForm = (applyTo = "all") => ({ code: "", name: "", description: "", type: "percentage", value: "", minOrderAmount: "", maxDiscountAmount: "", startDate: "", endDate: "", usageLimit: "", perCustomerLimit: "", visibility: "public", applyTo, productIds: "", categoryIds: "", brandIds: "", buyQuantity: "", getQuantity: "", isActive: false });
const idsFrom = (items = []) => items.filter((item) => item != null).map((item) => String(item?._id || item?.id || item)).filter(Boolean);
const displayType = (coupon) => coupon.type === "percentage" ? `${coupon.value}% off` : coupon.type === "fixed" ? `Rs. ${Number(coupon.value).toLocaleString()} off` : coupon.type === "free_shipping" ? "Free shipping" : `Buy ${coupon.buyQuantity}, get ${coupon.getQuantity}`;
const couponTypeLabel = (type) => type === "percentage" ? "Percentage discount (%)" : type === "fixed" ? "Fixed amount (Rs.)" : type === "free_shipping" ? "Free shipping" : "Buy X Get Y";
const getCouponStatus = (coupon) => !coupon.isActive ? "Inactive" : new Date(coupon.startDate) > new Date() ? "Scheduled" : new Date(coupon.endDate) < new Date() ? "Expired" : "Active";

export default function CouponsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [historyId, setHistoryId] = useState(null);
  const [detailsCoupon, setDetailsCoupon] = useState(null);
  const [actionMenuId, setActionMenuId] = useState(null);
  const [actionMenuPosition, setActionMenuPosition] = useState(null);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [selectionType, setSelectionType] = useState(null);
  const [selectedTargetItems, setSelectedTargetItems] = useState({ product: [], category: [], brand: [] });
  const [targetSearch, setTargetSearch] = useState("");
  const [debouncedTargetSearch, setDebouncedTargetSearch] = useState("");
  const createMenuRef = useRef(null);
  const actionMenuRef = useRef(null);
  const { data, isLoading } = useQuery({ queryKey: ["coupons", search, status, page], queryFn: () => couponApi.list({ search, status, page, limit: 20 }) });
  const { data: editCouponData } = useQuery({ queryKey: ["coupon", editId], queryFn: () => couponApi.details(editId), enabled: Boolean(editId) });
  const { data: targetOptions = [] } = useQuery({
    queryKey: ["couponTargetOptions", selectionType, debouncedTargetSearch],
    queryFn: () => couponApi.targetOptions({ product: "products", category: "categories", brand: "brands" }[selectionType], debouncedTargetSearch),
    enabled: formOpen && Boolean(selectionType),
  });
  const { data: redemptions = [], isLoading: historyLoading } = useQuery({ queryKey: ["couponRedemptions", historyId], queryFn: () => couponApi.redemptions(historyId), enabled: Boolean(historyId) });
  const rows = data?.data || [];
  const stats = data?.stats || {};
  const refresh = () => qc.invalidateQueries({ queryKey: ["coupons"] });
  const closeForm = () => { setFormOpen(false); setSelectionType(null); setEditing(null); };
  const save = useMutation({ mutationFn: ({ id, payload }) => id ? couponApi.update(id, payload) : couponApi.create(payload), onSuccess: () => { refresh(); closeForm(); toast.success(editing ? "Coupon updated." : "Coupon created."); }, onError: (e) => toast.error(e?.response?.data?.message || "Could not save coupon.") });
  const toggle = useMutation({ mutationFn: ({ id, active }) => couponApi.setStatus(id, active), onSuccess: () => { refresh(); toast.success("Coupon status updated."); }, onError: (e) => toast.error(e?.response?.data?.message || "Could not update status.") });
  const archive = useMutation({ mutationFn: couponApi.archive, onSuccess: () => { refresh(); toast.success("Coupon archived."); }, onError: (e) => toast.error(e?.response?.data?.message || "Could not archive coupon.") });
  const cardStyle = { backgroundColor: "var(--bg-card)", border: "1px solid var(--border-color)" };
  const inputStyle = { backgroundColor: "var(--bg-tertiary)", border: "1px solid var(--border-color)", color: "var(--text-primary)" };
  const visibleRows = rows;
  const pagination = data?.pagination || { page: 1, pages: 1, total: 0 };
  useEffect(() => { if (!isLoading && page > pagination.pages) setPage(Math.max(1, pagination.pages)); }, [isLoading, page, pagination.pages]);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedTargetSearch(targetSearch.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [targetSearch]);
  useEffect(() => {
    const closeOutsideMenus = (event) => {
      if (createMenuRef.current && !createMenuRef.current.contains(event.target)) setCreateMenuOpen(false);
      if (actionMenuRef.current?.contains(event.target) || event.target.closest?.("[data-coupon-action-trigger]")) return;
      setActionMenuId(null);
      setActionMenuPosition(null);
    };
    const closeMenusOnScroll = () => {
      setCreateMenuOpen(false);
      setActionMenuId(null);
      setActionMenuPosition(null);
    };
    const onKeyDown = (event) => { if (event.key === "Escape") closeMenusOnScroll(); };
    document.addEventListener("mousedown", closeOutsideMenus);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", closeMenusOnScroll, true);
    window.addEventListener("resize", closeMenusOnScroll);
    return () => {
      document.removeEventListener("mousedown", closeOutsideMenus);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", closeMenusOnScroll, true);
      window.removeEventListener("resize", closeMenusOnScroll);
    };
  }, []);

  const openCreate = (applyTo = "all") => { setEditing(null); setSelectionType(null); setSelectedTargetItems({ product: [], category: [], brand: [] }); setTargetSearch(""); setForm(emptyForm(applyTo)); setCreateMenuOpen(false); setFormOpen(true); };
  const openTargetSelection = (type) => { setTargetSearch(""); setSelectionType(type); };
  const toggleActionMenu = (event, id) => {
    if (actionMenuId === id) { setActionMenuId(null); setActionMenuPosition(null); return; }
    const rect = event.currentTarget.getBoundingClientRect();
    const menuHeight = 220;
    const top = rect.bottom + menuHeight + 8 > window.innerHeight ? Math.max(8, rect.top - menuHeight - 4) : rect.bottom + 4;
    setActionMenuPosition({ top, left: Math.max(8, Math.min(rect.right - 192, window.innerWidth - 200)) });
    setActionMenuId(id);
  };
  const openEdit = async (coupon) => {
    let editableCoupon = coupon;
    const targetKeys = ["productIds", "categoryIds", "brandIds"];
    if (coupon?._id && targetKeys.some((key) => (coupon[key] || []).some((item) => !item?.name))) {
      try {
        editableCoupon = await couponApi.details(coupon._id);
      } catch (error) {
        toast.error(error?.response?.data?.message || "Could not load coupon targets.");
        return;
      }
    }
    const currentCoupon = editableCoupon;
    setEditing(currentCoupon);
    setSelectionType(null);
    setTargetSearch("");
    setSelectedTargetItems({
      product: (currentCoupon.productIds || []).filter((item) => item && typeof item === "object" && item.name),
      category: (currentCoupon.categoryIds || []).filter((item) => item && typeof item === "object" && item.name),
      brand: (currentCoupon.brandIds || []).filter((item) => item && typeof item === "object" && item.name),
    });
    setForm({ ...emptyForm(), ...currentCoupon, startDate: currentCoupon.startDate ? new Date(currentCoupon.startDate).toISOString().slice(0, 16) : "", endDate: currentCoupon.endDate ? new Date(currentCoupon.endDate).toISOString().slice(0, 16) : "", productIds: idsFrom(currentCoupon.productIds || []).join(", "), categoryIds: idsFrom(currentCoupon.categoryIds || []).join(", "), brandIds: idsFrom(currentCoupon.brandIds || []).join(", "), value: String(currentCoupon.value ?? ""), minOrderAmount: String(currentCoupon.minOrderAmount ?? ""), maxDiscountAmount: String(currentCoupon.maxDiscountAmount ?? ""), usageLimit: currentCoupon.usageLimit == null ? "" : String(currentCoupon.usageLimit), perCustomerLimit: String(currentCoupon.perCustomerLimit ?? 1), buyQuantity: String(currentCoupon.buyQuantity ?? 1), getQuantity: String(currentCoupon.getQuantity ?? 1) });
    setFormOpen(true);
  };
  useEffect(() => {
    if (!editId || !editCouponData) return;
    const timer = window.setTimeout(() => {
      openEdit(editCouponData);
      router.replace("/admin/coupons");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [editId, editCouponData, router]);
  const submit = (event) => {
    event.preventDefault();
    if (!form.type || !form.startDate || !form.endDate || new Date(form.endDate) <= new Date(form.startDate)) { toast.error("Choose a discount type and a valid start and expiry date."); return; }
    if (form.applyTo === "products" && !form.productIds.trim()) { toast.error("Select at least one product for this coupon."); return; }
    if (form.applyTo === "categories" && !form.categoryIds.trim()) { toast.error("Select at least one category for this coupon."); return; }
    if (form.applyTo === "brands" && !form.brandIds.trim()) { toast.error("Select at least one brand for this coupon."); return; }
    const payload = { ...form, visibility: editing ? form.visibility : "public", code: form.code.trim().toUpperCase(), name: form.name.trim(), value: Number(form.value) || 0, minOrderAmount: Number(form.minOrderAmount) || 0, maxDiscountAmount: form.maxDiscountAmount === "" ? null : Number(form.maxDiscountAmount), usageLimit: form.usageLimit === "" ? null : Number(form.usageLimit), perCustomerLimit: Number(form.perCustomerLimit), startDate: new Date(form.startDate).toISOString(), endDate: new Date(form.endDate).toISOString(), productIds: form.productIds.split(",").map((v) => v.trim()).filter(Boolean), categoryIds: form.categoryIds.split(",").map((v) => v.trim()).filter(Boolean), brandIds: form.brandIds.split(",").map((v) => v.trim()).filter(Boolean) };
    if (payload.type === "free_shipping" || payload.type === "buy_x_get_y") payload.value = 0;
    if (payload.type === "buy_x_get_y") {
      payload.buyQuantity = Number(form.buyQuantity) || 0;
      payload.getQuantity = Number(form.getQuantity) || 0;
    } else {
      // Quantity fields are irrelevant for other coupon types. Keep them null;
      // the API correctly validates these only when type is buy_x_get_y.
      payload.buyQuantity = null;
      payload.getQuantity = null;
    }
    save.mutate({ id: editing?._id, payload });
  };

  return (
    <div className="w-full min-h-screen" style={{ color: "var(--text-primary)" }}>
      <div className="w-full space-y-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div><h1 className="text-[24px] leading-7 font-bold tracking-tight">Coupons</h1><p className="text-[13px] mt-1" style={{ color: "var(--text-muted)" }}>Create and manage store coupon codes.</p></div>
          <div className="relative self-start md:self-auto" ref={createMenuRef}>
            <button type="button" aria-haspopup="menu" aria-expanded={createMenuOpen} onClick={() => setCreateMenuOpen((open) => !open)} className="h-9 px-4 rounded-lg text-[13px] font-semibold flex items-center justify-center gap-2 transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" style={{ backgroundColor: "var(--accent)", color: "var(--accent-text)" }}><Plus size={16} /> Create Coupon <ChevronDown size={14} className={`transition-transform ${createMenuOpen ? "rotate-180" : ""}`} /></button>
            {createMenuOpen && <div role="menu" className="absolute end-0 top-full z-50 mt-2 w-56 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border p-1.5 shadow-xl" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)", boxShadow: "var(--shadow-lg)" }}>
              {[{ target: "all", title: "All Products Coupon", description: "Apply coupon on all products", Icon: Tag }, { target: "products", title: "Product Coupon", description: "Apply coupon on selected products", Icon: Package }, { target: "categories", title: "Category Coupon", description: "Apply coupon on selected categories", Icon: Folder }, { target: "brands", title: "Brand Coupon", description: "Apply coupon on selected brands", Icon: Award }].map(({ target, title, description, Icon }) => <button key={target} role="menuitem" type="button" onClick={() => openCreate(target)} className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500"><span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}><Icon size={16} /></span><span className="min-w-0 flex-1"><span className="block break-words text-[12px] font-semibold leading-snug">{title}</span><span className="mt-0.5 block whitespace-normal break-words text-[10px] leading-snug" style={{ color: "var(--text-muted)" }}>{description}</span></span></button>)}
            </div>}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          {[{ label: "Total Coupons", value: stats.total || 0 }, { label: "Active Coupons", value: stats.active || 0 }, { label: "Total Redemptions", value: stats.totalRedemptions || 0 }, { label: "Discount Given", value: `Rs. ${Number(stats.totalDiscountGiven || 0).toLocaleString()}` }].map((s) => <div key={s.label} className="rounded-lg p-3 sm:p-4" style={cardStyle}><p className="text-[11px] sm:text-[12px] font-medium truncate" style={{ color: "var(--text-muted)" }}>{s.label}</p><p className="text-[18px] sm:text-[20px] font-bold mt-1">{s.value}</p></div>)}
        </div>
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="relative w-full md:w-[400px]"><Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2" style={{ color: "var(--text-muted)" }} /><input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search coupon code or name..." className="w-full h-9 ps-9 pe-3 rounded-lg text-[13px] outline-none" style={inputStyle} /></div>
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-9 min-w-36 rounded-lg px-3 text-[13px] outline-none" style={inputStyle}><option value="all">All status</option><option value="active">Active</option><option value="inactive">Inactive / expired</option></select>
        </div>
        <div className="rounded-lg overflow-hidden" style={cardStyle}>
          <div className="overflow-x-auto"><table className="w-full min-w-[980px] text-left text-[13px]"><thead style={{ backgroundColor: "var(--bg-tertiary)", color: "var(--text-muted)" }}><tr>{["Coupon", "Applies To", "Discount", "Visibility", "Usage", "Expires", "Status", "Actions"].map((h) => <th key={h} className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wide">{h}</th>)}</tr></thead>
            <tbody>{isLoading ? <tr><td colSpan="8" className="px-4 py-10 text-center" style={{ color: "var(--text-muted)" }}>Loading coupons…</td></tr> : visibleRows.length ? visibleRows.map((coupon) => <tr key={coupon._id} className="border-t transition-colors hover:bg-subtle/40" style={{ borderColor: "var(--border-color)" }}>
              <td className="px-4 py-3"><button onClick={() => router.push(`/admin/coupons/${coupon._id}`)} className="text-left font-bold hover:text-blue-600">{coupon.code}</button><p className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>{coupon.name}</p></td><td className="px-4 py-3">{coupon.applyTo === "all" ? "All products" : `Specific ${coupon.applyTo}`}</td><td className="px-4 py-3">{displayType(coupon)}{coupon.minOrderAmount > 0 && <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Min. Rs. {Number(coupon.minOrderAmount).toLocaleString()}</p>}</td><td className="px-4 py-3 capitalize">{coupon.visibility}</td><td className="px-4 py-3 whitespace-nowrap">{coupon.usageCount || 0}{coupon.usageLimit ? ` / ${coupon.usageLimit}` : " / ∞"}</td><td className="px-4 py-3 whitespace-nowrap">{new Date(coupon.endDate).toLocaleDateString()}</td><td className="px-4 py-3"><span className="rounded-full px-2.5 py-1 text-[10px] font-bold uppercase" style={getCouponStatus(coupon) === "Active" ? { backgroundColor: "var(--success-soft)", color: "var(--success-text)" } : { backgroundColor: "var(--bg-tertiary)", color: "var(--text-muted)" }}>{getCouponStatus(coupon)}</span></td><td className="px-4 py-3 text-right"><button aria-label={`Actions for ${coupon.code}`} data-coupon-action-trigger="true" onClick={(event) => toggleActionMenu(event, coupon._id)} className="rounded-md p-2 hover:bg-subtle"><MoreVertical size={16} /></button></td>
            </tr>) : <tr><td colSpan="8" className="px-4 py-12 text-center" style={{ color: "var(--text-muted)" }}>No coupons found.</td></tr>}</tbody></table></div>
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-4 py-3 text-xs" style={{ borderTop: "1px solid var(--border-color)", color: "var(--text-muted)" }}><span>{pagination.total ? `Showing ${(pagination.page - 1) * pagination.limit + 1}–${Math.min(pagination.page * pagination.limit, pagination.total)} of ${pagination.total} coupons` : "No coupons"}</span><div className="flex gap-2"><button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1 || isLoading} className="h-8 rounded-md border px-3 disabled:opacity-40" style={{ borderColor: "var(--border-color)" }}>Previous</button><span className="px-1 py-2">Page {pagination.page} of {pagination.pages}</span><button type="button" onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))} disabled={page >= pagination.pages || isLoading} className="h-8 rounded-md border px-3 disabled:opacity-40" style={{ borderColor: "var(--border-color)" }}>Next</button></div></div>
        </div>
      </div>

      {actionMenuId && actionMenuPosition && typeof document !== "undefined" && createPortal(<div ref={actionMenuRef} className="fixed z-[200] w-48 rounded-xl border p-1.5 text-left shadow-xl" style={{ top: actionMenuPosition.top, left: actionMenuPosition.left, backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)", boxShadow: "var(--shadow-lg)" }}><button onClick={() => { router.push(`/admin/coupons/${actionMenuId}`); setActionMenuId(null); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-subtle"><Eye size={15} />View details</button><button onClick={() => { const coupon = visibleRows.find((row) => row._id === actionMenuId); setActionMenuId(null); if (coupon) openEdit(coupon); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-subtle"><Tag size={15} />Edit coupon</button><button onClick={() => { const coupon = visibleRows.find((row) => row._id === actionMenuId); setActionMenuId(null); if (coupon) toggle.mutate({ id: coupon._id, active: !coupon.isActive }); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-subtle">{visibleRows.find((row) => row._id === actionMenuId)?.isActive ? "Deactivate" : "Activate"}</button><button onClick={() => { setHistoryId(actionMenuId); setActionMenuId(null); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-subtle"><ClipboardList size={15} />Redemption history</button><button onClick={() => { const coupon = visibleRows.find((row) => row._id === actionMenuId); setActionMenuId(null); if (coupon && window.confirm(`Archive ${coupon.code}?`)) archive.mutate(coupon._id); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50"><Trash2 size={15} />Archive</button></div>, document.body)}

      {formOpen && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-3" onMouseDown={(e) => { if (e.target === e.currentTarget) closeForm(); }}>
        <form onSubmit={submit} className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border shadow-2xl" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}>
          <header className="flex shrink-0 items-center justify-between gap-3 border-b px-5 py-4" style={{ backgroundColor: "var(--bg-tertiary)", borderColor: "var(--border-color)" }}>
            <div className="flex min-w-0 items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg" style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}><Tag size={19} /></span><div className="min-w-0"><h2 className="truncate text-[16px] font-bold">{editing ? "Edit Coupon" : "Create " + (form.applyTo === "products" ? "Product" : form.applyTo === "categories" ? "Category" : form.applyTo === "brands" ? "Brand" : "All Products") + " Coupon"}</h2><p className="mt-0.5 truncate text-[11px]" style={{ color: "var(--text-muted)" }}>{editing ? "Update the coupon rules and schedule." : "Apply a coupon on " + (form.applyTo === "all" ? "all products." : "selected " + form.applyTo + ".")}</p></div></div>
            <button type="button" onClick={closeForm} className="shrink-0 rounded-md p-2 transition hover:bg-black/5" aria-label="Close coupon form" style={{ color: "var(--text-muted)" }}><X size={18} /></button>
          </header>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
            <section><SectionHeading icon={Info} title="Basic Information" subtitle="Give your coupon a clear identity" /><div className="rounded-xl border p-4" style={{ borderColor: "var(--border-color)" }}><div className="grid gap-3 sm:grid-cols-2">
              <Field label="Coupon code *"><input required maxLength={40} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="e.g., SUMMER20" disabled={Boolean(editing)} className="coupon-input" /></Field>
              <Field label="Display name *"><input required maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g., Summer savings" className="coupon-input" /></Field>
              <Field label="Description" className="sm:col-span-2"><textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Add optional customer-facing details" className="coupon-input coupon-textarea" /></Field>
            </div></div></section>

            <section><SectionHeading icon={Package} title="Voucher Applicability" subtitle="Choose which products qualify for this voucher" /><div className="space-y-3 rounded-xl border p-4" style={{ borderColor: "var(--border-color)" }}>
              <Field label="Applies to"><select value={form.applyTo} onChange={(e) => setForm((previous) => ({ ...previous, applyTo: e.target.value }))} className="coupon-input"><option value="all">All Products</option><option value="products">Specific Products</option><option value="categories">Specific Categories</option><option value="brands">Specific Brands</option></select></Field>
              {form.applyTo === "all" ? <div className="rounded-lg border p-3 text-xs" style={{ backgroundColor: "var(--bg-tertiary)", borderColor: "var(--border-color)", color: "var(--text-secondary)" }}>This voucher applies to all eligible products in the store.</div> : (() => {
                const type = form.applyTo === "products" ? "product" : form.applyTo === "categories" ? "category" : "brand";
                const key = type === "product" ? "productIds" : type === "category" ? "categoryIds" : "brandIds";
                const label = type === "product" ? "Products" : type === "category" ? "Categories" : "Brands";
                const selectedIds = form[key].split(",").map((id) => id.trim()).filter(Boolean);
                const knownItems = new Map((selectedTargetItems[type] || []).map((item) => [String(item._id || item.id), item]));
                const selectedItems = selectedIds.map((id) => knownItems.get(id) || { _id: id, name: "Selected " + type });
                const removeItem = (removedId) => {
                  setForm((previous) => ({ ...previous, [key]: previous[key].split(",").map((id) => id.trim()).filter((id) => id && id !== removedId).join(",") }));
                  setSelectedTargetItems((previous) => ({ ...previous, [type]: (previous[type] || []).filter((item) => String(item._id || item.id) !== removedId) }));
                };
                const clearItems = () => {
                  setForm((previous) => ({ ...previous, [key]: "" }));
                  setSelectedTargetItems((previous) => ({ ...previous, [type]: [] }));
                };
                return <div className="space-y-3 rounded-lg border p-3" style={{ borderColor: "var(--border-color)" }}>
                  <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[12px] font-semibold">{selectedIds.length} {label.toLowerCase()} selected</p><div className="flex items-center gap-2"><button type="button" onClick={() => openTargetSelection(type)} className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-[11px] font-semibold transition hover:brightness-110" style={{ backgroundColor: "var(--accent)", color: "var(--accent-text)" }}><Plus size={14} />{selectedIds.length ? "Manage " + label : "Select " + label}</button>{selectedIds.length > 0 && <button type="button" onClick={clearItems} className="rounded-md px-2 py-1 text-[11px] font-semibold underline" style={{ color: "var(--text-muted)" }}>Clear selection</button>}</div></div>
                  {selectedItems.length > 0 ? <div className="flex flex-wrap gap-2">{selectedItems.map((item, index) => {
                    const selectedId = selectedIds[index];
                    return <span key={selectedId} className="inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px]" style={{ backgroundColor: "var(--bg-tertiary)", borderColor: "var(--border-color)" }}><span className="max-w-56 truncate">{item.name || "Selected " + type}</span><button type="button" onClick={() => removeItem(selectedId)} aria-label={`Remove ${item.name || type}`} className="rounded-full p-0.5 transition hover:bg-black/10"><X size={12} /></button></span>;
                  })}</div> : <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>Search and select one or more {label.toLowerCase()} to include.</p>}
                </div>;
              })()}
            </div></section>

            <section><SectionHeading icon={Tag} title="Coupon Value" subtitle="Configure how the coupon is calculated" /><div className="rounded-xl border p-4" style={{ borderColor: "var(--border-color)" }}><div className="grid gap-3 sm:grid-cols-2">
              <Field label="Discount type"><div className="coupon-input flex items-center" aria-label="Discount type">{couponTypeLabel(form.type)}</div></Field>
              {!['free_shipping', 'buy_x_get_y'].includes(form.type) && <Field label={form.type === "percentage" ? "Discount percentage (%) *" : "Discount amount (Rs.) *"}><input required type="number" min="0.01" max={form.type === "percentage" ? 100 : undefined} step="0.01" value={form.value} onChange={(e) => setForm((current) => ({ ...current, value: e.target.value }))} placeholder={form.type === "percentage" ? "e.g., 20" : "e.g., 200"} className="coupon-input" /></Field>}
              {form.type === "buy_x_get_y" && <><Field label="Buy quantity *"><input type="number" min="1" required value={form.buyQuantity} onChange={(e) => setForm({ ...form, buyQuantity: e.target.value })} className="coupon-input" /></Field><Field label="Get quantity *"><input type="number" min="1" required value={form.getQuantity} onChange={(e) => setForm({ ...form, getQuantity: e.target.value })} className="coupon-input" /></Field></>}
              {form.type === "percentage" && <Field label="Maximum discount (Rs.)"><input type="number" min="0" step="0.01" value={form.maxDiscountAmount} onChange={(e) => setForm({ ...form, maxDiscountAmount: e.target.value })} placeholder="No cap" className="coupon-input" /></Field>}
            </div></div></section>

            <section><SectionHeading icon={Layers} title="Conditions & Limits" subtitle="Control when and how often the coupon can be used" /><div className="rounded-xl border p-4" style={{ borderColor: "var(--border-color)" }}><div className="grid gap-3 sm:grid-cols-2">
              <Field label="Minimum order amount (Rs.)"><input type="number" min="0" step="0.01" value={form.minOrderAmount} onChange={(e) => setForm({ ...form, minOrderAmount: e.target.value })} placeholder="No minimum" className="coupon-input" /></Field>
              <Field label="Total usage limit"><input type="number" min="1" value={form.usageLimit} onChange={(e) => setForm({ ...form, usageLimit: e.target.value })} placeholder="Unlimited" className="coupon-input" /></Field>
              <Field label="Uses per customer *"><input type="number" min="1" required value={form.perCustomerLimit} onChange={(e) => setForm({ ...form, perCustomerLimit: e.target.value })} placeholder="Enter a limit" className="coupon-input" /></Field>
            </div></div></section>

            <section><SectionHeading icon={CalendarDays} title="Schedule & Status" subtitle="Choose when the coupon is available" /><div className="rounded-xl border p-4" style={{ borderColor: "var(--border-color)" }}><div className="grid gap-3 sm:grid-cols-2">
              <Field label="Start date *"><input required type="datetime-local" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="coupon-input" /></Field>
              <Field label="End date *"><input required type="datetime-local" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="coupon-input" /></Field>
              <label className="flex items-center gap-2 self-end pb-2 text-[12px] font-medium"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} className="accent-blue-600" /> Activate coupon immediately</label>
            </div></div></section>
          </div>
          <div className="flex shrink-0 justify-end gap-2 border-t px-5 py-3" style={{ backgroundColor: "var(--bg-tertiary)", borderColor: "var(--border-color)" }}><button type="button" onClick={closeForm} className="h-9 rounded-lg border px-4 text-sm font-medium" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}>Cancel</button><button disabled={save.isPending} className="h-9 rounded-lg px-4 text-sm font-semibold disabled:opacity-60" style={{ backgroundColor: "var(--accent)", color: "var(--accent-text)" }}>{save.isPending ? "Saving…" : editing ? "Save changes" : "Create coupon"}</button></div>
          <style jsx>{`.coupon-input { width:100%; height:36px; margin-top:6px; padding:0 10px; border-radius:7px; outline:none; font-size:13px; background:var(--bg-tertiary); border:1px solid var(--border-color); color:var(--text-primary); transition:border-color .16s ease, box-shadow .16s ease; } .coupon-input:focus { border-color:var(--accent); box-shadow:0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent); } .coupon-value-prompt { display:flex; min-height:60px; align-items:center; gap:10px; margin-top:6px; padding:10px 12px; border:1px dashed var(--border-color); border-radius:9px; background:var(--bg-tertiary); color:var(--text-secondary); } .coupon-value-prompt-icon { display:grid; width:30px; height:30px; flex:none; place-items:center; border-radius:8px; background:var(--accent-soft); color:var(--accent); } .coupon-value-prompt strong,.coupon-value-prompt small { display:block; } .coupon-value-prompt strong { font-size:11px; color:var(--text-primary); } .coupon-value-prompt small { margin-top:2px; font-size:10px; line-height:1.4; color:var(--text-muted); } .coupon-textarea { height:72px; padding:9px 10px; resize:vertical; }`}</style>
        </form>
      </div>}
      {formOpen && selectionType && <SelectionModal
        type={selectionType}
        items={targetOptions}
        selectedIds={(selectionType === "product" ? form.productIds : selectionType === "category" ? form.categoryIds : form.brandIds).split(",").map((id) => id.trim()).filter(Boolean)}
        inputStyle={inputStyle}
        cardStyle={cardStyle}
        hideProductTotal
        onSearchChange={setTargetSearch}
        onClose={() => { setSelectionType(null); setTargetSearch(""); }}
        onApply={(ids, items = []) => {
          const key = selectionType === "product" ? "productIds" : selectionType === "category" ? "categoryIds" : "brandIds";
          setSelectedTargetItems((previous) => {
            const type = selectionType;
            const byId = new Map((previous[type] || []).map((item) => [String(item._id || item.id), item]));
            items.forEach((item) => byId.set(String(item._id || item.id), item));
            return { ...previous, [type]: ids.map((id) => byId.get(String(id)) || { _id: String(id), name: "Selected " + type }) };
          });
          setForm((previous) => ({ ...previous, [key]: ids.join(",") }));
          setSelectionType(null);
          setTargetSearch("");
        }}
      />}

      {historyId && <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-3" onMouseDown={(e) => { if (e.target === e.currentTarget) setHistoryId(null); }}><div className="w-full max-w-2xl max-h-[80vh] overflow-y-auto rounded-xl border p-5" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}><div className="flex items-center justify-between"><h2 className="text-lg font-bold">Redemption history</h2><button onClick={() => setHistoryId(null)}><X size={18} /></button></div>{historyLoading ? <p className="py-8 text-sm">Loading redemptions…</p> : redemptions.length ? <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[520px] text-sm"><thead><tr className="text-left" style={{ color: "var(--text-muted)" }}><th className="py-2">Customer</th><th>Order</th><th>Discount</th><th>Status</th><th>Date</th></tr></thead><tbody>{redemptions.map((r) => <tr key={r._id} className="border-t" style={{ borderColor: "var(--border-color)" }}><td className="py-2">{r.user_id?.name || r.user_id?.email || "Customer"}</td><td>{r.order_id?.order_number || "—"}</td><td>Rs. {Number(r.discount_amount).toLocaleString()}</td><td className="capitalize">{r.status}</td><td>{new Date(r.createdAt).toLocaleDateString()}</td></tr>)}</tbody></table></div> : <p className="py-8 text-center text-sm" style={{ color: "var(--text-muted)" }}>No redemptions yet.</p>}</div></div>}

      {detailsCoupon && <div className="fixed inset-0 z-[105] flex items-center justify-center bg-black/50 p-3" onMouseDown={(e) => { if (e.target === e.currentTarget) setDetailsCoupon(null); }}><div className="w-full max-w-lg rounded-xl border p-5" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}><div className="flex items-start justify-between"><div><p className="text-xs uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>Coupon details</p><h2 className="mt-1 text-lg font-bold">{detailsCoupon.code}</h2><p className="text-sm" style={{ color: "var(--text-secondary)" }}>{detailsCoupon.name}</p></div><button onClick={() => setDetailsCoupon(null)}><X size={18} /></button></div><dl className="mt-4 grid grid-cols-2 gap-3 text-sm">{[["Discount", displayType(detailsCoupon)], ["Status", getCouponStatus(detailsCoupon)], ["Visibility", detailsCoupon.visibility], ["Applies to", detailsCoupon.applyTo], ["Minimum order", `Rs. ${Number(detailsCoupon.minOrderAmount || 0).toLocaleString()}`], ["Maximum discount", detailsCoupon.maxDiscountAmount == null ? "No cap" : `Rs. ${Number(detailsCoupon.maxDiscountAmount).toLocaleString()}`], ["Usage", `${detailsCoupon.usageCount || 0}${detailsCoupon.usageLimit ? ` / ${detailsCoupon.usageLimit}` : " / unlimited"}`], ["Per customer", detailsCoupon.perCustomerLimit || 1], ["Starts", new Date(detailsCoupon.startDate).toLocaleString()], ["Expires", new Date(detailsCoupon.endDate).toLocaleString()]].map(([label, value]) => <div key={label} className="rounded-lg p-2.5" style={{ backgroundColor: "var(--bg-tertiary)" }}><dt className="text-[10px] uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>{label}</dt><dd className="mt-1 font-semibold">{value}</dd></div>)}</dl><div className="mt-4 flex justify-end"><button onClick={() => { const item = detailsCoupon; setDetailsCoupon(null); openEdit(item); }} className="h-9 rounded-lg px-4 text-sm font-semibold" style={{ backgroundColor: "var(--accent)", color: "var(--accent-text)" }}>Edit coupon</button></div></div></div>}
    </div>
  );
}

function SectionHeading({ icon: Icon, title, subtitle }) { return <div className="mb-3 flex items-center gap-2.5"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg" style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}><Icon size={16} /></span><div className="min-w-0"><h3 className="text-[11px] font-bold uppercase tracking-wide">{title}</h3><p className="mt-0.5 text-[10px]" style={{ color: "var(--text-muted)" }}>{subtitle}</p></div></div>; }
function Field({ label, children, className = "" }) { return <label className={`block text-[11px] font-semibold ${className}`} style={{ color: "var(--text-secondary)" }}>{label}{children}</label>; }
