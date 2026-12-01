"use client";

/* ==========================================================
   FILTERING-PRODUCT PAGE (client)
   - Home page ka same sidebar (HomeSidebar — reuse, naya nahi).
   - Results grid wahi FilterResults (wahi ProductCard grid reuse).
   - URL <-> filters two-way sync (?category=&brand=&minPrice=&maxPrice=
     &stock=&discount=&deal=&sort=&page=&allCategories=&allDeals=) —
     refresh / share / back-forward safe.
   - Home se koi bhi filter lagao → router.push yahin hota hai, aur
     sidebar me wahi selection pre-selected milti hai (URL se).
   - THEME home wala hi (accent orange) — look same.
   - PERF: mobile drawer next/dynamic (band ho to zero JS), grid
     FilterResults ke andar deferred + server pagination.
   ========================================================== */

import dynamic from "next/dynamic";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { productApi } from "@/apis/user/productApi";
import { ChevronRight, ListFilter, SlidersHorizontal, X } from "lucide-react";
import HomeNav from "@/components/user/HomeNav";
import HomeSidebar, { SIDEBAR_WIDTH_CLASS } from "@/components/user/HomeSidebar";
import { useCollectionTemplate } from "@/storefront/collectionTemplate";
import { useStoreTheme } from "@/storefront/ThemeProvider";
import { hasCustomAccent } from "@/storefront/themeCss";
import FilterResults from "@/components/user/FilterResults";
import AllDealsResults from "@/components/user/AllDealsResults";
import AllCategoriesResults from "@/components/user/AllCategoriesResults";
import SectionHeading from "@/components/user/SectionHeading";
import { useHomeCatalog } from "../../../hooks/user/useHomeCatalog";
import { useTranslation } from "@/i18n/LanguageProvider";

/* Mobile drawer: band ho to zero JS — sirf kholne par load. */
const SidebarDrawer = dynamic(() => import("@/components/user/HomeSidebar"), {
  ssr: false,
  loading: () => (
    <div className="space-y-2 p-4">
      {[...Array(6).keys()].map((i) => (
        <div key={i} className="h-7 animate-pulse rounded-lg bg-user-hover" />
      ))}
    </div>
  ),
});

const FILTERING_THEME = {
  "--user-accent": "#f97316",
  "--user-accent-hover": "#ea580c",
  "--user-accent-text": "#ffffff",
  "--user-accent-soft": "rgba(249, 115, 22, 0.14)",
};

