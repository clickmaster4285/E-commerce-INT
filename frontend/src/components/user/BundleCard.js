"use client";

import FallbackImage from "@/components/common/FallbackImage";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Plus,
  Check,
  Layers,
  ChevronDown,
  Loader2,
  Sparkles,
} from "lucide-react";
import { useCart } from "./CartContext";
import { productApi } from "@/apis/user/productApi";
import { useLocalized } from "@/i18n/localize";

const API_ORIGIN = process.env.NEXT_PUBLIC_SERVERURL?.replace(/\/api\/?$/, "");

export const getBundleImageUrl = (img) => {
  const raw = typeof img === "string" ? img : img?.img_url;
  if (!raw) return "";
  if (raw.startsWith("http") || raw.startsWith("blob:") || raw.startsWith("data:")) {
    return raw;
  }
  return `${API_ORIGIN}${raw.startsWith("/") ? "" : "/"}${raw}`;
};

const getProductPrice = (product) => {
  if (!product) return 0;
  const direct = Number(product.price || product.selling_price || 0);
  if (direct > 0) return direct;
  const tile = Number(product.singleVariant?.price || 0);
  if (tile > 0) return tile;
  const variant = product.variants?.[0]?.selling_price
    ? Number(product.variants[0].selling_price)
    : 0;
  return variant;
};

/**
 * ✅ Bundle ke andar wale products resolve karo (cart lines ke liye).
 * Har entry: { product, variant, quantity }
 */
export function resolveBundleItems(bundle, products = []) {
  const list = Array.isArray(products) ? products : [];
  return (bundle?.products || [])
    .map((entry) => {
      const rawId = entry?.product?._id || entry?.product || entry?.productId;
      const pid = rawId ? String(rawId) : "";
      if (!pid) return null;
      const product = list.find((p) => String(p._id || p.id) === pid);
      if (!product) return null;
      const tile = product.singleVariant;
      const variant = product.variants?.[0] || (tile
        ? {
            _id: tile._id,
            sku: tile.sku,
            selling_price: tile.price,
            quantity: tile.qty,
            images: tile.image ? [{ img_url: tile.image }] : [],
          }
        : null);
      return {
        product,
        variant,
        quantity: Math.max(1, Number(entry?.quantity) || 1),
      };
    })
    .filter(Boolean);
}

