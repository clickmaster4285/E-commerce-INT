"use client";

import { createContext, useContext, useMemo } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Copy, Tag, TicketPercent } from "lucide-react";
import { toast } from "sonner";
import { couponApi } from "@/apis/user/couponApi";

const StorefrontCouponsContext = createContext({ coupons: [], isLoading: false, isError: false });
const idOf = (value) => String(value?._id || value?.id || value || "");
const couponValue = (coupon) => coupon.type === "percentage" ? `${coupon.value}% off` : coupon.type === "fixed" ? `Rs. ${Number(coupon.value).toLocaleString()} off` : coupon.type === "free_shipping" ? "Free shipping" : `Buy ${coupon.buyQuantity}, get ${coupon.getQuantity}`;

export function StorefrontCouponsProvider({ children }) {
  const query = useQuery({ queryKey: ["storefrontCoupons"], queryFn: couponApi.available, staleTime: 2 * 60 * 1000, retry: 1 });
  return <StorefrontCouponsContext.Provider value={{ coupons: query.data || [], isLoading: query.isLoading, isError: query.isError }}>{children}</StorefrontCouponsContext.Provider>;
}

export function useCouponForProduct(product) {
  const { coupons } = useContext(StorefrontCouponsContext);
  return useMemo(() => {
    if (!product) return null;
    const productIds = new Set([idOf(product._id || product.id)]);
    const categoryIds = new Set([product.category_id, product.categoryId, product.category, product.category_id?._id, product.category?._id].map(idOf).filter(Boolean));
    const brandIds = new Set([product.brand_id, product.brandId, product.brand, product.brand_id?._id, product.brand?._id].map(idOf).filter(Boolean));
    return coupons.find((coupon) => {
      if (coupon.visibility !== "public" || coupon.isActive === false) return false;
      if (coupon.applyTo === "all") return true;
      const targets = coupon.applyTo === "products" ? productIds : coupon.applyTo === "categories" ? categoryIds : coupon.applyTo === "brands" ? brandIds : null;
      const ids = coupon.applyTo === "products" ? coupon.productIds : coupon.applyTo === "categories" ? coupon.categoryIds : coupon.brandIds;
      return Boolean(targets && Array.isArray(ids) && ids.some((item) => targets.has(idOf(item))));
    }) || null;
  }, [coupons, product]);
}

async function copyCouponCode(code) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(code);
    } else {
      const field = document.createElement("textarea");
      field.value = code;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.left = "-9999px";
      document.body.appendChild(field);
      field.select();
      const copied = document.execCommand("copy");
      field.remove();
      if (!copied) throw new Error("Clipboard copy failed");
    }
    toast.success(`${code} copied. Enter it at checkout to validate the offer.`);
  } catch {
    toast.error("Could not copy the coupon code. Please copy it manually.");
  }
}

function explainCoupon(coupon) {
  const lines = [];
  const minimum = Number(coupon.minOrderAmount) || 0;
  if (minimum > 0) lines.push(`Spend Rs. ${minimum.toLocaleString()} or more to unlock this voucher.`);
  if (coupon.type === "buy_x_get_y") {
    const required = (Number(coupon.buyQuantity) || 0) + (Number(coupon.getQuantity) || 0);
    if (required > 0) lines.push(`Add at least ${required} eligible ${required === 1 ? "item" : "items"} to your cart to qualify.`);
  }
  if (coupon.type === "free_shipping") lines.push("This voucher provides free shipping on eligible orders.");
  if (coupon.applyTo !== "all") lines.push(`This voucher applies only to selected ${coupon.applyTo}. Add eligible items to your cart to use it.`);
  if (!lines.length) lines.push("Add products to your cart and enter this code at checkout to use the voucher.");
  return lines;
}

function targetNames(coupon) {
  const targetKey = { products: "productIds", categories: "categoryIds", brands: "brandIds" }[coupon.applyTo];
  if (!targetKey) return null;
  const names = (coupon[targetKey] || []).map((item) => item?.name).filter(Boolean);
  if (!names.length) return null;
  const shown = names.slice(0, 3).join(", ");
  return names.length > 3 ? `${shown} +${names.length - 3} more` : shown;
}

export function ProductCouponOffer({ coupon }) {
  if (!coupon) return null;
  return <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[0.625rem] leading-4 text-user-fg-muted" title={`${couponValue(coupon)} · Code ${coupon.code}`}>
    <Tag size={10} className="shrink-0 text-user-accent" />
    <span className="shrink-0 font-semibold text-user-accent">{couponValue(coupon)}</span>
    <span className="truncate">Code {coupon.code}</span>
    <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); copyCouponCode(coupon.code); }} aria-label={`Copy coupon code ${coupon.code}`} className="ml-auto inline-flex shrink-0 items-center gap-1 rounded px-1 py-0.5 font-semibold text-user-accent hover:bg-user-accent-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-user-accent"><Copy size={10} />Copy</button>
  </div>;
}

