"use client";

/* ==========================================================
   FEATURED PRODUCTS — home page ka main products grid
   Tabs (server-side, har tab apni query) — sab hamesha visible:
     All Products → complete catalog
     Featured     → sirf is_featured products
     New Arrivals → sort=newest
     Best Offers  → sab se bari discount % (sort=discount-desc)

   Har tab me 24 products ke server-side pages aur Load More button.
   ========================================================== */

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, Flame, Heart, LayoutGrid, LoaderCircle, PackageSearch, Sparkles, Star, Tag, TrendingUp } from "lucide-react";
import ProductCard from "./ProductCard";
import SectionHeading from "./SectionHeading";
import { idOf } from "@/utils/homeCatalog";
import { useShopProducts } from "../../hooks/user/useShopProducts";
import { FEATURED_TAB_EVENT } from "./HomeNav";
import { useTranslation } from "@/i18n/LanguageProvider";

const TABS = [
  { id: "all", labelKey: "storefront.navigation.allProducts", icon: LayoutGrid },
  { id: "featured", labelKey: "storefront.navigation.featured", icon: Sparkles },
  { id: "new", labelKey: "storefront.navigation.newProducts", icon: TrendingUp },
  { id: "offers", labelKey: "storefront.navigation.bestOffers", icon: Flame },
];

// Keep the common 6-column desktop grid filled with complete rows.
const PER_PAGE = 24;

const TAB_PARAMS = {
  all: { sort: "newest" },
  featured: { sort: "featured", featured: true },
  new: { sort: "newest" },
  offers: { sort: "discount-desc", minDiscount: 1 },
};

/* ── Store editor "My own tabs" (theme section blocks) ──
   Har block = ek tab: { label, subtitle, icon, source, categoryId, brandId, keyword, sort }
   (backend config/themeSchema.js featured_products.blocks) */
const TAB_ICONS = { grid: LayoutGrid, sparkles: Sparkles, trending: TrendingUp, flame: Flame, tag: Tag, star: Star, heart: Heart, none: null };
const SOURCE_PARAMS = {
  all: TAB_PARAMS.all,
  featured: TAB_PARAMS.featured,
  new: TAB_PARAMS.new,
  offers: TAB_PARAMS.offers,
  category: { sort: "featured" },
  brand: { sort: "featured" },
  keyword: { sort: "featured" },
};
const SORTS = ["newest", "featured", "price-asc", "price-desc", "discount-desc"];

function customTabParams(s = {}) {
  const params = { ...(SOURCE_PARAMS[s.source] || SOURCE_PARAMS.all) };
  if (s.source === "category" && s.categoryId) params.categoryIds = [s.categoryId];
  if (s.source === "brand" && s.brandId) params.brandIds = [s.brandId];
  if (s.source === "keyword" && s.keyword?.trim()) params.search = s.keyword.trim();
  if (SORTS.includes(s.sort)) params.sort = s.sort;
  return params;
}

/** Tabs: editor ke custom blocks ya built-in 4 — { id, label | labelKey, icon, params, subtitle, source } */
function buildTabs(customTabs) {
  if (!Array.isArray(customTabs) || !customTabs.length) {
    return TABS.map((tab) => ({ ...tab, params: TAB_PARAMS[tab.id], source: tab.id }));
  }
  // Max 4 tabs (backend schema featured_products.blocks.max)
  return customTabs.slice(0, 4).map((block) => {
    const s = block.settings || {};
    return {
      id: block.id,
      label: s.label || "",
      subtitle: s.subtitle || "",
      icon: s.icon === undefined ? LayoutGrid : TAB_ICONS[s.icon] ?? null,
      params: customTabParams(s),
      source: s.source || "all",
    };
  });
}

/* Compact marketplace grid across storefront breakpoints */
const GRID =
  "grid w-full grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-6 4xl:grid-cols-8 5xl:grid-cols-9";

