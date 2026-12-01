"use client";

import FallbackImage from "@/components/common/FallbackImage";
import { memo, useEffect, useState } from "react";
import Link from "next/link";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { productApi } from "@/apis/user/productApi";
import { toast } from "sonner";
import { smartImageLoader } from "@/utils/smartImageLoader";
import { formatPrice } from "@/utils/homeCatalog";
import { useStoreTemplate } from "@/storefront/templates";
import {
  Heart,
  ShoppingCart,
  SlidersHorizontal,
  Check,
  Loader2,
  Package,
  Tag,
  Truck,
  PackageOpen,
  Sparkles,
  Star,
} from "lucide-react";
import { useCart } from "./CartContext";
import { useWishlist } from "./WishlistContext";
import { useDiscounts } from "./DiscountContext";
import { useQuickBuy } from "./QuickBuyContext";
import { getEffectiveMinQuantity } from "@/utils/dealCalculator";
import { useTranslation } from "@/i18n/LanguageProvider";
import { useLocalized } from "@/i18n/localize";

const API_ORIGIN = process.env.NEXT_PUBLIC_SERVERURL?.replace(/\/api\/?$/, "");

const getImageUrl = (url) => {
  if (!url) return "";
  if (url.startsWith("http") || url.startsWith("blob:")) return url;
  return `${API_ORIGIN}${url}`;
};

function getDealBadgeConfig(deal, t = (key) => key) {
  if (!deal) return null;

  const type = deal.type;
  const val = deal.discountValue || 0;
  const buyQty = deal.buyQuantity || 0;
  const getQty = deal.getQuantity || 0;

  if ((type === "percentage" || type === "fixed_amount") && val <= 0) return null;

  if (type === "percentage")
    return {
      text: `${val}% ${t("admin.deals.page.offer")}`,
      color: "bg-gradient-to-r from-green-500 to-emerald-600",
      icon: Tag,
    };
  if (type === "fixed_amount")
    return {
      text: `Rs. ${val} ${t("admin.deals.page.offer")}`,
      color: "bg-gradient-to-r from-blue-500 to-cyan-600",
      icon: Tag,
    };
  if (type === "buy_x_get_y")
    return {
      text:
        buyQty > 0 && getQty > 0
          ? `${buyQty} + ${getQty}`
          : `${t("admin.deals.page.offer")} ${t("common.all")}`,
      color: "bg-gradient-to-r from-purple-500 to-pink-600",
      icon: PackageOpen,
    };
  if (type === "bundle")
    return {
      text: t("admin.deals.page.offer"),
      color: "bg-gradient-to-r from-indigo-500 to-purple-600",
      icon: Package,
    };
  if (type === "free_shipping")
    return {
      text: t("admin.promotions.ui.generated.36abd54d7de4"),
      color: "bg-gradient-to-r from-orange-500 to-red-600",
      icon: Truck,
    };

  return {
    text: deal.name || t("admin.deals.page.deal"),
    color: "bg-gradient-to-r from-orange-500 to-red-600",
    icon: Tag,
  };
}

