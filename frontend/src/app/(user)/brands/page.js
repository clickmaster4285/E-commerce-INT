"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Search } from "lucide-react";
import FallbackImage from "@/components/common/FallbackImage";
import { brandApi } from "@/apis/user/brandApi";
import { smartImageLoader } from "@/utils/smartImageLoader";
import { imageUrl, idOf } from "@/utils/homeCatalog";
import { useTranslation } from "@/i18n/LanguageProvider";
import { useLocalized } from "@/i18n/localize";

export default function BrandsPage() {
  const { t, dir } = useTranslation();
  const { fieldOf } = useLocalized();
  const [search, setSearch] = useState("");
  const { data: brands = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["brands"],
    queryFn: brandApi.getAll,
    staleTime: 5 * 60 * 1000,
  });

  const filteredBrands = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return brands;
    return brands.filter((brand) =>
      String(fieldOf(brand, "name") || brand.name || "").toLocaleLowerCase().includes(term)
    );
  }, [brands, fieldOf, search]);

  return (
    <main dir={dir} className="min-h-[60vh] px-3 py-6 text-user-fg sm:px-5 lg:px-6 lg:py-10">
      <div className="user-shell mx-auto">
        <nav data-sf-part="breadcrumb" className="mb-5 flex items-center gap-1.5 text-xs text-user-fg-muted" aria-label="Breadcrumb">
          <Link href="/" className="transition hover:text-user-accent">{t("mobileNav.home")}</Link>
          <ChevronRight size={13} className={dir === "rtl" ? "rotate-180" : ""} />
          <span aria-current="page" className="text-user-fg">{t("admin.brands.page.title")}</span>
        </nav>

        <header className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 data-sf-part="pageTitle" className="text-2xl font-bold tracking-tight sm:text-3xl">{t("admin.brands.page.title")}</h1>
            <p data-sf-part="pageText" className="mt-1 text-sm text-user-fg-muted">{t("header.topBrands")}</p>
          </div>
          <label className="relative block w-full sm:w-72">
            <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-user-fg-muted" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("admin.brands.page.searchPlaceholder")}
              aria-label={t("admin.brands.page.searchPlaceholder")}
              data-sf-part="input"
              className="h-11 w-full rounded-xl border border-user-line bg-user-card ps-9 pe-3 text-sm outline-none transition focus:border-user-accent"
            />
          </label>
        </header>

        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 10 }, (_, index) => <div key={index} className="h-44 animate-pulse rounded-2xl border border-user-line bg-user-card" />)}
          </div>
        ) : isError ? (
          <div data-sf-part="emptyState" className="rounded-2xl border border-user-line bg-user-card px-5 py-12 text-center">
            <p data-sf-part="pageText" className="text-sm text-user-fg-muted">{t("admin.brands.ui.loadFailed")}</p>
            <button type="button" onClick={() => refetch()} data-sf-part="link" className="mt-3 text-sm font-semibold text-user-accent hover:underline">{t("common.retry")}</button>
          </div>
        ) : filteredBrands.length ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            {filteredBrands.map((brand) => {
              const brandId = idOf(brand._id);
              const name = fieldOf(brand, "name") || brand.name || "";
              return (
                <Link
                  key={brandId}
                  href={`/brand/${brandId}`}
                  title={name}
                  data-sf-part="panel"
                  className="group flex min-h-44 flex-col items-center justify-center gap-3 rounded-2xl border border-user-line bg-user-card p-4 text-center transition hover:-translate-y-0.5 hover:border-user-accent-soft hover:shadow-[var(--user-shadow-sm)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-user-accent"
                >
                  <span data-sf-part="image" className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border border-user-line bg-user-hover p-3">
                    <FallbackImage nextImage src={imageUrl(brand.logo)} alt={name} fill loader={smartImageLoader} sizes="80px" className="object-contain" />
                  </span>
                  <span data-sf-part="lineName" className="line-clamp-2 text-sm font-semibold text-user-fg transition-colors group-hover:text-user-accent">{name}</span>
                </Link>
              );
            })}
          </div>
        ) : (
          <div data-sf-part="emptyState" className="rounded-2xl border border-dashed border-user-line bg-user-card px-5 py-14 text-center text-sm text-user-fg-muted">
            {search ? t("admin.brands.ui.noMatch") : t("admin.brands.page.noBrands")}
          </div>
        )}
      </div>
    </main>
  );
}
