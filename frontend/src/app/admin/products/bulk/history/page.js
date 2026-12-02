"use client";

import Link from "next/link";
import { ArrowLeft, History } from "lucide-react";
import { useTranslation } from "@/i18n/LanguageProvider";
import BulkImportHistory from "@/components/admin/BulkImportHistory";

export default function BulkImportHistoryPage() {
  const { t: __t } = useTranslation();
  const t = (key, params) => __t(`admin.bulkProducts.${key}`, params);

  return (
    <div className="space-y-4 sm:-mt-2 sm:mb-4">
      <header className="space-y-3">
        <Link
          href="/admin/products"
          className="inline-flex items-center gap-2 text-[12px] text-fg-muted transition hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <ArrowLeft size={14} className="rtl:rotate-180" aria-hidden="true" />
          {t("preview.backToProducts")}
        </Link>
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <History size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold leading-7 tracking-tight text-fg">
              {t("history.title")}
            </h1>
            <p className="mt-0.5 text-[13px] leading-5 text-fg-muted">
              {t("history.description")}
            </p>
          </div>
        </div>
      </header>
      <BulkImportHistory />
    </div>
  );
}
