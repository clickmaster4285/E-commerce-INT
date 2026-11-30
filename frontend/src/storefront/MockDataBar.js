"use client";

/* ==========================================================
   MOCK DATA BAR — store editor "Load mock data" preview ke top par
   saaf notice: ye sab sample data hai, orders asal me nahi bante.
   storefront/mock/mode.js
   ========================================================== */

import { useSyncExternalStore } from "react";
import { FlaskConical } from "lucide-react";
import { isMockMode } from "./mock/mode";
import { useTranslation } from "@/i18n/LanguageProvider";

const noopSubscribe = () => () => {};

export default function MockDataBar() {
  const { t } = useTranslation();
  // Server par false (hydration same), client par iframe + flag se
  const mock = useSyncExternalStore(noopSubscribe, isMockMode, () => false);
  if (!mock) return null;
  return (
    <div role="status" className="relative z-[52] flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 bg-user-warning px-4 py-1.5 text-center text-xs font-bold text-black">
      <FlaskConical size={14} aria-hidden="true" />
      <span>{t("storefront.mockData.banner")}</span>
      <span className="font-medium opacity-90">{t("storefront.mockData.hint")}</span>
    </div>
  );
}