export function CheckoutVoucherList({ vouchers, checks, hasCart, appliedCode, onApply, loading, error, signedIn = true, accountLoading = false }) {
  if (loading) return <p className="mt-2 text-[0.6875rem] text-user-fg-muted">Loading available vouchers…</p>;
  if (error) return <p className="mt-2 text-[0.6875rem] text-user-fg-muted">Available vouchers could not be loaded right now.</p>;
  if (!vouchers?.length) return <p className="mt-2 text-[0.6875rem] text-user-fg-muted">No public vouchers are available right now.</p>;
  return <div className="mt-2 space-y-2 border-t border-user-line pt-2">
    <p className="text-[0.6875rem] font-semibold text-user-fg">Vouchers for your cart</p>
    {!hasCart && <p className="text-[0.625rem] text-user-fg-muted">Add products to your cart to check voucher eligibility.</p>}
    <div className="max-h-56 space-y-2 overflow-y-auto pe-1">{vouchers.map((coupon, index) => {
      const check = checks?.[index];
      const result = check?.data;
      const failure = check?.error?.response?.data;
      const errorCode = failure?.code;
      const applied = String(appliedCode || "").toUpperCase() === String(coupon.code).toUpperCase();
      let state = result ? "Available" : !signedIn ? accountLoading ? "Checking" : "Sign in" : hasCart ? "Checking" : "Add items";
      let explanation = !signedIn ? accountLoading ? "Checking your account…" : "Sign in to check this voucher against your cart." : !hasCart ? "Add eligible items to your cart to check this voucher." : "Checking your cart against this voucher…";
      if (result) explanation = `You qualify · ${coupon.type === "free_shipping" ? "Free shipping" : `save Rs. ${Number(result.discount || 0).toLocaleString()}`} on this order.`;
      else if (errorCode === "COUPON_MIN_ORDER") {
        state = "Locked · minimum spend";
        const remaining = Number(failure?.details?.remainingAmount);
        explanation = Number.isFinite(remaining) ? `Add Rs. ${remaining.toLocaleString()} more to unlock this voucher.` : failure?.message || "Minimum order amount not reached.";
      } else if (errorCode === "COUPON_NO_DISCOUNT" && Number(failure?.details?.remainingQuantity) > 0) {
        state = "Locked · quantity";
        const remaining = Number(failure.details.remainingQuantity);
        explanation = `Add ${remaining} more eligible ${remaining === 1 ? "item" : "items"} to qualify.`;
      } else if (errorCode === "COUPON_NOT_APPLICABLE") {
        state = "Not applicable";
        explanation = "This voucher applies to different products, categories, or brands.";
      } else if (errorCode === "COUPON_CUSTOMER_LIMIT") {
        state = "Already used";
        explanation = "You have reached this voucher’s usage limit.";
      } else if (errorCode === "COUPON_USAGE_LIMIT") {
        state = "Unavailable";
        explanation = "This voucher has reached its total usage limit.";
      } else if (errorCode === "COUPON_INACTIVE") {
        const expired = coupon.endDate && new Date(coupon.endDate) < new Date();
        state = expired ? "Expired" : "Not active yet";
        explanation = expired ? "This voucher has expired." : "This voucher is not active yet.";
      } else if (failure?.code === "COUPON_ERROR" && check?.error?.response?.status === 401) {
        state = "Sign in required";
        explanation = "Sign in to check whether you can use this voucher.";
      } else if (errorCode === "COUPON_NO_DISCOUNT") {
        state = "Not applicable";
        explanation = coupon.type === "free_shipping" ? "Free shipping is not available for this order." : "This voucher does not discount the current cart.";
      } else if (check?.isError && check.error?.response?.status === 401) {
        state = "Sign in required";
        explanation = "Sign in to check whether you can use this voucher.";
      } else if (check?.isError) {
        state = "Unable to check";
        explanation = "We could not verify this voucher right now. Try again shortly.";
      }
      const available = Boolean(result);
      return <div key={coupon._id || coupon.code} className="rounded-lg border border-user-line bg-user-card p-2.5">
        <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate text-[0.6875rem] font-bold text-user-fg">{coupon.name || coupon.code} <span className="font-mono text-user-accent">· {coupon.code}</span></p><p className="mt-0.5 truncate text-[0.625rem] font-semibold text-user-fg-secondary">{couponValue(coupon)}{coupon.description ? ` · ${coupon.description}` : ""}</p><p className="mt-0.5 text-[0.625rem] leading-4 text-user-fg-muted">{explanation}</p></div><span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.5625rem] font-semibold ${available ? "bg-user-success/10 text-user-success" : "bg-user-hover text-user-fg-muted"}`}>{applied ? "Applied" : state}</span></div>
        {available && !applied && <button type="button" onClick={() => onApply(coupon.code)} className="mt-2 h-7 rounded-md bg-user-accent px-2.5 text-[0.625rem] font-bold text-user-accent-fg">Apply voucher</button>}
      </div>;
    })}</div>
  </div>;
}