function TabGrid({ params = TAB_PARAMS.featured }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [displayedProducts, setDisplayedProducts] = useState([]);

  const { products, total, pagination, isLoading, isFetching, isError, refetch } = useShopProducts({
    page,
    limit: PER_PAGE,
    sort: params.sort,
    minDiscount: params.minDiscount ?? null,
    featured: params.featured ? "true" : "",
    categoryIds: params.categoryIds || [],
    brandIds: params.brandIds || [],
    search: params.search || "",
  });

  const totalPages = pagination?.pages || Math.max(1, Math.ceil(total / PER_PAGE));
  const currentPage = pagination?.page || Math.min(page, totalPages);
  // Naye page ke products accumulate karo (render ke dauran adjust)
  const [seenDisplay, setSeenDisplay] = useState({ page: undefined, pagination: undefined, products: undefined });
  if (seenDisplay.page !== page || seenDisplay.pagination !== pagination || seenDisplay.products !== products) {
    setSeenDisplay({ page, pagination, products });
    if (pagination && pagination.page === page && products.length) {
      setDisplayedProducts((current) => {
        if (page === 1) return products;
        const seen = new Set(current.map((product) => idOf(product._id)));
        return [...current, ...products.filter((product) => !seen.has(idOf(product._id)))];
      });
    }
  }

  if (isLoading && !products.length) {
    return (
      <div className={GRID}>
        {[...Array(8).keys()].map((index) => (
          <div
            key={index}
            className="h-[17.25rem] animate-pulse overflow-hidden rounded-lg border border-user-line bg-user-card"
          />
        ))}
      </div>
    );
  }

  if (isError && !displayedProducts.length) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-user-line bg-user-card px-4 py-12 text-center">
        <PackageSearch size={30} className="text-user-fg-subtle" />
        <p className="text-sm font-bold text-user-fg">{t("admin.shared.state.error")}</p>
        <button
          type="button"
          onClick={() => refetch()}
          className="mt-1 rounded-lg bg-user-accent px-4 py-2 text-[0.6875rem] font-bold uppercase tracking-wider text-user-accent-fg transition-opacity hover:opacity-90"
        >
          {t("admin.shared.state.errorBody")}
        </button>
      </div>
    );
  }

  if (!products.length && !displayedProducts.length) {
    return (
      <div className="relative overflow-hidden rounded-2xl border border-user-line bg-user-card px-6 py-14 text-center sm:py-16">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-[radial-gradient(ellipse_at_top,var(--user-accent-soft),transparent_70%)]" />
        <div className="relative mx-auto flex max-w-sm flex-col items-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-user-accent-soft bg-user-accent-soft text-user-accent">
            <PackageSearch size={26} strokeWidth={1.7} />
          </span>
          <p className="mt-5 text-base font-extrabold tracking-tight text-user-fg">
            {t("admin.products.table.empty")}
          </p>
          <p className="mt-2 text-[0.8125rem] leading-relaxed text-user-fg-muted">
            {t("storefront.featured.comingSoon")}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="scroll-mt-24">
      <div className={GRID}>
        {displayedProducts.map((product, i) => (
          <ProductCard key={idOf(product._id) || product.name} product={product} priority={i < 2} />
        ))}
      </div>

      {currentPage < totalPages ? (
        <div className="mt-8 flex flex-col items-center gap-3 pt-6">
          <button
            type="button"
            onClick={() => setPage((current) => Math.min(current + 1, totalPages))}
            disabled={isFetching}
            aria-busy={isFetching}
            data-sf-part="button"
            className="group inline-flex min-w-52 items-center justify-center gap-2 rounded-xl border border-user-accent bg-user-card px-6 py-3 text-xs font-bold tracking-wide text-user-accent shadow-sm transition duration-200 hover:bg-user-accent hover:text-user-accent-fg hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-user-accent disabled:cursor-wait disabled:opacity-70"
          >
            {isFetching ? <LoaderCircle size={15} className="animate-spin" /> : <ChevronDown size={15} className="transition-transform group-hover:translate-y-0.5" />}
            {t(isFetching ? "storefront.featured.loadingMore" : "storefront.featured.loadMoreProducts")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export default function FeaturedProducts({ titleOverride = null, customTabs = null }) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Editor ke custom tabs (blocks) ya built-in 4
  const tabs = useMemo(() => buildTabs(customTabs), [customTabs]);
  const isCustom = Array.isArray(customTabs) && customTabs.length > 0;
  const firstTabId = tabs[0]?.id || "all";
  const findTab = (id) => tabs.find((x) => x.id === id) || null;
  // HomeNav "Best offers / New products" (all | new | offers | featured) → custom tabs me usi source wala pehla tab
  const tabForSource = (source) => (isCustom ? tabs.find((x) => x.source === source)?.id || null : findTab(source)?.id || null);

  const urlTab = searchParams?.get("tab");
  const normalizedUrlTab = urlTab ? findTab(urlTab)?.id || tabForSource(urlTab) : null;

  const [manualTab, setManualTab] = useState(null);
  const sectionRef = useRef(null);

  /* ?tab= URL param ho to wahi jeetta hai (nav / share / refresh),
     warna manual selection. Is se URL-sync ke liye effect me setState
     nahi karna padta. Editor me tab hata diya → pehla tab. */
  const tab = normalizedUrlTab || (manualTab && findTab(manualTab) ? manualTab : firstTabId);

  const syncUrlTab = (next) => {
    try {
      const sp = new URLSearchParams(searchParams?.toString() || "");
      if (next === firstTabId) sp.delete("tab");
      else sp.set("tab", next);
      const query = sp.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    } catch {}
  };

  const tabForSourceRef = useRef(tabForSource);
  useEffect(() => {
    tabForSourceRef.current = tabForSource;
  });
  useEffect(() => {
    const onSelect = (event) => {
      const next = tabForSourceRef.current(event?.detail);
      if (next) {
        setManualTab(next);
        requestAnimationFrame(() => {
          try {
            sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          } catch {}
        });
      }
    };
    window.addEventListener(FEATURED_TAB_EVENT, onSelect);
    return () => window.removeEventListener(FEATURED_TAB_EVENT, onSelect);
  }, []);

  /* ?tab= ke sath page load / refresh ho to seedha Featured par scroll. */
  useEffect(() => {
    if (normalizedUrlTab && normalizedUrlTab !== firstTabId) {
      const timer = setTimeout(() => {
        try {
          sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        } catch {}
      }, 350);
      return () => clearTimeout(timer);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectTab = (next) => {
    setManualTab(next);
    // Nav active state sync me rahe — ?tab= URL me likho (scroll nahi)
    syncUrlTab(next);
  };

  const safeTab = tab;
  const activeTab = findTab(safeTab) || tabs[0];

  const tabClass = (active) =>
    `relative shrink-0 px-1 pb-1.5 text-[0.6875rem] font-bold uppercase tracking-wider transition-colors ${
      active
        ? "text-user-fg"
        : "text-user-fg-subtle hover:text-user-fg-muted"
    }`;

  // Custom tabs: heading (section setting) ya khule tab ka naam; subtitle tab ka apna
  const title =
    titleOverride ||
    (isCustom
      ? activeTab?.label || ""
      : safeTab === "all"
      ? t("storefront.navigation.allProducts")
      : safeTab === "new"
      ? t("storefront.navigation.newProducts")
      : safeTab === "offers"
        ? t("storefront.navigation.bestOffers")
        : t("admin.nav.item.featuredProducts"));
  const subtitle = isCustom
    ? activeTab?.subtitle || ""
    : safeTab === "all"
      ? t("storefront.featured.allSubtitle")
      : safeTab === "new"
      ? t("storefront.featured.newSubtitle")
      : safeTab === "offers"
        ? t("storefront.featured.offersSubtitle")
        : t("storefront.featured.defaultSubtitle");

  return (
    <section id="featured-products" ref={sectionRef} className="user-featured-products scroll-mt-[7.5rem] lg:scroll-mt-[8.5rem]">
      <SectionHeading title={title} subtitle={subtitle}>
        <div data-sf-part="tabs" className="flex items-center gap-3 overflow-x-auto scrollbar-hide">
          {tabs.map(({ id, label, labelKey, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => selectTab(id)}
              aria-pressed={safeTab === id}
              // Store editor: har tab "tab" part (sab ek saath style) + apne tab (block) ki id → click par wahi tab
              data-sf-part="tab"
              data-sf-block={isCustom ? id : undefined}
              className={`${tabClass(safeTab === id)} flex items-center gap-1.5`}
            >
              {Icon ? <Icon size={13} strokeWidth={2.2} /> : null}
              {labelKey ? t(labelKey) : label}
              <span
                data-sf-part="tabLine"
                className={`absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-user-accent transition-opacity ${
                  safeTab === id ? "opacity-100" : "opacity-0"
                }`}
              />
            </button>
          ))}
        </div>
      </SectionHeading>

      {/* key me params bhi — editor me tab ka source / category badla to grid foran naya */}
      <TabGrid key={`${safeTab}:${JSON.stringify(activeTab?.params || {})}`} params={activeTab?.params} />
    </section>
  );
}
