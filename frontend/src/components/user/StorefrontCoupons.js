"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Circle, Clock3, Copy, Gift, Search, ShoppingBag, Sparkles, Tag, TicketPercent } from "lucide-react";
import { toast } from "sonner";
import { couponApi } from "@/apis/user/couponApi";
import { useCart } from "@/components/user/CartContext";
import { productApi } from "@/apis/user/productApi";
import ProductCard from "@/components/user/ProductCard";

const StorefrontCouponsContext = createContext({ coupons: [], isLoading: false, isError: false });

const couponValue = (coupon) => coupon.type === "percentage" ? `${coupon.value}% off` : coupon.type === "fixed" ? `Rs. ${Number(coupon.value).toLocaleString()} off` : coupon.type === "free_shipping" ? "Free shipping" : `Buy ${coupon.buyQuantity}, get ${coupon.getQuantity}`;

function idOf(value) { return String(value?._id || value?.id || value || ""); }

function displayValue(value, depth = 0) {
  if (value == null || depth > 3) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map((entry) => displayValue(entry, depth + 1)).filter(Boolean).join(", ");
  if (typeof value === "object") {
    for (const key of ["name", "title", "label", "text", "value", "id"]) {
      if (value[key] != null) {
        const result = displayValue(value[key], depth + 1);
        if (result) return result;
      }
    }
  }
  return "";
}

const couponName = (coupon) => displayValue(coupon?.name) || displayValue(coupon?.code);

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
    return true;
  } catch {
    toast.error("Could not copy the coupon code. Please copy it manually.");
    return false;
  }
}

function explainCoupon(coupon) {
  const lines = [];
  const minimum = Number(coupon.minOrderAmount) || 0;
  if (minimum > 0) lines.push(`Spend Rs. ${minimum.toLocaleString()} or more to unlock this voucher.`);
  if (coupon.type === "buy_x_get_y") {
    const required = (Number(coupon.buyQuantity) || 1) + (Number(coupon.getQuantity) || 1);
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
  return (
    <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[0.625rem] leading-4 text-user-fg-muted" title={`${couponValue(coupon)} · Code ${coupon.code}`}>
      <Tag size={10} className="shrink-0 text-user-accent" />
      <span className="shrink-0 font-semibold text-user-accent">{couponValue(coupon)}</span>
      <span className="truncate">Code {coupon.code}</span>
      <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); copyCouponCode(coupon.code); }} aria-label={`Copy coupon code ${coupon.code}`} className="ml-auto inline-flex shrink-0 items-center gap-1 rounded px-1 py-0.5 font-semibold text-user-accent hover:bg-user-accent-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-user-accent"><Copy size={10} />Copy</button>
    </div>
  );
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
        explanation = "You have reached this voucher's usage limit.";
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
        <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate text-[0.6875rem] font-bold text-user-fg">{couponName(coupon)} <span className="font-mono text-user-accent">· {displayValue(coupon.code)}</span></p><p className="mt-0.5 truncate text-[0.625rem] font-semibold text-user-fg-secondary">{couponValue(coupon)}{coupon.description ? ` · ${displayValue(coupon.description)}` : ""}</p><p className="mt-0.5 text-[0.6875rem] leading-4 text-user-fg-muted">{explanation}</p></div><span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.5625rem] font-semibold ${available ? "bg-user-success/10 text-user-success" : "bg-user-hover text-user-fg-muted"}`}>{applied ? "Applied" : state}</span></div>
        {available && !applied && <button type="button" onClick={() => onApply(coupon.code)} className="mt-2 h-7 rounded-md bg-user-accent px-2.5 text-[0.625rem] font-bold text-user-accent-fg">Apply voucher</button>}
      </div>;
    })}</div>
  </div>;
}

/* ==========================================
   EXPORTS FOR EXISTING IMPORTS
   ========================================== */

export { StorefrontCouponsContext };

export function StorefrontCouponsProvider({ children }) {
  const query = useQuery({
    queryKey: ["storefrontCoupons"],
    queryFn: couponApi.available,
    staleTime: 2 * 60 * 1000,
    retry: 1,
  });
  return <StorefrontCouponsContext.Provider value={{ coupons: query.data || [], isLoading: query.isLoading, isError: query.isError }}>{children}</StorefrontCouponsContext.Provider>;
}