function CouponCard({ coupon }) {
  const requirements = explainCoupon(coupon);
  const names = targetNames(coupon);
  return <article className="flex min-w-0 flex-col rounded-xl border border-user-line bg-user-card p-4 sm:p-5">
    <div className="flex items-start justify-between gap-3"><div className="min-w-0"><span className="inline-flex items-center gap-1.5 rounded-full bg-user-accent-soft px-2 py-1 text-[0.625rem] font-bold uppercase tracking-wide text-user-accent"><TicketPercent size={11} />Voucher</span><h3 className="mt-2 truncate text-[0.9375rem] font-bold text-user-fg">{coupon.name || coupon.code}</h3></div><span className="shrink-0 rounded-md border border-dashed border-user-accent/40 bg-user-accent-soft px-2 py-1 font-mono text-[0.75rem] font-bold text-user-accent">{coupon.code}</span></div>
    <p className="mt-3 text-lg font-bold text-user-accent">{couponValue(coupon)}</p>
    {coupon.description && <p className="mt-1 line-clamp-2 text-[0.75rem] leading-5 text-user-fg-muted">{coupon.description}</p>}
    <div className="mt-3 rounded-lg bg-user-hover/60 p-3"><p className="text-[0.6875rem] font-bold text-user-fg">How to qualify</p><ul className="mt-1 space-y-1">{requirements.map((line) => <li key={line} className="text-[0.6875rem] leading-4 text-user-fg-muted">{line}</li>)}</ul></div>
    {names && <p className="mt-3 text-[0.6875rem] text-user-fg-muted"><span className="font-semibold text-user-fg-secondary">Eligible {coupon.applyTo}:</span> {names}</p>}
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.6875rem] text-user-fg-muted"><span>Valid until {coupon.endDate ? new Date(coupon.endDate).toLocaleDateString() : "—"}</span></div>
    <div className="mt-4 flex items-center justify-between gap-2 border-t border-user-line pt-3"><button type="button" onClick={() => copyCouponCode(coupon.code)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-user-line px-3 text-[0.75rem] font-semibold text-user-fg transition hover:bg-user-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-user-accent"><Copy size={13} />Copy code</button><Link href={`/checkout?coupon=${encodeURIComponent(coupon.code)}`} className="inline-flex h-9 items-center gap-1 rounded-lg bg-user-accent px-3 text-[0.75rem] font-bold text-user-accent-fg transition hover:brightness-95">Use at checkout</Link></div>
  </article>;
}

export default function StorefrontVoucherCenter() {
  const { coupons, isLoading, isError } = useContext(StorefrontCouponsContext);
  return <div className="mx-auto min-h-[60vh] w-full max-w-screen-2xl px-3 py-6 text-user-fg sm:px-5 sm:py-9">
    <header className="mb-6 border-b border-user-line pb-5"><p className="text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-user-accent">Store offers</p><h1 className="mt-1 text-2xl font-bold sm:text-3xl">Vouchers</h1><p className="mt-2 max-w-2xl text-sm text-user-fg-muted">Browse current public offers, check what you need to qualify, and use a code at checkout.</p></header>
    {isLoading ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((item) => <div key={item} className="h-64 animate-pulse rounded-xl bg-user-hover" />)}</div> : isError ? <div role="alert" className="rounded-xl border border-user-line bg-user-card p-6 text-sm text-user-fg-muted">We couldn’t load vouchers right now. Please refresh the page and try again.</div> : !coupons.length ? <div className="rounded-xl border border-user-line bg-user-card p-8 text-center"><span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-user-hover text-user-fg-muted"><TicketPercent size={20} /></span><h2 className="mt-3 font-semibold">No public vouchers available</h2><p className="mt-1 text-sm text-user-fg-muted">Check back soon for new offers.</p></div> : <><div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-sm font-semibold">Available vouchers</h2><span className="text-xs text-user-fg-muted">{coupons.length} {coupons.length === 1 ? "offer" : "offers"}</span></div><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{coupons.map((coupon) => <CouponCard key={coupon._id || coupon.code} coupon={coupon} />)}</div></>}
  </div>;
}