// ✅ memo: parent/context re-render par same-props cards skip (logic same)
function ProductCardInner({
  product,
  hideDiscountBadge = false,
  dealBadge = null,
  deal = null,
  dealId = null,
  showDealPricing = false,
  dealCarousel = false,
  children,
  // ✅ LCP rows ke liye: pehli 1-2 cards priority (eager+high), baaki lazy — default same
  priority = false,
}) {
  const { t, dir } = useTranslation();
  const { productNameOf, fieldOf } = useLocalized();
  const [added, setAdded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [opening, setOpening] = useState(false); // "View options": poora product aa raha
  const router = useRouter();
  const queryClient = useQueryClient();
  const { addToCart, cart = [] } = useCart();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const { calculateProductDiscount, getActiveDealForProduct } = useDiscounts();
  const { openQuickBuy, offerSample } = useQuickBuy() || {};
  // Store editor preview ke "Options popup" ke liye sample product (QuickBuyContext — kai variants wala)
  useEffect(() => {
    if (product?.variants?.length > 1) offerSample?.(product);
  }, [offerSample, product]);

  if (!product) return null;

  const productId = product._id || product.id;
  const liked = isWishlisted(productId);

  // ProductTile DTO (§9.2) — singleVariant / variantCount / totalStock / rating / brand
  const tileSingle = product.singleVariant || null;
  const variants = product.variants?.length
    ? product.variants
    : tileSingle
      ? [{
          _id: tileSingle._id,
          sku: tileSingle.sku,
          selling_price: tileSingle.price,
          quantity: tileSingle.qty,
          images: tileSingle.image ? [{ img_url: tileSingle.image }] : [],
        }]
      : [];
  const firstVariant = variants[0];
  const pricedVariant = variants.find((variant) => Number(variant?.selling_price) > 0) || firstVariant;

  const image =
    firstVariant?.images?.[0]?.img_url ||
    product.image ||
    product.images?.[0]?.img_url ||
    tileSingle?.image;
  const variantPrice =
    Number(pricedVariant?.selling_price) ||
    Number(product.price) ||
    Number(product.selling_price) ||
    Number(pricedVariant?.price) ||
    Number(tileSingle?.price) ||
    0;
  const variantOldPrice = Number(
    product.compareAt ||
      pricedVariant?.price ||
      product.regularPrice ||
      product.price ||
      variantPrice ||
      0,
  );

  let price = variantPrice;
  let oldPrice = variantOldPrice;
  let matchedDeal = null;

  try {
    const disc = calculateProductDiscount(
      product,
      variantPrice,
      showDealPricing,
      deal,
    );
    const calculatedPrice = Number(disc.discountedPrice);
    const originalPrice = Number(disc.originalPrice) || variantPrice || variantOldPrice;
    if (dealCarousel) {
      const validCalculatedPrice = Number.isFinite(calculatedPrice) && calculatedPrice > 0 && calculatedPrice <= originalPrice;
      price = validCalculatedPrice ? calculatedPrice : originalPrice;
      oldPrice = validCalculatedPrice && calculatedPrice < originalPrice ? originalPrice : price;
    } else {
      price = disc.discountedPrice;
      oldPrice = disc.hasDiscount ? disc.originalPrice : variantOldPrice;
    }
    matchedDeal = disc.matchedDeal;
  } catch (e) {
    // Discount calc fail → default prices (purana fallback, bina warn ke)
  }

  // ✅ When showDealPricing is false (regular listing), still detect deal membership
  // so we can show a subtle "Also available in deal" mention — without applying deal pricing.
  const mentionDeal = !showDealPricing
    ? deal || matchedDeal || getActiveDealForProduct(product)
    : null;

  const totalStock = Number.isFinite(Number(product.totalStock))
    ? Number(product.totalStock)
    : variants.length
      ? variants.reduce((s, v) => s + Number(v.quantity || 0), 0)
      : Number(product.stock_total ?? product.quantity) || 0;

  const displayName = productNameOf(product) || product.name || "";
  const brandName =
    fieldOf(product.brand_id, "name") ||
    product.brand?.name ||
    (typeof product.brand === "string" ? product.brand : "") ||
    "";
  const activeDeal = showDealPricing ? deal || matchedDeal : deal;
  const activeDealName = fieldOf(activeDeal, "name");
  const out = totalStock < 1;

  const badgeConfig = activeDeal ? getDealBadgeConfig(activeDeal, t) : null;
  const requiredDealQty = activeDeal
    ? getEffectiveMinQuantity({
        type: activeDeal.type,
        minQuantity: activeDeal.minQuantity,
        buyQuantity: activeDeal.buyQuantity,
      })
    : 1;
  const selectedDealQuantity = activeDeal && (activeDeal._id || dealId)
    ? cart.reduce(
        (quantity, item) =>
          String(item.dealId || "") === String(activeDeal._id || dealId || "")
            ? quantity + (Number(item.qty) || 0)
            : quantity,
        0,
      )
    : 0;

  // Multi-variant (>1) → "Choose Options" drawer; single variant → direct Add / Buy.
  const variantCount = Number(product.variantCount) || variants.length || 0;
  const hasMultipleVariants = variantCount > 1;
  const rating = Number(product.rating?.avg ?? product.ratingSummary?.avg) || 0;
  const ratingCount = Number(product.rating?.count ?? product.ratingSummary?.count) || 0;
  const discountPercent =
    oldPrice > price && oldPrice > 0 && price > 0
      ? Math.round(((oldPrice - price) / oldPrice) * 100)
      : 0;
  const safeDiscountPercent = discountPercent > 0 && discountPercent < 100 ? discountPercent : 0;
  const productSavings = oldPrice > price && price > 0 ? oldPrice - price : 0;
  const displayBadgeText = dealCarousel
    ? activeDeal?.type === "bundle"
      ? null
      : activeDeal?.type === "percentage" || activeDeal?.type === "fixed_amount"
        ? safeDiscountPercent > 0
          ? `-${safeDiscountPercent}%`
          : productSavings > 0
            ? `Save Rs. ${productSavings.toLocaleString()}`
            : null
        : badgeConfig?.text || dealBadge
    : badgeConfig?.text || dealBadge;

  const buildDealInfo = () => {
    if (!activeDeal) return null;
    const info = {
      dealId: activeDeal._id,
      dealType: activeDeal.type,
      dealName: activeDealName,
      dealBadge: badgeConfig?.text || null,
      savings: price > 0 ? oldPrice - price : 0,
      originalPrice: oldPrice,
      dealDiscountValue: Number(activeDeal.discountValue) || 0,
      minQuantity: Number(activeDeal.minQuantity) || 1,
    };
    if (activeDeal.type === "buy_x_get_y") {
      info.buyQuantity = activeDeal.buyQuantity;
      info.getQuantity = activeDeal.getQuantity;
    }
    return info;
  };

  // Single-variant: sirf cart me add (koi drawer open / navigate nahi)
  const handleQuickAdd = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (out) return;
    if (!firstVariant?._id) {
      router.push(`/product/${productId}`);
      return;
    }
    setAdding(true);
    addToCart(product, firstVariant, 1, buildDealInfo());
    setTimeout(() => {
      setAdding(false);
      setAdded(true);
      setTimeout(() => setAdded(false), 1500);
    }, 200);
  };

  // Single-variant: add + go straight to checkout
  const handleQuickBuy = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (out) return;
    if (!firstVariant?._id) {
      router.push(`/product/${productId}`);
      return;
    }
    const dealInfo = buildDealInfo();
    addToCart(product, firstVariant, 1, dealInfo);
    if (dealInfo && getEffectiveMinQuantity({
      type: dealInfo.dealType,
      minQuantity: dealInfo.minQuantity,
      buyQuantity: dealInfo.buyQuantity,
    }) > 1) {
      toast.info("This deal needs more items. Complete the quantity in your cart before checkout.");
      router.push("/cart");
      return;
    }
    router.push("/checkout");
  };

  // Multi-variant: options drawer. Tiles DTO me variants nahi aate (sirf variantCount) →
  // poora product laa kar wahi drawer kholo (product page wali cache key — wahan jaye to dobara fetch nahi).
  // Na mile to hi product page.
  const handleOpenOptions = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (out || opening) return;
    if (product.variants?.length) {
      openQuickBuy?.(product, buildDealInfo());
      return;
    }
    setOpening(true);
    try {
      const full = await queryClient.fetchQuery({
        queryKey: ["product", productId],
        queryFn: () => productApi.getById(productId),
        staleTime: 60 * 1000,
      });
      if (full?.variants?.length && openQuickBuy) {
        openQuickBuy({ ...product, ...full }, buildDealInfo());
        return;
      }
    } catch {
      // network / 404 → neeche product page
    } finally {
      setOpening(false);
    }
    router.push(`/product/${productId}`);
  };

  return (
    <Link
      href={
        showDealPricing
          ? dealId
            ? `/product/${productId}?source=deal&deal=${encodeURIComponent(dealId)}`
            : `/product/${productId}?source=deal`
          : `/product/${productId}`
      }
      data-sf-part="card"
      className={`product-card group relative flex min-w-0 flex-col overflow-hidden bg-user-card transition-colors duration-200 ${dealCarousel ? "h-auto rounded-xl border border-user-line shadow-sm" : "h-full rounded-none border-0 shadow-none"}`}
    >
      <div
        data-sf-part="cardImage"
        className={`product-card-media relative w-full shrink-0 overflow-hidden bg-user-card ${dealCarousel ? "aspect-[4/3] rounded-t-xl" : "h-48 @min-[220px]:h-56 @min-[260px]:h-64"}`}
      >
        <FallbackImage
          nextImage
          src={getImageUrl(image)}
          alt={displayName}
          fill
          loader={smartImageLoader}
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
          priority={priority}
          fetchPriority={priority ? "high" : "auto"}
          className="object-cover object-center p-0 transition-transform duration-200 ease-out group-hover:scale-[1.02]"
        />

        <div data-sf-part="cardBadge" className={`product-card-badges absolute top-2 left-2 z-20 flex flex-col items-start gap-1.5 ${dealCarousel ? "right-14 max-w-[calc(100%_-_56px)]" : showDealPricing ? "right-11" : ""}`}>
          {displayBadgeText && !hideDiscountBadge && (
            <span
              className={`product-card-deal-badge flex max-w-full min-w-0 items-center gap-1 truncate ${dealCarousel ? "whitespace-nowrap rounded-full border border-white/10 bg-gray-900/75 px-2 py-[3px] text-[0.6875rem] font-medium leading-4 text-white shadow-sm backdrop-blur-sm" : showDealPricing ? "whitespace-nowrap rounded-full bg-orange-600 px-2.5 py-1 text-[0.6875rem] font-semibold leading-none text-white" : "rounded-full bg-user-accent-soft px-2 py-1 text-[0.6rem] text-user-accent font-normal"}`}
            >
              {badgeConfig?.icon ? (
                <badgeConfig.icon size={dealCarousel ? 12 : 9} className="shrink-0" />
              ) : (
                <Tag size={dealCarousel ? 12 : 9} className="shrink-0" />
              )}{" "}
              <span className="min-w-0 truncate">{displayBadgeText}</span>
            </span>
          )}
          {activeDeal && requiredDealQty > 1 && !showDealPricing && (
            <span className="rounded-full bg-user-card/95 px-2 py-1 text-[0.6rem] font-bold text-user-fg shadow-sm">
              {t("admin.shared.label.quantity")} {requiredDealQty}
            </span>
          )}
          {showDealPricing && activeDeal && requiredDealQty > 1 && selectedDealQuantity > 0 && (
            <span
              className={`max-w-full truncate whitespace-nowrap rounded-full px-2 py-[3px] text-[0.6875rem] font-medium leading-4 text-white ${
                selectedDealQuantity >= requiredDealQty ? "bg-emerald-600" : "bg-black/70"
              }`}
            >
              {selectedDealQuantity >= requiredDealQty
                ? t("common.active")
                : `${selectedDealQuantity}/${requiredDealQty}`}
            </span>
          )}

          {out ? (
            <span
              className={`product-card-stock rounded-full bg-user-danger px-2 py-1 text-[0.6rem] text-white font-normal`}
            >
              {t("product.outOfStock")}
            </span>
          ) : totalStock < 5 ? (
            <span
              className={`product-card-stock rounded-full bg-user-warning px-2 py-1 text-[0.6rem] text-black font-normal`}
            >
              {t("admin.shared.status.lowStock")}
            </span>
          ) : null}
        </div>

        <button
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleWishlist(productId);
          }}
          aria-label={t("header.wishlist")}
          data-sf-part="cardWishlist"
          className={`product-card-wishlist absolute right-2 top-2 z-20 flex items-center justify-center rounded-full border border-user-line bg-user-card text-user-icon shadow-sm transition-colors hover:bg-user-hover ${dealCarousel ? "h-8 w-8" : "h-7 w-7"}`}
        >
          <Heart
            size={14}
            className={
              liked
                ? "text-user-danger fill-user-danger"
                : "text-user-icon"
            }
          />
        </button>

        {/* Desktop actions reveal on hover/focus; touch actions render below the price. */}
        {!out && (
          <div className="product-card-action-overlay absolute inset-x-0 bottom-0 z-10 flex translate-y-full flex-col items-stretch gap-1 bg-gradient-to-t from-black/45 via-black/20 to-transparent p-1 opacity-0 transition-all duration-200 ease-out group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100">
            {hasMultipleVariants ? (
              <button
                type="button"
                onClick={handleOpenOptions}
                data-sf-part="cardButton"
                disabled={opening}
                aria-busy={opening}
                aria-label={displayName ? `${t("admin.attributes.action.viewOptions")}: ${displayName}` : undefined}
                className="flex min-h-8 min-w-0 w-full items-center justify-center gap-1 rounded-md bg-user-accent px-2 py-0.5 text-center text-[11.5px] font-semibold leading-5 tracking-[0.1px] text-user-accent-fg transition duration-150 hover:brightness-[0.92] active:scale-[0.98] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-user-accent"
              >
                <SlidersHorizontal size={12} className="shrink-0" />
                {t("admin.attributes.action.viewOptions")}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleQuickAdd}
                  data-sf-part="cardButton"
                  disabled={adding}
                  aria-label={displayName ? `${t("product.addToCart")}: ${displayName}` : undefined}
                    className={`flex min-h-8 min-w-0 w-full items-center justify-center gap-1 rounded-md px-2 py-0.5 text-center text-[11px] font-semibold leading-5 tracking-[0.1px] transition duration-150 active:scale-[0.98] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-user-accent ${
                    added
                      ? "bg-user-success text-white"
                      : "bg-user-accent text-user-accent-fg hover:brightness-[0.92]"
                  }`}
                >
                  {adding ? (
                    <Loader2 size={12} className="shrink-0 animate-spin" />
                  ) : added ? (
                    <Check size={12} className="shrink-0" />
                  ) : (
                    <ShoppingCart size={11} className="shrink-0" />
                  )}
                    <span className="product-card-add-label min-w-0 whitespace-nowrap">{adding ? t("common.loading") : added ? t("common.confirm") : t("product.addToCart")}</span>
                </button>
                <button
                  type="button"
                  onClick={handleQuickBuy}
                  aria-label={displayName ? `${t("product.buyNow")}: ${displayName}` : undefined}
                  className="flex min-h-8 min-w-0 w-full items-center justify-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2 py-0.5 text-center text-[11px] font-semibold leading-5 tracking-[0.1px] text-gray-900 transition duration-150 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-user-accent"
                >
                  <span className="min-w-0 whitespace-nowrap">{t("product.buyNow")}</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <div className={`product-card-body flex min-w-0 ${dealCarousel ? "flex-col px-2.5 py-2" : "flex-1 flex-col p-1"}`}>
        <p
          data-sf-part="cardBrand"
          title={dealCarousel ? brandName || undefined : undefined}
          className={`product-card-brand truncate text-user-fg-subtle ${dealCarousel ? "mb-1 text-[0.6875rem] font-medium uppercase leading-4 tracking-[0.1em]" : "min-h-3 text-[0.6rem] font-normal uppercase leading-3 tracking-[0.1em]"}`}
        >
          {brandName || ""}
        </p>
        <h3
          data-sf-part="cardName"
          title={dealCarousel ? displayName || undefined : undefined}
          className={`text-user-fg ${dealCarousel ? "line-clamp-2 text-sm font-medium leading-5" : "line-clamp-2 min-h-7 text-[0.75rem] font-normal leading-[0.875rem] sm:text-[0.8125rem]"}`}
        >
          {displayName}
        </h3>

        {ratingCount > 0 ? (
          <div data-sf-part="cardRating" className="product-card-rating mb-0.5 flex min-h-3 items-center gap-1 text-[0.625rem] text-user-fg-muted">
            <span className="flex items-center gap-px" aria-label={`${rating.toFixed(1)} out of 5 stars`}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  size={10}
                  className={
                    star <= Math.round(rating)
                      ? "fill-amber-400 text-amber-400"
                      : "text-user-line-hover"
                  }
                />
              ))}
            </span>
            <span>{rating.toFixed(1)}</span>
            <span>({ratingCount})</span>
          </div>
        ) : null}

        {dealCarousel ? (
          <div className="mt-1 min-w-0">
            <h4 data-sf-part="cardPrice" className="truncate text-[0.9rem] font-medium leading-4 text-user-accent sm:text-[0.9375rem]">
              {price > 0 ? formatPrice(price) : `${t("common.price")} ${t("admin.shared.label.notAvailable")}`}
            </h4>
            {oldPrice > price && price > 0 ? (
              <div className="flex h-3 items-center gap-1.5 overflow-hidden text-[0.625rem]">
                <span className="truncate text-user-fg-subtle line-through">
                  {formatPrice(oldPrice)}
                </span>
                {safeDiscountPercent > 0 ? (
                  <span className="shrink-0 font-normal text-user-accent">
                    -{safeDiscountPercent}%
                  </span>
                ) : null}
              </div>
            ) : null}
            {oldPrice > price && price > 0 ? (
              <div className="product-card-deal-mention mt-1 flex min-h-3 min-w-0 items-center">
                <span data-sf-part="cardDeal" className="inline-flex max-w-full items-center gap-1 truncate rounded-full bg-user-accent-soft px-1.5 py-0.5 text-[0.575rem] font-normal text-user-accent">
                  <Sparkles size={9} className="shrink-0" />
                  <span className="truncate">{t("admin.deals.page.deal")}</span>
                </span>
              </div>
            ) : null}
          </div>
        ) : (
          <>
            <h4 data-sf-part="cardPrice" className="truncate text-[0.9rem] font-medium leading-4 text-user-accent sm:text-[0.9375rem]">
              {price > 0 ? formatPrice(price) : `${t("common.price")} ${t("admin.shared.label.notAvailable")}`}
            </h4>
            <div className="flex h-3 items-center gap-1.5 overflow-hidden text-[0.625rem]">
              {oldPrice > price && price > 0 ? (
                <>
                  <span className="truncate text-user-fg-subtle line-through">
                    {formatPrice(oldPrice)}
                  </span>
                  {safeDiscountPercent > 0 ? (
                    <span className="shrink-0 font-normal text-user-accent">
                      -{safeDiscountPercent}%
                    </span>
                  ) : null}
                </>
              ) : null}
            </div>
            {mentionDeal && !showDealPricing ? (
              <div className="product-card-deal-mention flex min-h-3 min-w-0 items-center">
                <span data-sf-part="cardDeal" className="inline-flex max-w-full items-center gap-1 truncate rounded-full bg-user-accent-soft px-1.5 py-0.5 text-[0.575rem] font-normal text-user-accent">
                  <Sparkles size={9} className="shrink-0" />
                  <span className="truncate">{t("admin.deals.page.deal")}</span>
                </span>
              </div>
            ) : null}
          </>
        )}
        {!out ? (
          <div className="product-card-touch-actions mt-2">
            {hasMultipleVariants ? (
              <button
                type="button"
                onClick={handleOpenOptions}
                data-sf-part="cardButton"
                disabled={opening}
                aria-busy={opening}
                aria-label={displayName ? `${t("admin.attributes.action.viewOptions")}: ${displayName}` : undefined}
                className="flex h-auto min-h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-user-accent px-2 py-1 text-center text-[13px] font-semibold leading-5 text-user-accent-fg transition duration-150 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-user-accent"
              >
                <SlidersHorizontal size={14} className="shrink-0" />
                {t("admin.attributes.action.viewOptions")}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleQuickAdd}
                data-sf-part="cardButton"
                disabled={adding}
                aria-label={displayName ? `${t("product.addToCart")}: ${displayName}` : undefined}
                className={`flex h-auto min-h-10 w-full items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-center text-xs font-semibold leading-5 transition duration-150 active:scale-[0.98] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-user-accent ${
                  added
                    ? "bg-user-success text-white"
                    : "bg-user-accent text-user-accent-fg"
                }`}
              >
                {adding ? (
                  <Loader2 size={14} className="shrink-0 animate-spin" />
                ) : added ? (
                  <Check size={14} className="shrink-0" />
                ) : (
                  <ShoppingCart size={12} className="shrink-0" />
                )}
                <span className="product-card-add-label min-w-0 whitespace-nowrap">{adding ? t("common.loading") : added ? t("common.confirm") : t("product.addToCart")}</span>
              </button>
            )}
          </div>
        ) : null}
        {children}
      </div>
    </Link>
  );
}

const BuiltInProductCard = memo(ProductCardInner);

// Store template (storefront/templates) apna card de to wahi, warna built-in.
// Template cards built-in ko reuse karna chahein → named export BuiltInProductCard.
function ProductCard(props) {
  // Template registry module-level hai (stable components) — render me naya component nahi banta
  const template = useStoreTemplate();
  const Card = template.slots.ProductCard || BuiltInProductCard;
  return <Card {...props} />;
}

export { BuiltInProductCard };
export default memo(ProductCard);