const VOUCHER_TYPES = [
  { key: "all", label: "All" },
  { key: "percentage", label: "Percentage Off" },
  { key: "fixed", label: "Fixed Amount" },
  { key: "free_shipping", label: "Free Shipping" },
  { key: "buy_x_get_y", label: "Buy X Get Y" },
  { key: "ending_soon", label: "Ending Soon" },
];
const ENDING_SOON_MS = 3 * 24 * 60 * 60 * 1000;
const typeLabel = (type) => ({ percentage: "Percentage off", fixed: "Fixed amount off", free_shipping: "Free shipping", buy_x_get_y: "Buy X get Y" }[type] || "Store offer");
const endTime = (coupon) => coupon.endDate ? new Date(coupon.endDate).getTime() : Infinity;
const isEndingSoon = (coupon) => endTime(coupon) - Date.now() <= ENDING_SOON_MS;

function offerAmount(coupon) {
  if (coupon.type === "percentage") return `${Number(coupon.value) || 0}% OFF`;
  if (coupon.type === "fixed") return `Rs. ${Number(coupon.value).toLocaleString()} OFF`;
  if (coupon.type === "free_shipping") return "FREE SHIPPING";
  return `BUY ${Number(coupon.buyQuantity) || 0} GET ${Number(coupon.getQuantity) || 0}`;
}

function countdownText(endDate, now = Date.now()) {
  const remaining = new Date(endDate).getTime() - now;
  if (!Number.isFinite(remaining) || remaining <= 0) return "Ending now";
  const hours = Math.floor(remaining / 3600000);
  const days = Math.floor(hours / 24);
  return days > 0 ? `Ends in ${days}d ${hours % 24}h` : `Ends in ${Math.max(1, hours)}h`;
}

function VoucherCountdown({ endDate }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  if (!endDate) return null;
  return <span className="inline-flex items-center gap-1"><Clock3 size={13} aria-hidden="true" />{countdownText(endDate, now)}</span>;
}

function eligibleCartData(coupon, cartItems = []) {
  const targetKey = { products: "productIds", categories: "categoryIds", brands: "brandIds" }[coupon.applyTo];
  const targets = targetKey ? new Set((coupon[targetKey] || []).map(idOf)) : null;
  const eligible = cartItems.filter((item) => {
    if (!targets) return coupon.applyTo === "all" || !coupon.applyTo;
    const target = coupon.applyTo === "products" ? item.productId || item.id : coupon.applyTo === "categories" ? item.categoryId || item.category_id : item.brandId || item.brand_id;
    return targets.has(idOf(target));
  });
  const subtotal = eligible.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.qty) || 0), 0);
  const quantity = eligible.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  const minimum = Number(coupon.minOrderAmount) || 0;
  const requiredQuantity = coupon.type === "buy_x_get_y" ? (Number(coupon.buyQuantity) || 1) + (Number(coupon.getQuantity) || 1) : 0;
  const minimumMet = minimum === 0 || subtotal >= minimum;
  const quantityMet = !requiredQuantity || quantity >= requiredQuantity;
  let savings = null;
  if (eligible.length && minimumMet && quantityMet) {
    if (coupon.type === "percentage") savings = Math.min(subtotal * (Number(coupon.value) || 0) / 100, Number(coupon.maxDiscountAmount) || Infinity);
    else if (coupon.type === "fixed") savings = Math.min(subtotal, Number(coupon.value) || 0);
    else if (coupon.type === "buy_x_get_y") {
      const freeCount = Math.floor(quantity / requiredQuantity) * (Number(coupon.getQuantity) || 1);
      const units = eligible.flatMap((item) => Array.from({ length: Number(item.qty) || 0 }, () => Number(item.price) || 0)).sort((a, b) => a - b);
      savings = units.slice(0, freeCount).reduce((sum, price) => sum + price, 0);
    }
  }
  return { eligible, subtotal, quantity, minimum, requiredQuantity, minimumMet, quantityMet, savings, targetsKnown: !targetKey || Boolean(targets?.size) };
}

