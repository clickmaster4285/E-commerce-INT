"use client";

/* ==========================================================
   STORE EDITOR PREVIEW — popups (Cart drawer / Options popup) ko khud kholo
   Editor me "Popups › Cart drawer" ya "Options popup" (ya unka koi hissa)
   chuna → preview me wahi drawer khulta hai taake dikhe kya badal raha hai.
   Selection hata to jo HUMNE khola tha wahi band (user ka khola nahi).
   Sirf ?preview iframe me mount (UserLayoutClient) — asli store par kabhi nahi.
   ========================================================== */

import { useEffect, useRef } from "react";
import { useStoreTheme } from "./ThemeProvider";
import { useCart } from "@/components/user/CartContext";
import { useQuickBuy } from "@/components/user/QuickBuyContext";
import { productApi } from "@/apis/user/productApi";
import { MOCK_PRODUCTS } from "./mock/catalog";

const anchorOf = (key) => (typeof key === "string" ? key.split("~")[1] || null : null);
const hasOptions = (p) => Array.isArray(p?.variants) && p.variants.length > 1;

/** Options popup ke liye ek asli kai-variant product: page ke product links se (cards me variants nahi aate),
    na mile to sample catalog ka product */
async function findSample() {
  const ids = [];
  for (const a of document.querySelectorAll('a[href^="/product/"]')) {
    const id = a.getAttribute("href").split("/")[2]?.split(/[?#]/)[0];
    if (id && !ids.includes(id)) ids.push(id);
    if (ids.length >= 6) break;
  }
  for (const id of ids) {
    try {
      const full = await productApi.getById(id);
      if (hasOptions(full)) return full;
    } catch {
      // agla try karo
    }
  }
  return MOCK_PRODUCTS.find(hasOptions) || MOCK_PRODUCTS[0] || null;
}

export default function EditorDrawerOpener() {
  const { selectedElementKey } = useStoreTheme();
  const { isCartOpen, setIsCartOpen } = useCart() || {};
  const quick = useQuickBuy();
  const openedCart = useRef(false);
  const openedQuick = useRef(false);
  const sample = useRef(null);
  const anchor = anchorOf(selectedElementKey);

  // Cart drawer
  useEffect(() => {
    if (!setIsCartOpen) return;
    if (anchor === "a:cart" && !isCartOpen) {
      openedCart.current = true;
      setIsCartOpen(true);
    } else if (anchor !== "a:cart" && openedCart.current) {
      openedCart.current = false;
      setIsCartOpen(false);
    }
  }, [anchor, isCartOpen, setIsCartOpen]);

  // Options popup
  const quickOpen = Boolean(quick?.open);
  const openQuickBuy = quick?.openQuickBuy;
  const closeQuickBuy = quick?.closeQuickBuy;
  useEffect(() => {
    if (!openQuickBuy) return;
    if (anchor === "a:quickbuy" && !quickOpen) {
      let cancelled = false;
      (async () => {
        if (!sample.current) sample.current = await findSample();
        if (cancelled || !sample.current) return;
        openedQuick.current = true;
        openQuickBuy(sample.current);
      })();
      return () => {
        cancelled = true;
      };
    }
    if (anchor !== "a:quickbuy" && openedQuick.current) {
      openedQuick.current = false;
      closeQuickBuy?.();
    }
  }, [anchor, quickOpen, openQuickBuy, closeQuickBuy]);

  return null;
}