export default function BundleCard({ bundle, className = "" }) {
  const { fieldOf, productNameOf } = useLocalized();
  const [added, setAdded] = useState(false);
  const [showItems, setShowItems] = useState(false);
  const { addBundleToCart } = useCart();

  // ✅ Sirf is bundle ke products (ids se, variants/prices/images ke saath).
  // Full catalog fetch nahi — bundle me 2-6 items hote hain (cap 50).
  const bundleProductIds = useMemo(() => {
    const ids = [];
    (bundle?.products || []).forEach((entry) => {
      const rawId = entry?.product?._id || entry?.product || entry?.productId;
      const pid = rawId ? String(rawId) : "";
      if (pid && !ids.includes(pid)) ids.push(pid);
    });
    return ids.slice(0, 50);
  }, [bundle]);

  // ✅ Cart lines — ProductTile DTO (ids + prices/stock/image)
  const { data: bundleProductsData, isLoading } = useQuery({
    queryKey: ["bundle-products", "tiles", bundle?._id || bundle?.id, bundleProductIds.join(",")],
    queryFn: () =>
      productApi.getTiles({ page: 1, limit: 50, ids: bundleProductIds }),
    enabled: bundleProductIds.length > 0,
    staleTime: 60 * 1000,
  });
  const products = useMemo(() => bundleProductsData?.products || [], [bundleProductsData]);

  const items = useMemo(
    () => resolveBundleItems(bundle, products),
    [bundle, products]
  );

  const name = fieldOf(bundle, "name") || bundle?.name || "Bundle Deal";
  const description = fieldOf(bundle, "description");
  const bundlePrice = Number(bundle?.bundlePrice) || 0;

  const originalPrice =
    Number(bundle?.originalPrice) ||
    items.reduce((sum, i) => sum + getProductPrice(i.product) * i.quantity, 0);

  const savings = Math.max(0, originalPrice - bundlePrice);
  const percent =
    Number(bundle?.discountPercent) ||
    (originalPrice > 0 ? Math.round((savings / originalPrice) * 100) : 0);

  const image = getBundleImageUrl(bundle?.imageUrl || bundle?.image);
  const canAdd = items.length >= 2;
  const itemCount =
    Number(bundle?.itemCount) ||
    items.reduce((sum, i) => sum + i.quantity, 0);

  const handleAdd = () => {
    if (isLoading) return;
    if (!canAdd) {
      toast.error("This bundle is not available right now");
      return;
    }
    addBundleToCart(bundle, items);
    setAdded(true);
    setTimeout(() => setAdded(false), 1200);
  };

  return (
    <div
      data-sf-part="panel"
      className={`group relative flex flex-col h-full bg-user-card border border-user-line rounded-2xl overflow-hidden hover:border-user-accent/50 hover:-translate-y-0.5 hover:shadow-[var(--user-shadow-md)] transition-all duration-300 ${className}`}
    >
      {/* ✅ SIRF bundle ki manual cover image — individual product images nahi */}
      <div data-sf-part="image" className="relative aspect-square bg-user-hover overflow-hidden shrink-0">
        <FallbackImage
          nextImage
          src={image}
          alt={name}
          fill
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
          className="object-cover group-hover:scale-105 transition duration-500"
        />

        <div className="absolute top-2.5 left-2.5 z-10 flex flex-col gap-1.5 items-start">
          <span className="bg-gradient-to-r from-indigo-500 to-purple-600 text-white text-[0.625rem] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shadow-lg">
            <Layers size={9} /> BUNDLE
          </span>
          {percent > 0 && (
            <span data-sf-part="badge" className="bg-user-accent text-user-accent-fg text-[0.625rem] font-bold px-2 py-0.5 rounded-full">
              {percent}% OFF
            </span>
          )}
        </div>

        {itemCount > 0 && (
          <span className="absolute top-2.5 right-2.5 z-10 bg-black/45 backdrop-blur-sm text-white text-[0.625rem] font-bold px-2 py-0.5 rounded-full border border-white/10">
            {itemCount} items
          </span>
        )}
      </div>

      <div className="p-3 lg:p-4 flex flex-col flex-1 min-w-0">
        <p className="text-user-fg-subtle text-[0.625rem] uppercase tracking-wider font-bold mb-1 truncate">
          Combo Deal
        </p>

        <h3 data-sf-part="lineName" className="text-user-fg font-medium text-sm lg:text-[0.9375rem] line-clamp-2 leading-snug min-h-[2.6em]">
          {name}
        </h3>

        {description ? (
          <p className="mt-1 text-[0.6875rem] line-clamp-1 text-user-fg-subtle">
            {description}
          </p>
        ) : null}

        {/* What's inside — sirf product names (images nahi) */}
        <button
          type="button"
          onClick={() => setShowItems((v) => !v)}
          data-sf-part="link"
          className="mt-2 self-start text-[0.6875rem] font-semibold text-user-fg-subtle hover:text-user-accent transition flex items-center gap-1"
        >
          <ChevronDown
            size={12}
            className={`transition-transform ${showItems ? "rotate-180" : ""}`}
          />
          {showItems ? "Hide products" : "What's inside?"}
        </button>

        {showItems && (
          <ul className="mt-1.5 mb-1 space-y-1">
            {items.length === 0 ? (
              <li className="text-[0.6875rem] text-user-fg-subtle">
                Loading products…
              </li>
            ) : (
              items.map(({ product, quantity }) => (
                <li
                  key={product._id || product.id}
                  className="text-[0.6875rem] text-user-fg-secondary flex items-start gap-1.5"
                >
                  <span className="text-user-accent font-bold">
                    {quantity}×
                  </span>
                  <span className="truncate">{productNameOf(product)}</span>
                </li>
              ))
            )}
          </ul>
        )}

        <div className="mt-auto pt-2.5 flex flex-col items-start min-w-0">
          {originalPrice > bundlePrice && (
            <span className="text-[0.6875rem] lg:text-xs text-user-fg-subtle line-through whitespace-nowrap">
              Rs. {originalPrice.toLocaleString()}
            </span>
          )}
          <h4 data-sf-part="price" className="text-base lg:text-lg font-bold text-user-fg whitespace-nowrap">
            Rs. {bundlePrice.toLocaleString()}
          </h4>
          {savings > 0 && (
            <span className="mt-1 text-[0.625rem] font-semibold text-user-success flex items-center gap-1 whitespace-nowrap">
              <Sparkles size={10} /> Save Rs. {savings.toLocaleString()}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleAdd}
          disabled={isLoading || !canAdd}
          data-sf-part="primaryButton"
          className={`mt-3 w-full h-9 rounded-xl text-[0.75rem] font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed ${
            added
              ? "bg-user-success text-white"
              : "bg-user-accent text-user-accent-fg hover:brightness-110"
          }`}
        >
          {isLoading ? (
            <>
              <Loader2 size={14} className="animate-spin" /> Loading...
            </>
          ) : added ? (
            <>
              <Check size={14} /> Added
            </>
          ) : !canAdd ? (
            "Unavailable"
          ) : (
            <>
              <Plus size={14} /> Add Bundle to Cart
            </>
          )}
        </button>

      </div>
    </div>
  );
}
