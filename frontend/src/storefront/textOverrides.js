"use client";

/* ==========================================================
   STORE TEXT OVERRIDES — built-in storefront text seller ki marzi ka
   ----------------------------------------------------------
   theme.texts = { "<i18n key>": { "<locale>": "text" } }
   ("Shopping Cart" → "Your bag", sirf us language me jo edit ki).

   StoreTextProvider storefront ke andar useTranslation().t ko wrap karta
   hai: store ka text ho to wahi, warna locales/*.json wala. {param} wali
   strings me bhi params lagte hain.

   Editor preview me har rendered text (bina params) RECORD hota hai —
   Edit mode click par element ka text kis key se aaya, VisualEditor
   isi se pehchanta hai (keysForText). Backend: themeValidator validateTexts.
   ========================================================== */

import { useContext, useMemo } from "react";
import { LanguageContext } from "@/i18n/LanguageProvider";
import { recordRenderedText } from "./textKeys";

const interpolate = (text, params) =>
  params ? text.replace(/\{(\w+)\}/g, (m, p) => (params[p] !== undefined ? params[p] : m)) : text;

export function StoreTextProvider({ texts, record = false, children }) {
  const parent = useContext(LanguageContext);
  const value = useMemo(() => {
    if (!parent) return parent;
    const hasTexts = Boolean(texts && typeof texts === "object" && Object.keys(texts).length);
    if (!hasTexts && !record) return parent;
    const { locale } = parent;
    const t = (key, params) => {
      const own = hasTexts ? texts[key]?.[locale] : null;
      const out = typeof own === "string" && own ? interpolate(own, params) : parent.t(key, params);
      // Params wali strings (counts / names) "static text" nahi — inline edit ke liye record nahi
      if (record && !params && typeof out === "string" && out !== key) recordRenderedText(key, out);
      return out;
    };
    return { ...parent, t };
  }, [parent, texts, record]);
  // Hamesha provider (value badle to bhi tree same → remount nahi)
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
