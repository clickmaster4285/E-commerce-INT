"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Header from "../../components/user/Header";
import Footer from "../../components/user/Footer";
import CartDrawer from "../../components/user/CartDrawer";
import VariantQuickBuyDrawer from "../../components/user/VariantQuickBuyDrawer";
import { CartProvider, useCart } from "../../components/user/CartContext";
import { QuickBuyProvider } from "../../components/user/QuickBuyContext";
import { storeApi } from "@/apis/user/storeApi";
import { Home, ShoppingCart, User, Heart, MessageCircle } from "lucide-react";
import { WishlistProvider, useWishlist } from "@/components/user/WishlistContext";
import { useUserSocketSync } from "../../hooks/user/useUserSocketSync";
import { initThemeFromCookie } from "@/lib/theme";
import { useTranslation } from "@/i18n/LanguageProvider";
import AnnouncementBar from "@/storefront/AnnouncementBar";
import FloatingWhatsApp from "@/storefront/FloatingWhatsApp";
import EditorDrawerOpener from "@/storefront/EditorDrawerOpener";
import StorePopup from "@/storefront/StorePopup";
import SharePreviewBar from "@/storefront/SharePreviewBar";
import MockDataBar from "@/storefront/MockDataBar";
import { useStoreTheme } from "@/storefront/ThemeProvider";
import { useStoreTemplate } from "@/storefront/templates";
import dynamic from "next/dynamic";
import WelcomeRewardModal from "@/components/user/WelcomeRewardModal";

const SupportChatWidget = dynamic(() => import("@/components/chat/SupportChatWidget"), { ssr: false });
// Store editor Edit mode overlay — sirf editor iframe me load hota hai
const VisualEditor = dynamic(() => import("@/storefront/VisualEditor"), { ssr: false });

/* ============ ✅ MOBILE BOTTOM NAV — polished (mobile-only) ============ */
function MobileNav() {
  const pathname = usePathname();
  const { t } = useTranslation();
  const { count } = useCart();
  const { count: wishlistCount } = useWishlist();

  const isActive = (href) => {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  };

  return (
    <nav
      aria-label="Mobile"
      className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-user-elevated/95 backdrop-blur-md border-t border-user-line shadow-[0_-4px_20px_rgba(0,0,0,0.12)]"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="grid grid-cols-5 h-16">
        <Link href="/" className="h-full">
          <NavItem icon={<Home size={20} />} label={t("mobileNav.home")} active={isActive("/")} />
        </Link>

        <Link href="/wishlist" className="h-full">
          <NavItem
            icon={
              <span className="relative">
                <Heart size={20} className={isActive("/wishlist") ? "fill-current" : ""} />
                {wishlistCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-user-danger text-white text-[0.5625rem] font-bold min-w-[0.875rem] h-3.5 px-0.5 rounded-full flex items-center justify-center">
                    {wishlistCount}
                  </span>
                )}
              </span>
            }
            label={t("mobileNav.wishlist")}
            active={isActive("/wishlist")}
          />
        </Link>

        <Link href="/cart" className="h-full">
          <NavItem
            icon={
              <span className="relative">
                <ShoppingCart size={20} />
                {count > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-user-accent text-user-accent-fg text-[0.5625rem] font-bold min-w-[0.875rem] h-3.5 px-0.5 rounded-full flex items-center justify-center">
                    {count}
                  </span>
                )}
              </span>
            }
            label={t("mobileNav.cart")}
            active={isActive("/cart")}
          />
        </Link>

        <button type="button" onClick={() => window.dispatchEvent(new Event("support-chat:open"))} className="h-full w-full">
          <NavItem icon={<MessageCircle size={20} />} label={t("mobileNav.chats")} active={isActive("/chats")} />
        </button>

        <Link href="/account" className="h-full">
          <NavItem icon={<User size={20} />} label={t("mobileNav.account")} active={isActive("/account")} />
        </Link>
      </div>
    </nav>
  );
}

/* ✅ Active tab: top indicator bar + icon scale + accent color */
function NavItem({ icon, label, active }) {
  return (
    <span className="relative flex flex-col items-center justify-center gap-1 w-full h-full">
      {active && (
        <span className="absolute top-0 h-0.5 w-8 rounded-full bg-user-accent" />
      )}
      <span className={`transition-transform duration-200 ${active ? "text-user-accent scale-110" : "text-user-fg-muted"}`}>
        {icon}
      </span>
      <span className={`text-[0.5625rem] font-bold ${active ? "text-user-accent" : "text-user-fg-muted"}`}>
        {label}
      </span>
    </span>
  );
}