export default function FilteringProductClient() {
  return (
    <Suspense
      fallback={
        <main
          style={FILTERING_THEME}
          className="min-h-screen w-full min-w-0 pb-2 text-user-fg"
        >
          <div className="sticky top-14 z-40 h-11 border-b border-user-line bg-user-elevated lg:top-16 lg:h-12" />
          <div className="w-full max-w-none pl-3 pr-3 pt-4 sm:pl-4 sm:pr-4 lg:pl-0 lg:pr-8 lg:pt-5 xl:pl-0 xl:pr-10 2xl:pl-0 2xl:pr-12">
            <div dir="ltr" className="flex w-full items-start gap-4 lg:gap-6 xl:gap-8">
              <div className="hidden w-[16.375rem] shrink-0 lg:block xl:w-[18rem] 2xl:w-[20rem]">
                <div className="space-y-2 rounded-2xl border border-user-line bg-user-card p-4">
                  {[...Array(8).keys()].map((i) => (
                    <div key={i} className="h-7 animate-pulse rounded-lg bg-user-hover" />
                  ))}
                </div>
              </div>
              <div className="w-full min-w-0 flex-1">
                <div className="mb-3 h-6 w-52 animate-pulse rounded-full bg-user-card" />
                <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                  {[...Array(10).keys()].map((i) => (
                    <div
                      key={i}
                      className="aspect-[3/4] animate-pulse rounded-2xl border border-user-line bg-user-card"
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </main>
      }
    >
      <FilteringContent />
    </Suspense>
  );
}

const VALID_SORTS = ["featured", "newest", "price-asc", "price-desc"];

const sameIdSet = (a = [], b = []) => {
  const left = [...a].map(String).filter(Boolean).sort();
  const right = [...b].map(String).filter(Boolean).sort();
  return JSON.stringify(left) === JSON.stringify(right);
};

/* URL -> filters/sort/views. Page (?page=) FilterResults khud sambhalta hai. */
function FilteringParamsSync({
  filters,
  updateFilter,
  sortBy,
  setSortBy,
  showAllDealsView,
  showAllCategoriesView,
  openDealsView,
  openCategoriesView,
  closeViews,
}) {
  const searchParams = useSearchParams();

  useEffect(() => {
    const patch = {};

    const urlCats = searchParams.getAll("category").filter(Boolean);
    if (urlCats.length && !sameIdSet(urlCats, filters?.categoryIds || [])) {
      patch.categoryIds = urlCats;
    }

    const urlBrands = searchParams.getAll("brand").filter(Boolean);
    if (urlBrands.length && !sameIdSet(urlBrands, filters?.brandIds || [])) {
      patch.brandIds = urlBrands;
    }

    const urlMin = searchParams.get("minPrice");
    const urlMax = searchParams.get("maxPrice");
    const numOrNull = (raw) => {
      if (raw === null || raw === "") return null;
      const value = Number(raw);
      return Number.isFinite(value) ? value : null;
    };
    const nextMin = numOrNull(urlMin);
    const nextMax = numOrNull(urlMax);
    if (
      (urlMin !== null || urlMax !== null) &&
      (nextMin !== (filters?.minPrice ?? null) || nextMax !== (filters?.maxPrice ?? null))
    ) {
      patch.minPrice = nextMin;
      patch.maxPrice = nextMax;
    }

    const urlStock = searchParams.getAll("stock").filter(Boolean);
    if (urlStock.length && !sameIdSet(urlStock, filters?.stockStates || [])) {
      patch.stockStates = urlStock;
    }

    const urlDiscounts = searchParams
      .getAll("discount")
      .map(Number)
      .filter((n) => Number.isFinite(n));
    const activeBands = [
      ...(filters?.discountBands || []),
      ...(filters?.discountBand ?? null) !== null ? [filters.discountBand] : [],
    ];
    if (urlDiscounts.length && !sameIdSet(urlDiscounts, activeBands)) {
      patch.discountBands = urlDiscounts;
      patch.discountBand = urlDiscounts[0] ?? null;
    }

    const urlDeals = searchParams.getAll("deal").filter(Boolean);
    if (urlDeals.length && !sameIdSet(urlDeals, filters?.dealIds || [])) {
      patch.dealIds = urlDeals;
    }

    if (Object.keys(patch).length) {
      closeViews?.();
      updateFilter(patch);
    }

    const sortParam = searchParams.get("sort");
    if (sortParam && VALID_SORTS.includes(sortParam) && sortParam !== sortBy) {
      setSortBy(sortParam);
    }

    if (searchParams.get("allCategories") && !showAllCategoriesView) {
      openCategoriesView?.();
    }
    if (searchParams.get("allDeals") && !showAllDealsView) {
      openDealsView?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  return null;
}

const API_ORIGIN = (process.env.NEXT_PUBLIC_SERVERURL || "").replace(/\/api\/?$/, "");
const assetSrc = (url) => (!url ? "" : /^https?:/i.test(url) ? url : `${API_ORIGIN}${url}`);

// Sidebar side ke hisaab se page padding (purana = left: lg:pl-0)
const CONTAINER_PAD = {
  left: "lg:pl-0 lg:pr-8 xl:pl-0 xl:pr-10 2xl:pl-0 2xl:pr-12",
  right: "lg:pl-8 lg:pr-0 xl:pl-10 xl:pr-0 2xl:pl-12 2xl:pr-0",
  hidden: "lg:pl-8 lg:pr-8 xl:pl-10 xl:pr-10 2xl:pl-12 2xl:pr-12",
};

function FilteringContent() {
  const { dir } = useTranslation();
  // Store editor "Category page" template (default = purana layout)
  const tpl = useCollectionTemplate();
  const { theme: storeTheme } = useStoreTheme();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const topResultsRef = useRef(null);

  const {
    categories,
    brands,
    deals,
    dealFacet,
    dealsLoading,
    filters,
    updateFilter,
    clearFilters,
    facets,
    matchCount,
    filtersActive,
    activeFilterCount,
    stockFacet,
    discountFacet,
    isLoading,
  } = useHomeCatalog();

  // Category tiles (All Categories cards view — home wali query same, shared key)
  const { data: categoryTiles = [] } = useQuery({
    queryKey: ["categoryTiles", 100],
    queryFn: () => productApi.getCategoryTiles({ limit: 100 }),
    staleTime: 5 * 60 * 1000,
  });

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [desktopHoverAvailable, setDesktopHoverAvailable] = useState(false);
  const [showAllDealsView, setShowAllDealsView] = useState(false);
  const [showAllCategoriesView, setShowAllCategoriesView] = useState(false);
  const [sortBy, setSortBy] = useState(tpl.defaultSort);
  const wasActiveRef = useRef(false);

  useEffect(() => {
    const hoverMedia = window.matchMedia("(hover: hover) and (pointer: fine)");
    const updateHoverAvailability = () => {
      const hoverAvailable = hoverMedia.matches && window.innerWidth >= 1024;
      setDesktopHoverAvailable(hoverAvailable);
    };
    updateHoverAvailability();
    hoverMedia.addEventListener("change", updateHoverAvailability);
    window.addEventListener("resize", updateHoverAvailability);
    return () => {
      hoverMedia.removeEventListener("change", updateHoverAvailability);
      window.removeEventListener("resize", updateHoverAvailability);
    };
  }, []);

  /* Har filter/sort change grid ko page 1 par (FilterResults key). */
  const filtersKey = useMemo(
    () => `${JSON.stringify(filters)}|${sortBy}`,
    [filters, sortBy],
  );

  const writeFiltersToUrl = (next) => {
    const sp = new URLSearchParams(window.location.search);
    const setAll = (key, values) => {
      sp.delete(key);
      (values || []).map(String).filter(Boolean).forEach((value) => sp.append(key, value));
    };
    setAll("category", next.categoryIds || []);
    setAll("brand", next.brandIds || []);
    if ((next.minPrice ?? null) !== null) sp.set("minPrice", String(next.minPrice));
    else sp.delete("minPrice");
    if ((next.maxPrice ?? null) !== null) sp.set("maxPrice", String(next.maxPrice));
    else sp.delete("maxPrice");
    setAll("stock", next.stockStates || []);
    const bands = [
      ...(next.discountBands || []),
      ...(next.discountBand ?? null) !== null ? [next.discountBand] : [],
    ];
    setAll("discount", [...new Set(bands)]);
    setAll("deal", next.dealIds || []);
    const query = sp.toString();
    const current = window.location.search.replace(/^\?/, "");
    if (query !== current) {
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    }
  };

  const handleFilterChange = (patch) => {
    const next = { ...filters, ...patch };
    if ("categoryIds" in patch && showAllCategoriesView) {
      setShowAllCategoriesView(false);
      try {
        const sp = new URLSearchParams(window.location.search);
        sp.delete("allCategories");
      } catch {}
    }
    updateFilter(patch);
    writeFiltersToUrl(next);
  };

  const handleFilterChangeInner = (patch) => {
    const next = { ...filters, ...patch };
    updateFilter(patch);
    writeFiltersToUrl(next);
  };

  const handleToggleAllDealsView = (next) => {
    const value = typeof next === "boolean" ? next : !showAllDealsView;
    setShowAllDealsView(value);
    const sp = new URLSearchParams(window.location.search);
    if (value) {
      setShowAllCategoriesView(false);
      sp.delete("allCategories");
      if (!sp.get("allDeals")) sp.set("allDeals", "1");
      handleFilterChangeInner({ dealIds: [] });
    } else {
      sp.delete("allDeals");
    }
    const query = sp.toString();
    const current = window.location.search.replace(/^\?/, "");
    if (query !== current) {
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    }
  };

  const handleClearAll = () => {
    clearFilters();
    setShowAllDealsView(false);
    setShowAllCategoriesView(false);
    setSortBy("featured");
    router.replace(pathname, { scroll: false });
  };

  const openCategoriesView = () => {
    setShowAllDealsView(false);
    setShowAllCategoriesView(true);
    updateFilter({ categoryIds: [] });
    const sp = new URLSearchParams(window.location.search);
    sp.delete("category");
    sp.delete("allDeals");
    if (!sp.get("allCategories")) sp.set("allCategories", "1");
    const query = sp.toString();
    const current = window.location.search.replace(/^\?/, "");
    if (query !== current) {
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    }
  };

  const openDealsView = () => {
    setShowAllCategoriesView(false);
    setShowAllDealsView(true);
    updateFilter({ dealIds: [] });
    const sp = new URLSearchParams(window.location.search);
    sp.delete("deal");
    sp.delete("allCategories");
    if (!sp.get("allDeals")) sp.set("allDeals", "1");
    const query = sp.toString();
    const current = window.location.search.replace(/^\?/, "");
    if (query !== current) {
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    }
  };

  const closeViews = () => {
    setShowAllDealsView(false);
    setShowAllCategoriesView(false);
  };

  const changeSort = (next) => {
    setSortBy(next);
    const sp = new URLSearchParams(window.location.search);
    // Template ka default sort URL me nahi (clean link); baaki ?sort= me
    if (!next || next === tpl.defaultSort) sp.delete("sort");
    else sp.set("sort", next);
    sp.delete("page");
    const query = sp.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const handleSelectCategoryCard = (category) => {
    const id = String(category?._id || category?.id || "");
    if (!id) return;
    setShowAllCategoriesView(false);
    updateFilter({ categoryIds: [id] });
    const sp = new URLSearchParams(window.location.search);
    sp.delete("allCategories");
    sp.delete("category");
    sp.append("category", id);
    const query = sp.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    requestAnimationFrame(() => {
      topResultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const handleSelectDealCard = (deal) => {
    const id = String(deal?._id || deal?.id || "");
    if (!id) return;
    setShowAllDealsView(false);
    const sp = new URLSearchParams(window.location.search);
    sp.delete("allDeals");
    handleFilterChangeInner({ dealIds: [id] });
    const query = new URLSearchParams(window.location.search);
    query.delete("allDeals");
    query.delete("deal");
    query.append("deal", id);
    const qs = query.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    requestAnimationFrame(() => {
      topResultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  useEffect(() => {
    const isActive =
      activeFilterCount > 0 || showAllDealsView || showAllCategoriesView;
    if (isActive && !wasActiveRef.current && !filtersOpen) {
      topResultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    wasActiveRef.current = isActive;
  }, [activeFilterCount, showAllDealsView, showAllCategoriesView, filtersOpen]);

  const sidebarProps = {
    categories,
    brands,
    deals,
    dealFacet,
    dealsLoading,
    filters,
    onChange: handleFilterChange,
    onClear: handleClearAll,
    matchCount,
    filtersActive,
    stockFacet,
    discountFacet,
    facets,
    isLoading,
    showAllDealsView,
    onToggleAllDealsView: handleToggleAllDealsView,
  };

  const selectedDealNames = useMemo(() => {
    const ids = new Set((filters?.dealIds || []).map((id) => String(id)));
    if (!ids.size) return [];
    return (dealFacet.length ? dealFacet : deals)
      .filter((deal) => ids.has(String(deal?._id)))
      .map((deal) => deal?.name)
      .filter(Boolean);
  }, [filters, deals, dealFacet]);

  const resultsTitle =
    selectedDealNames.length === 1
      ? `${selectedDealNames[0]} — Products`
      : selectedDealNames.length > 1
        ? `Deals Products (${selectedDealNames.length} deals)`
        : filtersActive
          ? "Filter Results"
          : "All Products";

  const showingViews = showAllCategoriesView || showAllDealsView;
  // Desktop sidebar: hover-capable screen + template "hidden" nahi
  const desktopSidebar = desktopHoverAvailable && tpl.sidebar !== "hidden";

  void searchParams;

  return (
    <main
      style={hasCustomAccent(storeTheme) ? undefined : FILTERING_THEME}
      className="min-h-screen w-full min-w-0 pb-2 text-user-fg"
    >
      <FilteringParamsSync
        filters={filters}
        updateFilter={updateFilter}
        sortBy={sortBy}
        setSortBy={setSortBy}
        showAllDealsView={showAllDealsView}
        showAllCategoriesView={showAllCategoriesView}
        openDealsView={openDealsView}
        openCategoriesView={openCategoriesView}
        closeViews={closeViews}
      />
      <HomeNav />

      <div className={`w-full max-w-none pl-3 pr-3 pt-4 sm:pl-4 sm:pr-4 lg:pt-5 ${CONTAINER_PAD[tpl.sidebar] || CONTAINER_PAD.left}`}>
        {/* BREADCRUMB */}
        {tpl.showBreadcrumb !== false && (
        <nav
          aria-label="Breadcrumb"
          data-sf-part="breadcrumb"
          className="mb-3 flex items-center gap-1.5 pl-3 text-[0.6875rem] text-user-fg-muted lg:mb-4 lg:text-xs"
        >
          <Link href="/" className="transition hover:text-user-accent">
            Home
          </Link>
          <ChevronRight size={12} className="text-user-fg-subtle" />
          <span className="font-semibold text-user-fg-secondary">
            Filtered Products
          </span>
        </nav>
        )}

        {/* STORE EDITOR BANNER (template) */}
        {tpl.showBanner && (tpl.bannerImage || tpl.bannerHeading) ? (
          <div data-sf-part="panel" className="relative mb-4 overflow-hidden rounded-2xl border border-user-line bg-user-card lg:ms-3">
            {tpl.bannerImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img data-sf-part="image" src={assetSrc(tpl.bannerImage)} alt="" className="h-36 w-full object-cover sm:h-48 lg:h-56" />
            ) : (
              <div className="h-28 w-full bg-user-accent-soft sm:h-32" />
            )}
            {tpl.bannerHeading || tpl.bannerText ? (
              <div className={`absolute inset-0 flex flex-col justify-center px-5 sm:px-8 ${tpl.bannerImage ? "bg-gradient-to-r from-black/55 to-transparent text-white" : "text-user-fg"}`}>
                {tpl.bannerHeading ? <h2 data-sf-part="sectionTitle" className="text-xl font-black sm:text-3xl">{tpl.bannerHeading}</h2> : null}
                {tpl.bannerText ? <p data-sf-part="pageText" className="mt-1.5 max-w-xl text-sm opacity-90">{tpl.bannerText}</p> : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <SectionHeading
          title="Filtered Products"
          className="pl-3"
          titleClassName="font-normal"
          subtitleClassName="font-normal"
          subtitle={
            showingViews
              ? showAllCategoriesView
                ? `${categories.length} categories`
                : `${deals.length} deals`
              : `${matchCount} ${matchCount === 1 ? "product" : "products"}`
          }
          icon={ListFilter}
        >
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal size={13} className="text-user-fg-muted" />
            <select
              value={sortBy}
              onChange={(e) => changeSort(e.target.value)}
              aria-label="Sort products"
              data-sf-part="input"
              className="h-9 cursor-pointer rounded-full border border-user-line bg-user-card px-3 text-[0.6875rem] font-bold text-user-fg-secondary outline-none transition hover:border-user-accent/50 focus:border-user-accent lg:text-xs"
            >
              <option value="featured">Featured</option>
              <option value="newest">Newest Arrivals</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
            </select>
          </span>
        </SectionHeading>

        <div dir={dir} className={`flex w-full items-start gap-4 lg:gap-6 xl:gap-8 ${tpl.sidebar === "right" ? "flex-row-reverse" : ""}`}>
          {/* LEFT SIDEBAR — home wala same component */}
          {/* Width home jaisi (SIDEBAR_WIDTH_CLASS) — pehle clamp(12rem,14vw,13rem) ≈ 208px + overflow-hidden se design toot-ta tha */}
          <div className={`sticky top-[7.25rem] hidden ${SIDEBAR_WIDTH_CLASS} shrink-0 self-start ${desktopSidebar ? "lg:block" : ""}`}>
            <HomeSidebar
              {...sidebarProps}
              scrollable
              className={`w-full ${(dir === "rtl") !== (tpl.sidebar === "right") ? "rounded-r-none border-r-0" : "rounded-l-none border-l-0"}`}
            />
          </div>

          {/* MAIN COLUMN */}
          <div dir={dir} className="w-full min-w-0 flex-1">
            {/* MOBILE FILTER TRIGGER */}
            <div
              data-sf-part="toolbar"
              className={`mb-4 flex items-center justify-between gap-3 ${
                desktopSidebar ? "lg:hidden" : ""
              }`}
            >
              <button
                type="button"
                onClick={() => setFiltersOpen(true)}
                data-sf-part="secondaryButton"
                className="inline-flex items-center gap-2 rounded-xl border border-user-line bg-user-card px-3.5 py-2 text-[0.75rem] font-bold text-user-fg"
              >
                <SlidersHorizontal size={14} className="text-user-accent" />
                Filters
                {activeFilterCount > 0 || showingViews ? (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-user-accent px-1 text-[0.625rem] font-black text-user-accent-fg">
                    {showingViews && activeFilterCount === 0 ? 1 : activeFilterCount}
                  </span>
                ) : null}
              </button>
              <span data-sf-part="pageText" className="text-[0.6875rem] font-semibold text-user-fg-subtle">
                {showingViews
                  ? showAllCategoriesView
                    ? `${categories.length} categories`
                    : `${deals.length} deals`
                  : `${matchCount} products`}
              </span>
            </div>

            {showAllCategoriesView ? (
              <div ref={topResultsRef} className="scroll-mt-[7.5rem] lg:scroll-mt-[8.5rem]">
                <AllCategoriesResults
                  key={`all-cats-${categories.length}`}
                  tiles={categoryTiles}
                  isLoading={isLoading}
                  onClear={handleClearAll}
                  onSelectCategory={handleSelectCategoryCard}
                />
              </div>
            ) : null}

            {showAllDealsView && !showAllCategoriesView ? (
              <div ref={topResultsRef} className="scroll-mt-[7.5rem] lg:scroll-mt-[8.5rem]">
                <AllDealsResults
                  key={`all-deals-${deals.length}`}
                  deals={deals}
                  isLoading={dealsLoading}
                  onClear={handleClearAll}
                  onSelectDeal={handleSelectDealCard}
                />
              </div>
            ) : null}

            {!showingViews ? (
              <div ref={topResultsRef} className="scroll-mt-[7.5rem] lg:scroll-mt-[8.5rem]">
                <FilterResults
                  key={filtersKey}
                  filters={filters}
                  sortBy={sortBy}
                  categories={categories}
                  brands={brands}
                  deals={dealFacet.length ? dealFacet : deals}
                  onChange={handleFilterChange}
                  onClear={handleClearAll}
                  titleOverride={resultsTitle}
                  cleanMode={!filtersActive}
                  columns={tpl.columns}
                  perPage={tpl.perPage}
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* MOBILE FILTER DRAWER — next/dynamic, sirf kholne par load */}
      {filtersOpen ? (
        <div className={`fixed inset-0 z-[70] ${desktopSidebar ? "lg:hidden" : ""}`}>
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setFiltersOpen(false)}
          />
          <div className="absolute right-0 top-0 h-full w-[88%] max-w-[21.25rem] overflow-y-auto border-l border-user-line bg-user-elevated">
            <div className="flex items-center justify-between border-b border-user-line px-4 py-3">
              <span className="text-sm font-black uppercase tracking-wider text-user-fg">
                Filters
              </span>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                aria-label="Close filters"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-user-fg-muted hover:bg-user-hover"
              >
                <X size={17} />
              </button>
            </div>
            <SidebarDrawer {...sidebarProps} className="rounded-none border-0 bg-transparent" />
          </div>
        </div>
      ) : null}
    </main>
  );
}