export function QualificationProgress({ coupon, cartItems = [] }) {
  const data = eligibleCartData(coupon, cartItems);
  const hasCart = cartItems.length > 0;
  const conditions = [];
  if (coupon.applyTo && coupon.applyTo !== "all") conditions.push({ met: data.eligible.length > 0, text: data.eligible.length ? `Eligible ${coupon.applyTo} in cart` : `Add eligible ${coupon.applyTo}` });
  if (data.minimum > 0) conditions.push({ met: data.minimumMet, text: data.minimumMet ? "Minimum spend reached" : `Spend Rs. ${data.minimum.toLocaleString()} (Rs. ${Math.max(0, data.minimum - data.subtotal).toLocaleString()} more)` });
  if (data.requiredQuantity > 0) conditions.push({ met: data.quantityMet, text: data.quantityMet ? "Eligible quantity reached" : `Add ${data.requiredQuantity - data.quantity} more eligible ${data.requiredQuantity - data.quantity === 1 ? "item" : "items"}` });
  const progress = data.minimum > 0 && data.requiredQuantity > 0 ? Math.min(data.minimum ? (data.subtotal / data.minimum) * 100 : 100, (data.quantity / data.requiredQuantity) * 100) : data.minimum > 0 ? (data.subtotal / data.minimum) * 100 : data.requiredQuantity > 0 ? (data.quantity / data.requiredQuantity) * 100 : conditions.length && data.eligible.length ? 100 : 0;
  const showProgress = hasCart && data.targetsKnown && (data.minimum > 0 || data.requiredQuantity > 0);
  const totalItems = cartItems.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  const cartSubtotal = cartItems.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.qty) || 0), 0);
  return <div className="mt-3 rounded-xl border border-user-line bg-user-page/70 p-3">
    <div className="flex items-center justify-between gap-3"><p className="text-xs font-bold text-user-fg">{hasCart ? "Your progress" : "How to qualify"}</p>{data.targetsKnown && hasCart && (data.minimum > 0 || data.requiredQuantity > 0) && <span className="text-[0.6875rem] font-semibold text-user-fg-muted">{Math.round(Math.min(progress, 100))}%</span>}</div>
    {showProgress ? <>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-user-line"><div className="h-full rounded-full bg-user-accent transition-[width] duration-300" style={{ width: `${Math.min(progress, 100)}%` }} /></div>
      <p className="mt-2 text-[0.6875rem] font-medium text-user-fg-secondary">{conditions.find((condition) => !condition.met)?.text || "Your cart meets the listed voucher requirements."}</p>
    </> : <p className="mt-2 text-[0.6875rem] text-user-fg-muted">{hasCart ? conditions.find((condition) => !condition.met)?.text || "Your cart meets the displayed item requirement. Final eligibility is confirmed at checkout." : requirementsText(coupon)}</p>}
    {conditions.length > 0 && <ul className="mt-2 space-y-1.5">{conditions.map((condition) => <li key={condition.text} className="flex items-start gap-1.5 text-[0.625rem] leading-4 text-user-fg-muted">{condition.met ? <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-user-success" /> : <Circle size={13} className="mt-0.5 shrink-0 text-user-fg-muted" />}{condition.text}</li>)}</ul>}
    <div className="mt-3 grid grid-cols-3 gap-2 border-t border-user-line pt-2.5 text-[0.625rem]">
      <div><p className="text-user-fg-muted">Cart items</p><p className="mt-0.5 font-bold text-user-fg">{totalItems}</p></div>
      <div><p className="text-user-fg-muted">Subtotal</p><p className="mt-0.5 font-bold text-user-fg">Rs. {cartSubtotal.toLocaleString()}</p></div>
      <div><p className="text-user-fg-muted">Est. savings</p><p className="mt-0.5 font-bold text-user-success">{data.savings == null ? "At checkout" : `Rs. ${Math.round(data.savings).toLocaleString()}`}</p></div>
    </div>
    {data.savings > 0 && <span className="sr-only" aria-live="polite">Voucher savings estimate updated.</span>}
  </div>;
}

function requirementsText(coupon) { return explainCoupon(coupon).join(" "); }

export function VoucherCard({ coupon, featured = false, hot = false, cartItems = [], onViewProducts }) {
  const [copied, setCopied] = useState(false);
  const names = targetNames(coupon);
  const minSpend = Number(coupon.minOrderAmount) || 0;
  const endingSoon = isEndingSoon(coupon);
  const scope = coupon.applyTo === "all" ? "All products" : names || `Selected ${coupon.applyTo}`;
  const copy = async () => {
    const ok = await copyCouponCode(coupon.code);
    setCopied(ok);
    if (ok) setTimeout(() => setCopied(false), 2200);
  };
  return <article className={`voucher-ticket group relative flex min-w-0 overflow-hidden rounded-2xl border border-user-line bg-user-card shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md sm:grid ${featured ? "sm:grid-cols-[150px_minmax(0,1fr)]" : "sm:grid-cols-[120px_minmax(0,1fr)]"}`}>
    <div className="voucher-ticket-offer relative flex min-h-[126px] flex-col items-center justify-center gap-1 bg-user-accent-soft px-3 py-4 text-center sm:min-h-0">
      {featured && <span className="absolute left-2 top-2 rounded-full bg-user-accent px-2 py-0.5 text-[0.5625rem] font-extrabold tracking-wide text-user-accent-fg">FEATURED</span>}
      {hot && !featured && <span className="absolute left-2 top-2 rounded-full bg-rose-600 px-2 py-0.5 text-[0.5625rem] font-extrabold tracking-wide text-white">HOT</span>}
      <TicketPercent size={19} className="text-user-accent" aria-hidden="true" />
      <p className="text-xl font-black leading-tight tracking-tight text-user-accent">{offerAmount(coupon)}</p>
      <span className="max-w-full truncate text-[0.625rem] font-semibold uppercase tracking-wide text-user-accent/70">{typeLabel(coupon.type)}</span>
    </div>
    <div className="voucher-ticket-details flex min-w-0 flex-col p-3.5 sm:p-4">
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h2 className="line-clamp-1 text-sm font-bold text-user-fg sm:text-base">{couponName(coupon)}</h2>{coupon.description && <p className="mt-1 line-clamp-2 text-xs leading-4 text-user-fg-muted">{displayValue(coupon.description)}</p>}</div><span className="max-w-[42%] shrink-0 truncate rounded-full bg-user-hover px-2 py-1 text-[0.5625rem] font-semibold text-user-fg-secondary">{scope}</span></div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[0.625rem] text-user-fg-muted">{minSpend > 0 && <span>Min. spend Rs. {minSpend.toLocaleString()}</span>}{coupon.endDate && <><span>Valid until {new Date(coupon.endDate).toLocaleDateString()}</span><span className={endingSoon ? "font-semibold text-user-accent" : ""}><VoucherCountdown endDate={coupon.endDate} /></span></>}</div>
      <div className="mt-2 flex flex-wrap items-center gap-2"><div className="flex items-center gap-2 rounded-lg border border-dashed border-user-accent/40 bg-user-accent-soft px-2.5 py-1.5"><span className="text-[0.625rem] text-user-fg-muted">Code</span><code className="font-mono text-xs font-bold tracking-wide text-user-accent">{coupon.code}</code></div><button type="button" onClick={copy} aria-label={`Copy voucher code ${coupon.code}`} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[0.6875rem] font-semibold text-user-accent transition hover:bg-user-accent-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-user-accent">{copied ? <><Check size={13} />Copied ✓</> : <><Copy size={13} />Copy</>}</button></div>
      <QualificationProgress coupon={coupon} cartItems={cartItems} />
      <div className="mt-3 flex flex-wrap items-center gap-3"><Link href={`/checkout?coupon=${encodeURIComponent(coupon.code)}`} className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-user-accent px-3.5 text-xs font-bold text-user-accent-fg transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-user-accent">Use at checkout <ChevronRight size={14} /></Link><button type="button" onClick={() => onViewProducts?.(coupon)} className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-user-fg-secondary underline decoration-user-line underline-offset-4 transition hover:text-user-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-user-accent">View eligible products</button></div>
    </div>
  </article>;
}

export function VoucherFilters({ filter, onFilterChange, sort, onSortChange, search, onSearchChange, sticky = true }) {
  return <div className={`voucher-filterbar ${sticky ? "sticky top-16 z-20" : ""} -mx-1 mb-4 flex-col gap-2 rounded-xl border-user-line bg-user-page/95 p-2 shadow-sm backdrop-blur sm:mx-0 sm:p-2.5`}>
    <div className="flex items-center gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter vouchers by offer type">{VOUCHER_TYPES.map((item) => <button key={item.key} type="button" aria-pressed={filter === item.key} onClick={() => onFilterChange(item.key)} className={`shrink-0 rounded-full px-3 py-1.5 text-[0.6875rem] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-user-accent ${filter === item.key ? "bg-user-accent text-user-accent-fg shadow-sm" : "bg-user-card text-user-fg-secondary hover:bg-user-hover"}`}>{item.label}</button>)}<label className="relative ml-auto hidden min-w-40 flex-1 sm:block"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-user-fg-muted" /><span className="sr-only">Search vouchers by name or code</span><input value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder="Search name or code" className="h-8 w-full rounded-full border border-user-line bg-user-card pl-8 pr-3 text-xs text-user-fg outline-none placeholder:text-user-fg-muted focus:border-user-accent" /></label><label className="sr-only" htmlFor="voucher-sort">Sort vouchers</label><select id="voucher-sort" value={sort} onChange={(event) => onSortChange(event.target.value)} className="h-8 shrink-0 rounded-full border border-user-line bg-user-card px-3 text-[0.6875rem] font-semibold text-user-fg outline-none focus:border-user-accent"><option value="best">Best value</option><option value="expiring">Expiring soon</option><option value="newest">Newest</option></select></div>
    <label className="relative block sm:hidden"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-user-fg-muted" /><span className="sr-only">Search vouchers by name or code</span><input value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder="Search name or code" className="h-9 w-full rounded-full border border-user-line bg-user-card pl-8 pr-3 text-xs text-user-fg outline-none placeholder:text-user-fg-muted focus:border-user-accent" /></label>
  </div>;
}

export function EligibleProducts({ coupon, onClose }) {
  const ids = (coupon?.productIds || []).map(idOf).filter(Boolean);
  const targetIds = (coupon?.applyTo === "categories" ? coupon.categoryIds : coupon?.applyTo === "brands" ? coupon.brandIds : []).map(idOf).filter(Boolean);
  const query = useQuery({
    queryKey: ["voucherEligibleProducts", coupon?._id || coupon?.code, coupon?.applyTo, ids, targetIds],
    enabled: Boolean(coupon),
    staleTime: 2 * 60 * 1000,
    queryFn: async () => {
      const params = { page: 1, limit: 8, sort: "featured" };
      if (coupon.applyTo === "products") {
        if (!ids.length) return [];
        params.ids = ids;
      } else if (coupon.applyTo === "categories") {
        if (!targetIds.length) return [];
        params.category_id = targetIds.join(",");
      } else if (coupon.applyTo === "brands") {
        if (!targetIds.length) return [];
        params.brand_id = targetIds.join(",");
      }
      return (await productApi.getTiles(params)).products || [];
    },
  });
  if (!coupon) return null;
  return <section id="eligible-products" aria-labelledby="eligible-products-title" className="mt-8 scroll-mt-28 rounded-2xl border border-user-line bg-user-card p-4 sm:p-5">
    <div className="mb-4 flex items-start justify-between gap-4"><div><p className="text-[0.625rem] font-bold uppercase tracking-[0.14em] text-user-accent">Eligible products</p><h2 id="eligible-products-title" className="mt-1 text-lg font-bold text-user-fg">Products eligible for {couponName(coupon)}</h2></div><button type="button" onClick={onClose} aria-label="Close eligible products" className="rounded-lg p-2 text-user-fg-muted transition hover:bg-user-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-user-accent"><ChevronDown size={18} /></button></div>
    {query.isLoading ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[0, 1, 2, 3].map((item) => <div key={item} className="h-52 animate-pulse rounded-xl bg-user-hover" />)}</div> : query.isError ? <p role="alert" className="text-sm text-user-fg-muted">Eligible products could not be loaded right now.</p> : !query.data?.length ? <p className="text-sm text-user-fg-muted">No eligible products are currently available.</p> : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{query.data.map((product) => <ProductCard key={product._id || product.id} product={product} />)}</div>}
  </section>;
}

function bestOfferLabel(coupons) {
  const percentages = coupons.filter((coupon) => coupon.type === "percentage").sort((a, b) => Number(b.value) - Number(a.value));
  if (percentages.length) return `${Number(percentages[0].value)}% off`;
  const fixed = coupons.filter((coupon) => coupon.type === "fixed").sort((a, b) => Number(b.value) - Number(a.value));
  if (fixed.length) return `Rs. ${Number(fixed[0].value).toLocaleString()} off`;
  const buyGet = coupons.find((coupon) => coupon.type === "buy_x_get_y");
  return buyGet ? `Buy ${buyGet.buyQuantity}, get ${buyGet.getQuantity}` : coupons.length ? "Free shipping" : "—";
}

function VoucherHowItWorks() {
  const steps = [{ icon: Copy, title: "Copy code", text: "Choose an offer and copy its code." }, { icon: ShoppingBag, title: "Add items", text: "Add eligible products to your cart." }, { icon: CheckCircle2, title: "Apply at checkout", text: "Enter the code and review your savings." }];
  return <section className="mt-8 rounded-2xl border border-user-line bg-user-card p-4 sm:p-5"><h2 className="text-base font-bold text-user-fg">How vouchers work</h2><div className="mt-4 grid gap-3 sm:grid-cols-3">{steps.map(({ icon: Icon, title, text }, index) => <div key={title} className="flex items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-user-accent-soft text-user-accent"><Icon size={17} /></span><div><p className="text-xs font-bold text-user-fg"><span className="me-1 text-user-accent">0{index + 1}</span>{title}</p><p className="mt-1 text-[0.6875rem] leading-4 text-user-fg-muted">{text}</p></div></div>)}</div></section>;
}

export function VouchersPage() {
  const { coupons, isLoading, isError } = useContext(StorefrontCouponsContext);
  const { selectedItems = [] } = useCart() || {};
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("best");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [eligibleCoupon, setEligibleCoupon] = useState(null);
  const pageSize = 12;
  const endingSoon = coupons.filter(isEndingSoon);
  const filtered = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    const result = coupons.filter((coupon) => {
      const matchesSearch = !normalizedSearch || [coupon.name, coupon.code].some((value) => String(value || "").toLowerCase().includes(normalizedSearch));
      const matchesFilter = filter === "all" || (filter === "ending_soon" ? isEndingSoon(coupon) : coupon.type === filter);
      return matchesSearch && matchesFilter;
    });
    if (sort === "expiring" || filter === "ending_soon") result.sort((a, b) => endTime(a) - endTime(b));
    else if (sort === "best") result.sort((a, b) => {
      const cartA = eligibleCartData(a, selectedItems).savings || 0;
      const cartB = eligibleCartData(b, selectedItems).savings || 0;
      return cartA === cartB ? Number(b.value) - Number(a.value) : cartB - cartA;
    });
    return result;
  }, [coupons, filter, search, sort, selectedItems]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const spotlight = filtered.length > 6 && currentPage === 1 ? pageRows[0] : null;
  const rows = spotlight ? pageRows.slice(1) : pageRows;
  const resetToFirstPage = (setter, value) => { setter(value); setPage(1); };
  const endingLabel = endingSoon.length ? countdownText(endingSoon.sort((a, b) => endTime(a) - endTime(b))[0].endDate) : "No urgent expiry";
  return <div className="mx-auto min-h-[60vh] w-full max-w-screen-xl px-3 pb-12 pt-5 text-user-fg sm:px-5 sm:pb-14 sm:pt-7">
    <header className="voucher-hero relative mb-5 overflow-hidden rounded-2xl border border-user-line px-5 py-5 sm:px-7 sm:py-6"><div className="relative z-10 max-w-2xl"><p className="text-[0.625rem] font-extrabold uppercase tracking-[0.16em] text-user-accent">Store offers</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-user-fg sm:text-3xl">Vouchers &amp; Offers</h1><p className="mt-1.5 max-w-xl text-xs leading-5 text-user-fg-secondary sm:text-sm">Discover active offers, unlock savings, and find the right voucher for your next order.</p><div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-user-line pt-3 text-[0.625rem] text-user-fg-secondary sm:text-[0.6875rem]"><span><strong className="text-user-fg">{coupons.length}</strong> active vouchers</span><span>Best offer: <strong className="text-user-fg">{bestOfferLabel(coupons)}</strong></span><span>Ending soon: <strong className="text-user-fg">{endingLabel}</strong></span></div></div><div aria-hidden="true" className="pointer-events-none absolute -right-2 top-1/2 hidden -translate-y-1/2 items-center justify-center text-user-accent/40 sm:flex"><span className="absolute h-28 w-28 rounded-full bg-user-accent-soft" /><Gift className="voucher-float relative h-24 w-24 text-user-accent" strokeWidth={1.2} /><TicketPercent className="absolute -right-5 top-1 h-9 w-9 rotate-12 rounded-lg bg-user-card p-2 text-user-accent shadow-sm" /></div></header>
    {!isLoading && !isError && coupons.length > 0 && <VoucherFilters filter={filter} onFilterChange={(value) => resetToFirstPage(setFilter, value)} sort={sort} onSortChange={(value) => resetToFirstPage(setSort, value)} search={search} onSearchChange={(value) => resetToFirstPage(setSearch, value)} />}
    {isLoading ? <div className="grid gap-4 md:grid-cols-2">{[0, 1, 2, 3].map((item) => <div key={item} className="h-48 animate-pulse rounded-2xl border-user-line bg-user-hover" />)}</div> : isError ? <div role="alert" className="rounded-2xl border border-user-line bg-user-card p-6 text-sm text-user-fg-muted">We couldn’t load vouchers right now. Please refresh the page and try again.</div> : !coupons.length ? <div className="rounded-2xl border border-user-line bg-user-card px-6 py-10 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-user-accent-soft text-user-accent"><Gift size={23} /></span><h2 className="mt-3 text-base font-bold text-user-fg">Good things are on the way</h2><p className="mt-1 text-sm text-user-fg-muted">There are no active public vouchers right now. Check back soon for new offers.</p></div> : <>
      <div className="mb-3 flex items-center justify-between gap-3"><div><h2 className="text-base font-bold text-user-fg">Available offers</h2><p className="mt-0.5 text-[0.6875rem] text-user-fg-muted">{filtered.length} {filtered.length === 1 ? "voucher" : "vouchers"}{filtered.length > pageSize ? ` · Page ${currentPage} of ${pageCount}` : ""}</p></div>{sort === "best" && <span className="hidden items-center gap-1 text-[0.625rem] text-user-fg-muted sm:inline-flex"><Sparkles size={12} className="text-user-accent" />Best match for your cart</span>}</div>
      {!filtered.length ? <div className="rounded-2xl border border-user-line bg-user-card p-8 text-center text-sm text-user-fg-muted">No offers match those filters. Try another voucher type or search.</div> : <div className="grid items-stretch gap-3 md:grid-cols-2">{[...(spotlight ? [spotlight] : []), ...rows].map((coupon, index) => <div key={coupon._id || coupon.code} className={`fade-in-up ${filtered.length === 1 ? "md:col-span-2 md:mx-auto md:w-full md:max-w-3xl" : ""}`} style={{ animationDelay: `${Math.min(index, 3) * 45}ms` }}><VoucherCard coupon={coupon} featured={coupon === spotlight || (filtered.length === 1 && index === 0)} hot={isEndingSoon(coupon)} cartItems={selectedItems} onViewProducts={setEligibleCoupon} /></div>)}</div>}
      {filtered.length > pageSize && <nav aria-label="Voucher pages" className="mt-5 flex items-center justify-center gap-3"><button type="button" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))} className="inline-flex h-9 items-center gap-1 rounded-lg border border-user-line px-3 text-xs font-semibold text-user-fg transition hover:bg-user-hover disabled:opacity-40"><ChevronLeft size={15} />Previous</button><span aria-live="polite" className="text-xs text-user-fg-muted">Page {currentPage} of {pageCount}</span><button type="button" disabled={currentPage >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))} className="inline-flex h-9 items-center gap-1 rounded-lg border border-user-line px-3 text-xs font-semibold text-user-fg transition hover:bg-user-hover disabled:opacity-40">Next<ChevronRight size={15} /></button></nav>}
      {eligibleCoupon && <EligibleProducts coupon={eligibleCoupon} onClose={() => setEligibleCoupon(null)} />}
      <VoucherHowItWorks />
      <details className="group mt-4 rounded-2xl border border-user-line bg-user-card p-4"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-user-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-user-accent"><span>Voucher terms &amp; conditions</span><ChevronDown size={16} className="transition group-open:rotate-180" /></summary><ul className="mt-3 space-y-2 border-t border-user-line pt-3">{coupons.map((coupon) => <li key={coupon._id || coupon.code} className="text-xs leading-5 text-user-fg-muted"><span className="font-semibold text-user-fg">{coupon.code}:</span> {explainCoupon(coupon).join(" ")} {coupon.startDate ? `Valid from ${new Date(coupon.startDate).toLocaleDateString()}. ` : ""}{coupon.endDate ? `Expires ${new Date(coupon.endDate).toLocaleDateString()}.` : ""}</li>)}</ul></details>
    </>}
  </div>;
}

export { VouchersPage as StorefrontVoucherCenter };
export default VouchersPage;

/* ==========================================
   ENTRANCE ANIMATIONS
   ========================================== */