export default function UserLayoutClient({ children, initialStore = null }) {
  const { dir, locale } = useTranslation();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  // Store editor: header sticky off → neeche wale sticky bars ka offset user.css adjust karta hai
  const { theme: storeTheme, isPreview } = useStoreTheme();
  const headerSticky = storeTheme?.settings?.header?.sticky !== false;
  // Store template (storefront/templates) — jo slot na de wahan built-in Header / Footer
  const template = useStoreTemplate();
  const StoreHeader = template.slots.Header || Header;
  const StoreFooter = template.slots.Footer || Footer;

  // Session expired / guest 401: switch UI to logged-out state silently.
  // NOTE: setQueryData (not invalidate) to avoid a refetch loop —
  // invalidating would refetch profile, get 401 again, and re-fire the event.
  useEffect(() => {
    const onSessionExpired = () => {
      queryClient.setQueryData(["userProfile"], null);
      queryClient.setQueryData(["wishlist", "ids"], []);
      queryClient.setQueryData(["wishlist", "products"], []);
    };
    window.addEventListener("user-session-expired", onSessionExpired);
    return () => window.removeEventListener("user-session-expired", onSessionExpired);
  }, [queryClient]);

  const { data: profile } = useQuery({
    queryKey: ["userProfile"],
    queryFn: async () => {
      const { userHttp } = await import("@/apis/axiosInstance");
      const res = await userHttp.get("/users/profile");
      return res.data?.user || res.data;
    },
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  const { data: store } = useQuery({
    queryKey: ["storeInfo"],
    queryFn: storeApi.getPublic,
    initialData: initialStore || undefined,
    staleTime: 5 * 60 * 1000,
  });

  // Socket sirf jab live data chahiye (§9.4) — anonymous home pe connect storm nahi
  const socketNeeded = Boolean(profile) ||
    Boolean(pathname?.startsWith("/chats")) ||
    Boolean(pathname?.startsWith("/product")) ||
    Boolean(pathname?.startsWith("/orders")) ||
    Boolean(pathname?.startsWith("/cart")) ||
    Boolean(pathname?.startsWith("/checkout"));
  useUserSocketSync({ enabled: socketNeeded });

  useEffect(() => {
    initThemeFromCookie();
  }, []);

  // ⚠️ document.title yahan set NAHI hota — (user)/layout.js ka generateMetadata
  // store SEO title + template deta hai (custom pages ka apna title overwrite na ho)
  void store;

  const hideFooter =
    pathname === "/cart" || pathname?.startsWith("/cart/") ||
    pathname === "/checkout" || pathname?.startsWith("/checkout/") ||
    pathname === "/orders" || pathname?.startsWith("/orders/") || pathname === "/chats";

  return (
    <WishlistProvider>
      <CartProvider>
        <QuickBuyProvider>
        <div
          id="user-theme"
          data-template={template.id}
          data-header-sticky={headerSticky ? "true" : "false"}
          dir={dir}
          lang={locale}
          className="user-theme min-h-screen w-full min-w-0 flex flex-col overflow-x-clip bg-user-page text-user-fg"
        >
          <MockDataBar />
          <SharePreviewBar />
          {/* data-sf-anchor → store editor Edit mode element styles (storefront/elementStyles.js) */}
          <div data-sf-anchor="announcement" className="contents">
            <AnnouncementBar />
          </div>
          <div data-sf-anchor="header" className="contents">
            <StoreHeader />
          </div>
          <main data-sf-anchor="main" className="w-full min-w-0">{children}</main>
          {!hideFooter && (
            <div data-sf-anchor="footer" className="contents">
              <StoreFooter />
            </div>
          )}
          {isPreview ? <VisualEditor /> : null}
          {/* Editor me Popups (Cart drawer / Options popup) chuna → preview me khud khule */}
          {isPreview ? <EditorDrawerOpener /> : null}
          {/* Drawers bhi Edit mode me editable (anchor ke bina select hi nahi hote the) */}
          <div data-sf-anchor="cart" className="contents">
            <CartDrawer />
          </div>
          <div data-sf-anchor="quickbuy" className="contents">
            <VariantQuickBuyDrawer />
          </div>
          <SupportChatWidget />
          {/* Fixed widgets bhi Edit mode me select ho sakein (storefront/elementStyles.js GLOBAL_ANCHORS) */}
          <div data-sf-anchor="whatsapp" className="contents">
            <FloatingWhatsApp />
          </div>
          <StorePopup />
          <div data-sf-anchor="mobilenav" className="contents">
            <MobileNav />
          </div>
          <WelcomeRewardModal />
        </div>
        </QuickBuyProvider>
      </CartProvider>
    </WishlistProvider>
  );
}
