"use client";

import FallbackImage from "@/components/common/FallbackImage";
import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";

import { smartImageLoader } from "@/utils/smartImageLoader";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCart } from "./CartContext";
import { useWishlist } from "./WishlistContext";
import { userHttp } from "@/apis/axiosInstance";
import { loyaltyApi } from "@/apis/user/loyaltyApi";
import { categoryApi } from "@/apis/user/categoryApi";
import { brandApi } from "@/apis/user/brandApi";
import { productApi } from "@/apis/user/productApi";
import { storeApi } from "@/apis/user/storeApi";
import Cookies from "js-cookie";
import LoginModal from "./LoginModal";
import LanguageSwitcher from "./LanguageSwitcher";
import PointsBadge from "./PointsBadge";
import { useTranslation } from "@/i18n/LanguageProvider";
import { clearSensitiveClientStorage } from "@/lib/clientStorage";
import { useStoreTheme } from "@/storefront/ThemeProvider";
import { useLocalized } from "@/i18n/localize";
import { HEADER_ITEMS, HEADER_ZONES, resolveHeaderLayout, zoneOf } from "@/storefront/headerLayout";

import {
  Menu,
  Search,
  User,
  ShoppingCart,
  X,
  LogOut,
  ChevronDown,
  ChevronRight,
  Smartphone,
  Laptop,
  Watch,
  Headphones,
  Camera,
  Percent,
  FolderOpen,
  Tv,
  Gamepad2,
  ShoppingBag,
  Shirt,
  Store,
  Sun,
  Moon,
  Heart,
  Package,
  Settings,
  MessageCircle,
  Gift,
} from "lucide-react";

const API_ORIGIN = process.env.NEXT_PUBLIC_SERVERURL?.replace(/\/api\/?$/, "");

const getImageUrl = (url) => {
  if (!url) return "";
  if (url.startsWith("http") || url.startsWith("blob:")) return url;
  return `${API_ORIGIN}${url.startsWith("/") ? url : `/${url}`}`;
};

const getIcon = (name) => {
  if (!name) return <FolderOpen size={17} />;
  const n = name.toLowerCase();
  if (n.includes("mobile") || n.includes("phone"))
    return <Smartphone size={17} />;
  if (n.includes("laptop") || n.includes("computer"))
    return <Laptop size={17} />;
  if (n.includes("watch")) return <Watch size={17} />;
  if (n.includes("headphone") || n.includes("earbud") || n.includes("audio"))
    return <Headphones size={17} />;
  if (n.includes("camera") || n.includes("photo")) return <Camera size={17} />;
  if (n.includes("deal") || n.includes("discount") || n.includes("offer"))
    return <Percent size={17} />;
  if (n.includes("tv") || n.includes("monitor")) return <Tv size={17} />;
  if (n.includes("game")) return <Gamepad2 size={17} />;
  if (n.includes("cloth") || n.includes("fashion")) return <Shirt size={17} />;
  if (n.includes("accessor")) return <ShoppingBag size={17} />;
  return <FolderOpen size={17} />;
};

function SearchBox({ value, onChange, onSubmit, results = [], onPick, placeholder = "", part = false }) {
  const ref = useRef(null);
  const { t } = useTranslation();
  const { productNameOf, fieldOf } = useLocalized();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const show = open && value.trim().length > 0 && results.length > 0;

  const submit = () => {
    setOpen(false);
    onSubmit();
  };

  const pick = (p) => {
    setOpen(false);
    onPick(p);
  };

  return (
    // Border / text root par: store editor "Search" part (width, height, outline, text size) ek hi element par lagta hai
    <div
      ref={ref}
      data-sf-part={part ? "search" : undefined}
      className="storefront-popover relative flex h-10 w-full items-center rounded-md border border-user-line bg-user-input text-[0.8125rem] text-user-fg transition-colors focus-within:border-user-accent"
    >
      <input
        value={value}
        aria-label={t("header.searchProducts")}
        onChange={(e) => {
          onChange(e);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
        }}
        placeholder={placeholder || t("header.searchPlaceholder")}
        className="h-full w-full rounded-md border-0 bg-transparent pl-4 pr-14 font-normal text-inherit outline-none [font-size:inherit] placeholder:text-user-fg-subtle focus:ring-0"
      />
      <button
        onClick={submit}
        aria-label={t("common.search")}
        className="absolute right-0 flex h-full w-11 items-center justify-center rounded-r-md border-l border-user-line bg-user-accent/10 text-user-accent transition-colors hover:bg-user-accent hover:text-user-accent-fg"
      >
        <Search size={14} strokeWidth={1.7} />
      </button>

      {show && (
        <div className="absolute top-full left-0 right-0 mt-2 z-50 rounded-xl border border-user-line bg-user-card shadow-2xl overflow-hidden">
          <div className="max-h-80 overflow-y-auto">
            {results.map((p) => {
              const img =
                p.variants?.[0]?.images?.[0]?.img_url ||
                p.image ||
                p.images?.[0]?.img_url ||
                "";
              const price = Number(
                p.variants?.[0]?.selling_price ||
                  p.price ||
                  p.selling_price ||
                  0,
              );
              return (
                <button
                  key={p._id || p.id}
                  onClick={() => pick(p)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-user-hover transition text-left"
                >
                  <FallbackImage nextImage
                    src={getImageUrl(img)}
                    alt={productNameOf(p)}
                    width={40}
                    height={40}
                    loader={smartImageLoader}
                    className="rounded-lg object-cover border border-user-line shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="truncate text-sm font-medium text-user-fg">
                      {productNameOf(p)}
                    </p>
                    <p className="text-[0.6875rem] text-user-fg-muted capitalize truncate">
                      {fieldOf(p.brand_id, "name") || p.brand || ""}
                    </p>
                  </div>
                  <span className="whitespace-nowrap text-sm font-medium text-user-accent">
                    Rs. {price.toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function Avatar({ user, sizeClass = "w-9 h-9", textClass = "text-sm" }) {
  const [failed, setFailed] = useState(false);
  const url = user?.avatar || user?.picture || null;
  const letter = (user?.name || user?.email || "U").charAt(0).toUpperCase();

  if (!url || failed) {
    return (
      <div
        className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full border border-user-line bg-user-hover font-medium text-user-fg ${textClass}`}
      >
        {letter}
      </div>
    );
  }

  return (
    <FallbackImage
      src={url}
      alt={user?.name || "User"}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} shrink-0 rounded-full border border-user-line object-cover`}
    />
  );
}

function StoreLogo({ store, sizeClass = "w-8 h-8 lg:w-9 lg:h-9", letter: customLetter = "", inheritColor = false }) {
  const [failed, setFailed] = useState(false);
  const logoUrl = store?.logo?.img_url
    ? store.logo.img_url.startsWith("http")
      ? store.logo.img_url
      : `${API_ORIGIN}/${store.logo.img_url}`
    : null;
  // Seller ka letter (header settings) ya store name ka pehla letter
  const letter = customLetter.trim().slice(0, 3) || (store?.store_name || "S").charAt(0).toUpperCase();

  if (!logoUrl || failed) {
    return (
      <span
        className={`${sizeClass} flex items-center justify-center rounded-lg border border-user-line bg-user-hover text-sm font-medium ${inheritColor ? "text-inherit" : "text-user-fg"}`}
      >
        {letter}
      </span>
    );
  }

  return (
    <FallbackImage
      src={logoUrl}
      alt={store?.store_name || "Store"}
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-lg object-cover`}
    />
  );
}

// Store editor Theme → Header (default = purana header)
const LOGO_SIZES = {
  small: "w-7 h-7 lg:w-8 lg:h-8",
  default: "w-8 h-8 lg:w-9 lg:h-9",
  large: "w-10 h-10 lg:w-12 lg:h-12",
};

// Store editor preview me login na ho to Profile menu isi namoona user se dikhta hai
const PREVIEW_USER = { name: "Customer name", email: "customer@example.com" };

export default function Header() {
  const router = useRouter();
  // ⚠️ "theme" yahan light/dark state hai — store theme alag naam se
  const { theme: storeTheme, isPreview, selectedElementKey } = useStoreTheme();
  // Store editor preview: "Profile menu" / "Menu sidebar" chuna → khud khule (asli store par kabhi nahi)
  const editorAnchor = isPreview ? String(selectedElementKey || "").split("~")[1] : null;
  const editorProfile = editorAnchor === "a:profilemenu";
  const editorSidebar = editorAnchor === "a:sidebar";
  const headerCfg = storeTheme?.settings?.header;
  const isSticky = headerCfg?.sticky !== false;
  const logoSizeClass = LOGO_SIZES[headerCfg?.logoSize] || LOGO_SIZES.default;
  // Header items (store editor): kaun sa item kis taraf / chhupa — storefront/headerLayout.js
  const layout = useMemo(() => resolveHeaderLayout(headerCfg), [headerCfg]);
  const showSearch = Boolean(zoneOf(layout, "search"));
  // Search beech me = desktop par poori bar; baaki jagah icon (row neeche khulti hai)
  const searchBar = layout.center.includes("search");
  const { t, dir, locale } = useTranslation();
  const { fieldOf } = useLocalized();
  const [open, setOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const sidebarOpen = open || editorSidebar;
  const [loginOpen, setLoginOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [theme, setTheme] = useState("light");
  const [isMobile, setIsMobile] = useState(false);
  const [coinBoost, setCoinBoost] = useState(false);
  const [coinDelta, setCoinDelta] = useState(null);
  const coinTimersRef = useRef([]);
  const { count, setIsCartOpen } = useCart();
  const { count: wishlistCount } = useWishlist();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (open || profileOpen || loginOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [open, profileOpen, loginOpen]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const saved = Cookies.get("user-theme") === "dark" ? "dark" : "light";
    // microtask: cookie hydrate, effect body me sync setState nahi
    queueMicrotask(() => setTheme(saved));
    document.documentElement.classList.toggle("user-dark", saved === "dark");
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    queueMicrotask(() => setIsMobile(mq.matches));
    const onChange = (e) => setIsMobile(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    Cookies.set("user-theme", next, {
      expires: 365,
      path: "/",
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
    });
    document.documentElement.classList.toggle("user-dark", next === "dark");
  };

  const { data: user = null } = useQuery({
    queryKey: ["userProfile"],
    queryFn: async () => {
      const res = await userHttp.get("/users/profile");
      return res.data?.user || res.data;
    },
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  // Loyalty balance for the header coin indicator (checkout redemption refreshes this key).
  const { data: rewardsInfo, isLoading: coinsLoading } = useQuery({
    queryKey: ["myRewards", "header"],
    queryFn: () => loyaltyApi.me({ limit: 1 }),
    enabled: Boolean(user),
    retry: false,
    staleTime: 60 * 1000,
  });
  // Rewards program admin se off ho to header me badge/entry bilkul na dikhe.
  const rewardsEnabled = Boolean(rewardsInfo?.program?.enabled);
  const coinBalance = rewardsEnabled ? Number(rewardsInfo?.account?.balance) || 0 : null;

  // Reward modal ke coins yahan pahunchte hain; badge khud count-up aur chip sambhalta hai.
  useEffect(() => {
    const onCoinsIncoming = (event) => {
      const points = Math.max(0, Number(event.detail?.points) || 0);
      if (!points) return;

      coinTimersRef.current.forEach(clearTimeout);
      coinTimersRef.current = [];
      setCoinDelta(points);
      setCoinBoost(true);
      coinTimersRef.current.push(window.setTimeout(() => setCoinBoost(false), 1400));
      coinTimersRef.current.push(window.setTimeout(() => setCoinDelta(null), 1900));
    };

    window.addEventListener("loyalty:coins-incoming", onCoinsIncoming);
    return () => {
      window.removeEventListener("loyalty:coins-incoming", onCoinsIncoming);
      coinTimersRef.current.forEach(clearTimeout);
    };
  }, []);

  const { data: store = null } = useQuery({
    queryKey: ["storeInfo"],
    queryFn: storeApi.getPublic,
    staleTime: 5 * 60 * 1000,
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: categoryApi.getAll,
    staleTime: 5 * 60 * 1000,
  });

  const { data: brands = [] } = useQuery({
    queryKey: ["brands"],
    queryFn: brandApi.getAll,
    staleTime: 5 * 60 * 1000,
  });

  // ✅ Counts server facets se (direct counts) — full catalog nahi.
  // Key ["shopFacets","global"] home page ke saath shared (ek hi request).
  const { data: countFacets = null } = useQuery({
    queryKey: ["shopFacets", "global"],
    queryFn: () => productApi.getFacets({}),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const topCategories = useMemo(() => {
    const counts = {};
    (countFacets?.categoryDirect || []).forEach((c) => {
      counts[String(c._id)] = c.count || 0;
    });
    return categories
      .map((c) => ({ ...c, count: counts[c._id] || 0 }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [categories, countFacets]);

  const brandCounts = useMemo(() => {
    const counts = {};
    (countFacets?.brands || []).forEach((b) => {
      counts[String(b._id)] = b.count || 0;
    });
    return counts;
  }, [countFacets]);

  const topBrands = useMemo(() => {
    return [...brands]
      .sort((a, b) => (brandCounts[b._id] || 0) - (brandCounts[a._id] || 0))
      .slice(0, 5);
  }, [brands, brandCounts]);

  // ✅ Search suggestions — server (?search=, 8 tak, 400ms debounce)
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 400);
    return () => clearTimeout(t);
  }, [searchTerm]);

  const { data: searchData } = useQuery({
    queryKey: ["headerSearch", "tiles", debouncedSearch],
    queryFn: () =>
      productApi.getTiles({ page: 1, limit: 8, search: debouncedSearch }),
    enabled: debouncedSearch.length >= 2,
    staleTime: 60 * 1000,
    retry: 1,
    placeholderData: (previousData) => previousData,
  });
  const searchResults = useMemo(
    () => (debouncedSearch.length >= 2 ? searchData?.products || [] : []),
    [debouncedSearch, searchData],
  );

  const handlePick = (p) => {
    setSearchTerm("");
    setMobileSearchOpen(false);
    router.push(`/product/${p._id || p.id}`);
  };

  const handleLogout = async () => {
    try {
      await userHttp.post("/users/logout");
    } catch {}
    clearSensitiveClientStorage("user");
    queryClient.removeQueries({ queryKey: ["userProfile"] });
    setProfileOpen(false);
    setOpen(false);
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- hard redirect: full reload se auth state/cookies reset
    window.location.href = "/";
  };

  // ✅ Enter/Search button → search results page
  const handleSearch = () => {
    const q = searchTerm.trim();
    if (!q) return;
    setSearchTerm("");
    setMobileSearchOpen(false);
    router.push(`/search?q=${encodeURIComponent(q)}`);
  };

  const getLogoUrl = (logo) => {
    const raw = typeof logo === "string" ? logo : logo?.img_url;
    if (!raw) return null;
    if (raw.startsWith("http")) return raw;
    const path = raw.startsWith("/") ? raw : `/${raw}`;
    return `${API_ORIGIN}${path}`;
  };

  const storeName = store?.store_name || "";
  const n = (v) => Number(v || 0).toLocaleString(locale);
  const showCoins = Boolean(user) && rewardsEnabled && coinBalance !== null;

  const iconBtn =
    "relative flex h-9 w-9 items-center justify-center rounded-xl text-user-fg-secondary transition-colors hover:bg-user-hover hover:text-user-fg active:scale-[0.96] lg:h-10 lg:w-10";

  const searchIcon = (
    <button
      onClick={() => setMobileSearchOpen((v) => !v)}
      aria-label={mobileSearchOpen ? t("header.closeSearch") : t("header.openSearch")}
      data-sf-part="search"
      className={iconBtn}
    >
      {mobileSearchOpen ? <X size={18} strokeWidth={1.7} /> : <Search size={18} strokeWidth={1.7} />}
    </button>
  );

  // Header ka ek item (zone ke hisaab se — search beech me bar hai, baaki jagah icon)
  const renderItem = (id, zone) => {
    switch (id) {
      case "menu":
        return (
          <button
            onClick={() => setOpen(true)}
            aria-label={t("header.openMenu")}
            data-sf-part="menu"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-user-fg-secondary transition-colors hover:bg-user-hover hover:text-user-fg active:scale-[0.96] lg:h-10 lg:w-10"
          >
            <Menu size={19} strokeWidth={1.7} />
          </button>
        );
      case "logo":
        return (
          <Link href="/" aria-label={storeName || "Home"} data-sf-part="logo" className="flex items-center text-user-fg">
            <StoreLogo store={store} sizeClass={logoSizeClass} letter={headerCfg?.logoLetter || ""} inheritColor />
          </Link>
        );
      case "storeName":
        return (
          <Link
            href="/"
            data-sf-part="storeName"
            className="max-w-[10rem] truncate text-base font-semibold tracking-tight text-user-fg lg:max-w-[14rem] lg:text-lg"
          >
            {storeName}
          </Link>
        );
      case "search":
        return zone === "center" ? (
          <div className="flex w-full justify-center">
            <SearchBox
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onSubmit={handleSearch}
              results={searchResults}
              onPick={handlePick}
              placeholder={headerCfg?.searchPlaceholder || ""}
              part
            />
          </div>
        ) : (
          searchIcon
        );
      case "language":
        return <LanguageSwitcher triggerProps={{ "data-sf-part": "language" }} />;
      case "themeToggle":
        return (
          <button
            onClick={toggleTheme}
            data-sf-part="themeToggle"
            title={theme === "dark" ? t("header.lightMode") : t("header.darkMode")}
            aria-label={t("header.toggleTheme")}
            className={iconBtn}
          >
            {theme === "dark" ? <Sun size={17} strokeWidth={1.7} /> : <Moon size={17} strokeWidth={1.7} />}
          </button>
        );
      case "wishlist":
        return (
          <Link href="/wishlist" title={t("header.myWishlist")} aria-label={t("header.myWishlist")} data-sf-part="wishlist" className={iconBtn}>
            <Heart size={18} strokeWidth={1.7} />
            {wishlistCount > 0 && (
              <span
                key={wishlistCount}
                className="absolute right-0.5 top-0.5 flex h-[0.9375rem] min-w-[0.9375rem] items-center justify-center rounded-full border-2 border-user-elevated bg-user-danger px-1 text-[0.5625rem] font-medium text-white"
                style={{ animation: "badgePop .25s ease-out" }}
              >
                {wishlistCount}
              </span>
            )}
          </Link>
        );
      case "cart":
        return (
          <button
            onClick={() => (isMobile ? router.push("/cart") : setIsCartOpen(true))}
            data-sf-part="cart"
            title={t("header.cart")}
            aria-label={t("header.openCart", { count })}
            className={iconBtn}
          >
            <ShoppingCart size={18} strokeWidth={1.7} />
            {count > 0 && (
              <span
                key={count}
                className="absolute right-0.5 top-0.5 flex h-[0.9375rem] min-w-[0.9375rem] items-center justify-center rounded-full border-2 border-user-elevated bg-user-accent px-1 text-[0.5625rem] font-medium text-user-accent-fg"
                style={{ animation: "badgePop .25s ease-out" }}
              >
                {count}
              </span>
            )}
          </button>
        );
      case "account": {
        // Editor me login na ho tab bhi Profile menu dikhe (namoona user)
        const menuUser = user || PREVIEW_USER;
        const showMenu = profileOpen || editorProfile;
        const loginButton = (
          <button
            onClick={() => setLoginOpen(true)}
            data-sf-part="account"
            className="storefront-login ml-1 flex h-8 items-center gap-1.5 rounded-xl border border-user-accent/25 bg-user-accent-soft px-2.5 text-xs font-medium text-user-accent transition-colors hover:bg-user-accent/15 active:scale-[0.96] lg:px-3"
          >
            <User size={13} />
            {t("header.login")}
          </button>
        );
        return user || editorProfile ? (
          <div className="relative">
            {user ? (
            <button
              onClick={() => setProfileOpen(!profileOpen)}
              aria-label={t("header.accountMenu")}
              data-sf-part="account"
              className="flex items-center gap-1 rounded-xl p-1 transition-colors hover:bg-user-hover active:scale-[0.96]"
            >
              <Avatar user={user} sizeClass="w-8 h-8 lg:w-9 lg:h-9" textClass="text-xs lg:text-sm" />
              <ChevronDown
                size={12}
                className={`hidden lg:block text-user-fg-muted transition-transform duration-200 ${showMenu ? "rotate-180" : ""}`}
              />
            </button>
            ) : (
              loginButton
            )}

            {showMenu && (
              <>
                {profileOpen ? <div className="fixed inset-0 z-40" onClick={() => setProfileOpen(false)} /> : null}
                <div dir={dir} lang={locale} data-sf-anchor="profilemenu" data-sf-part="panel" className="storefront-popover absolute end-0 top-11 z-50 w-60 rounded-2xl border border-user-line bg-user-card p-2 shadow-lg">
                  <div data-sf-part="top" className="px-3 py-2.5 border-b border-user-line mb-1">
                    <p data-sf-part="name" className="truncate text-sm font-medium text-user-fg">{menuUser.name || menuUser.username}</p>
                    <p data-sf-part="email" className="text-user-fg-muted text-xs truncate">{menuUser.email}</p>
                  </div>
                  <Link
                    href="/account"
                    onClick={() => setProfileOpen(false)}
                    data-sf-part="item"
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-user-fg-secondary hover:bg-user-hover hover:text-user-fg text-sm transition"
                  >
                    <span data-sf-part="itemIcon" className="inline-flex text-user-accent"><User size={16} /></span>
                    {t("header.myAccount")}
                  </Link>
                  <Link
                    href="/orders"
                    onClick={() => setProfileOpen(false)}
                    data-sf-part="item"
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-user-fg-secondary hover:bg-user-hover hover:text-user-fg text-sm transition"
                  >
                    <span data-sf-part="itemIcon" className="inline-flex text-user-accent"><Package size={16} /></span>
                    {t("header.myOrders")}
                  </Link>
                  <div data-sf-part="divider" className="h-px bg-user-line my-1" />
                  <button
                    onClick={handleLogout}
                    data-sf-part="logout"
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-user-danger hover:bg-red-500/10 text-sm transition"
                  >
                    <LogOut size={16} />
                    {t("header.logout")}
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          loginButton
        );
      }
      default:
        return null;
    }
  };

  // Har zone me HAR item ka wrapper (fixed DOM order → editor element styles ke keys nahi badalte);
  // jo item is zone me nahi woh wrapper chhupa. Position = CSS order.
  // Row = 3 columns (left | middle | right) → middle hamesha header ke bilkul beech me
  const ZONE_CLASS = {
    left: "flex min-w-0 items-center justify-self-start gap-1 sm:gap-2",
    center: "flex min-w-0 items-center justify-center gap-2",
    right: "flex min-w-0 items-center justify-self-end gap-0.5 sm:gap-1 lg:gap-1.5",
  };
  // Search bar beech me → beech wala column 42rem tak; warna sirf apne items jitna
  const rowColumns = searchBar ? "minmax(max-content,1fr) minmax(0,42rem) minmax(max-content,1fr)" : "1fr auto 1fr";
  const renderZone = (zone) => {
    const ids = layout[zone];
    // Khali zone bhi render (grid ka column na khiske)
    return (
      <div key={zone} data-sf-label={zone} className={ZONE_CLASS[zone]}>
        {HEADER_ITEMS.map((id) => {
          const at = ids.indexOf(id);
          // Search bar beech me ho to mobile par us ki jagah right me icon
          const mobileSearch = zone === "right" && id === "search" && searchBar;
          const shown = at !== -1 || mobileSearch;
          let cls = "flex items-center";
          if (id === "storeName") cls = "hidden items-center sm:flex"; // mobile par sirf logo (pehle jaisa)
          if (zone === "center" && id === "search") cls = "hidden min-w-0 flex-1 items-center justify-center md:flex";
          if (mobileSearch) cls = "flex items-center md:hidden";
          return (
            <div
              key={id}
              data-sf-header-item={id}
              className={cls}
              hidden={!shown || undefined}
              style={{ order: at === -1 ? HEADER_ITEMS.length : at }}
            >
              {shown ? renderItem(id, zone) : null}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <>
      <style>{`
        @keyframes badgePop { 0% { transform: scale(0.4); } 60% { transform: scale(1.25); } 100% { transform: scale(1); } }
      `}</style>

      {sidebarOpen && (
        <div
          onClick={() => setOpen(false)}
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-40"
        />
      )}

      <header
        className={`storefront-header ${isSticky ? "sticky top-0" : "relative"} z-50 border-b border-user-line transition-shadow duration-300 ${
          scrolled ? "shadow-md" : ""
        }`}
      >
        <div         className="pointer-events-none absolute inset-0 bg-user-elevated/95 backdrop-blur-md" />

        {/* data-sf-part="bar" → store editor Header: left & right gap */}
        <div data-sf-part="bar" className="relative w-full max-w-none px-3.5 sm:px-5 lg:px-7 xl:px-9 2xl:px-12">
          <div className="relative grid h-14 items-center gap-2 sm:gap-3 lg:h-16 lg:gap-4" style={{ gridTemplateColumns: rowColumns }}>
            {HEADER_ZONES.map(renderZone)}
          </div>

          {showSearch && mobileSearchOpen && (
            <div className={`pb-3 ${searchBar ? "md:hidden" : "mx-auto max-w-2xl"}`}>
              <SearchBox
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onSubmit={handleSearch}
                results={searchResults}
                onPick={handlePick}
                placeholder={headerCfg?.searchPlaceholder || ""}
                part
              />
            </div>
          )}
        </div>
      </header>

      <div
        dir={dir}
        lang={locale}
        data-sf-anchor="sidebar"
        data-sf-part="panel"
        className={`fixed top-0 ${dir === "rtl" ? "right-0 left-auto" : "left-0 right-auto"} h-full w-[85%] max-w-[21.25rem] bg-user-elevated z-50 shadow-2xl transition-transform duration-500 ease-out flex flex-col ${
          sidebarOpen ? "translate-x-0" : dir === "rtl" ? "translate-x-full" : "-translate-x-full"
        }`}
        style={{ transformOrigin: dir === "rtl" ? "right center" : "left center" }}
      >
        <style>{`
          @keyframes sidebarSlideIn {
            from { opacity: 0; transform: translateX(-20px); }
            to { opacity: 1; transform: translateX(0); }
          }
          @keyframes sidebarSlideInRtl {
            from { opacity: 0; transform: translateX(20px); }
            to { opacity: 1; transform: translateX(0); }
          }
          .sidebar-item {
            animation: sidebarSlideIn 0.4s ease-out backwards;
          }
          [dir="rtl"] .sidebar-item { animation-name: sidebarSlideInRtl; }
          .sidebar-item:nth-child(1) { animation-delay: 0.05s; }
          .sidebar-item:nth-child(2) { animation-delay: 0.1s; }
          .sidebar-item:nth-child(3) { animation-delay: 0.15s; }
          .sidebar-item:nth-child(4) { animation-delay: 0.2s; }
          .sidebar-item:nth-child(5) { animation-delay: 0.25s; }
        `}</style>

        <div data-sf-part="top" className="px-4 py-2.5 border-b border-user-line shrink-0 bg-gradient-to-br from-user-card to-user-hover">
          <div className="flex items-center justify-between">
            <Link
              href="/"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 group min-w-0"
            >
              <div className="relative shrink-0">
                <StoreLogo store={store} sizeClass="w-8 h-8" />
                <div className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-user-success rounded-full border-2 border-user-elevated" />
              </div>
              <div className="min-w-0">
                <span data-sf-part="storeTitle" className="block truncate text-sm font-medium leading-tight tracking-tight text-user-fg">
                  {storeName}
                </span>
                <span data-sf-part="tagline" className="text-[0.5625rem] font-medium uppercase tracking-wider text-user-fg-muted">
                  {t("header.shopPremium")}
                </span>
              </div>
            </Link>
            <button
              onClick={() => setOpen(false)}
              aria-label={t("header.closeMenu")}
              data-sf-part="close"
              className="w-8 h-8 text-user-fg rounded-full bg-user-card border border-user-line flex items-center justify-center hover:bg-user-danger hover:border-user-danger hover:text-white transition-all duration-300 hover:rotate-90 active:scale-90 shrink-0"
            >
              <X size={14} />
            </button>
          </div>

          {!user && (
            <button
              onClick={() => {
                setOpen(false);
                setLoginOpen(true);
              }}
              data-sf-part="loginButton"
              className="mt-2 flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-user-accent text-xs font-medium text-user-accent-fg transition hover:opacity-90 active:scale-[0.98]"
            >
              <User size={14} />
              {t("header.loginSignUp")}
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain">
          {(user || editorSidebar) && (
            <div className="p-5 border-b border-user-line">
              <div className="grid grid-cols-2 gap-2.5">
                <Link
                  href="/account"
                  onClick={() => setOpen(false)}
                  data-sf-part="tile" className="sidebar-item flex flex-col items-center gap-2 p-3 rounded-xl bg-user-card border border-user-line hover:border-user-accent hover:shadow-lg hover:shadow-user-accent/10 transition-all duration-300 hover:-translate-y-0.5 active:scale-95"
                >
                  <div data-sf-part="tileIcon" className="w-10 h-10 rounded-lg bg-user-accent/10 flex items-center justify-center text-user-accent">
                    <User size={18} />
                  </div>
                  <span data-sf-part="tileLabel" className="text-xs font-medium text-user-fg">
                    {t("header.account")}
                  </span>
                </Link>

                <Link
                  href="/orders"
                  onClick={() => setOpen(false)}
                  data-sf-part="tile" className="sidebar-item flex flex-col items-center gap-2 p-3 rounded-xl bg-user-card border border-user-line hover:border-user-accent hover:shadow-lg hover:shadow-user-accent/10 transition-all duration-300 hover:-translate-y-0.5 active:scale-95"
                >
                  <div data-sf-part="tileIcon" className="w-10 h-10 rounded-lg bg-user-accent/10 flex items-center justify-center text-user-accent">
                    <Package size={18} />
                  </div>
                  <span data-sf-part="tileLabel" className="text-xs font-medium text-user-fg">
                    {t("header.orders")}
                  </span>
                </Link>

                <Link
                  href="/wishlist"
                  onClick={() => setOpen(false)}
                  data-sf-part="tile" className="sidebar-item flex flex-col items-center gap-2 p-3 rounded-xl bg-user-card border border-user-line hover:border-user-accent hover:shadow-lg hover:shadow-user-accent/10 transition-all duration-300 hover:-translate-y-0.5 active:scale-95"
                >
                  <div data-sf-part="tileIcon" className="w-10 h-10 rounded-lg bg-user-accent/10 flex items-center justify-center relative text-user-accent">
                    <Heart size={18} />
                    {wishlistCount > 0 && (
                      <span className="absolute -right-1 -top-1 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-user-danger px-1 text-[0.5625rem] font-medium text-white">
                        {wishlistCount}
                      </span>
                    )}
                  </div>
                  <span data-sf-part="tileLabel" className="text-xs font-medium text-user-fg">
                    {t("header.wishlist")}
                  </span>
                </Link>

                <Link
                  href="/chats"
                  onClick={() => setOpen(false)}
                  data-sf-part="tile" className="sidebar-item flex flex-col items-center gap-2 p-3 rounded-xl bg-user-card border border-user-line hover:border-user-accent hover:shadow-lg hover:shadow-user-accent/10 transition-all duration-300 hover:-translate-y-0.5 active:scale-95"
                >
                  <div data-sf-part="tileIcon" className="w-10 h-10 rounded-lg bg-user-accent/10 flex items-center justify-center text-user-accent">
                    <MessageCircle size={18} />
                  </div>
                  <span data-sf-part="tileLabel" className="text-xs font-medium text-user-fg">
                    {t("header.orderSupport")}
                  </span>
                </Link>

                {rewardsEnabled && (
                  <Link
                    href="/account?tab=rewards"
                    onClick={() => {
                      setOpen(false);
                      window.dispatchEvent(
                        new CustomEvent("account:tab", { detail: "rewards" }),
                      );
                    }}
                    data-sf-part="tile" className="sidebar-item relative flex flex-col items-center gap-2 p-3 rounded-xl bg-user-card border border-user-line hover:border-user-accent hover:shadow-lg hover:shadow-user-accent/10 transition-all duration-300 hover:-translate-y-0.5 active:scale-95"
                  >
                    <div data-sf-part="tileIcon" className="w-10 h-10 rounded-lg bg-user-accent/10 flex items-center justify-center text-user-accent">
                      <Gift size={18} />
                    </div>
                    {coinBalance !== null && (
                      <span className="absolute end-2 top-2 rounded-full bg-user-accent px-1.5 py-0.5 text-[0.625rem] font-medium leading-none text-user-accent-fg">
                        {n(coinBalance)}
                      </span>
                    )}
                    <span data-sf-part="tileLabel" className="text-xs font-medium text-user-fg">
                      {t("header.rewards")}
                    </span>
                  </Link>
                )}

                <Link
                  href="/account?tab=settings"
                  onClick={() => {
                    setOpen(false);
                    window.dispatchEvent(
                      new CustomEvent("account:tab", { detail: "settings" }),
                    );
                  }}
                  data-sf-part="tile" className="sidebar-item flex flex-col items-center gap-2 p-3 rounded-xl bg-user-card border border-user-line hover:border-user-accent hover:shadow-lg hover:shadow-user-accent/10 transition-all duration-300 hover:-translate-y-0.5 active:scale-95"
                >
                  <div data-sf-part="tileIcon" className="w-10 h-10 rounded-lg bg-user-accent/10 flex items-center justify-center text-user-accent">
                    <Settings size={18} />
                  </div>
                  <span data-sf-part="tileLabel" className="text-xs font-medium text-user-fg">
                    {t("header.settings")}
                  </span>
                </Link>
              </div>
            </div>
          )}

          <div className="p-5 border-b border-user-line">
            <div className="flex items-center justify-between mb-4">
              <h3 data-sf-part="heading" className="text-[0.6875rem] font-medium uppercase tracking-[0.16em] text-user-fg">
                {t("header.topCategories")}
              </h3>
            </div>
            <div className="space-y-1">
              {topCategories.map((category, idx) => (
                <Link
                  key={category._id}
                  href={`/filtering-product?category=${category._id}`}
                  onClick={() => setOpen(false)}
                  data-sf-part="item" className="sidebar-item flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-gradient-to-r hover:from-user-accent/10 hover:to-user-accent/5 transition-all duration-300 group active:scale-[0.98]"
                  style={{ animationDelay: `${0.05 * (idx + 1)}s` }}
                >
                  <span data-sf-part="itemIcon" className="w-10 h-10 rounded-lg bg-user-card border border-user-line flex items-center justify-center text-user-accent group-hover:bg-user-accent group-hover:text-user-accent-fg group-hover:shadow-md transition-all duration-300 shrink-0">
                    {getIcon(fieldOf(category, "name"))}
                  </span>
                  <div className="flex-1 min-w-0">
                    <span data-sf-part="itemName" className="block truncate text-sm font-medium capitalize text-user-fg transition-colors group-hover:text-user-accent">
                      {fieldOf(category, "name")}
                    </span>
                    <span data-sf-part="itemMeta" className="text-[0.625rem] text-user-fg-muted">
                      {t("header.productsCount", { count: category.count })}
                    </span>
                  </div>
                  <ChevronRight
                    size={14}
                    className="text-user-fg-subtle group-hover:text-user-accent group-hover:translate-x-1 transition-all shrink-0"
                  />
                </Link>
              ))}
            </div>
          </div>

          <div className="p-5 border-b border-user-line">
            <div className="flex items-center justify-between mb-4">
              <h3 data-sf-part="heading" className="text-[0.6875rem] font-medium uppercase tracking-[0.16em] text-user-fg">
                {t("header.topBrands")}
              </h3>
            </div>
            <div className="space-y-1">
              {topBrands.map((brand, idx) => {
                const logoUrl = getLogoUrl(brand.logo);
                const productCount =
                  brandCounts?.[brand._id] || brand.products?.length || 0;
                return (
                  <Link
                    key={brand._id}
                    href={`/filtering-product?brand=${brand._id}`}
                    onClick={() => setOpen(false)}
                    data-sf-part="item" className="sidebar-item flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-gradient-to-r hover:from-user-accent/10 hover:to-user-accent/5 transition-all duration-300 group active:scale-[0.98]"
                    style={{ animationDelay: `${0.05 * (idx + 1)}s` }}
                  >
                    {logoUrl ? (
                      <span data-sf-part="itemIcon" className="relative w-10 h-10 rounded-full bg-white p-2 shrink-0 shadow-sm group-hover:shadow-md transition-shadow">
                        <FallbackImage nextImage
                          src={logoUrl}
                          alt={fieldOf(brand, "name")}
                          fill
                          loader={smartImageLoader}
                          sizes="40px"
                          className="object-contain"
                        />
                      </span>
                    ) : (
                      <span data-sf-part="itemIcon" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-user-accent text-sm font-medium text-user-accent-fg transition-shadow group-hover:shadow-md">
                        {fieldOf(brand, "name")?.charAt(0).toUpperCase()}
                      </span>
                    )}
                    <div className="flex-1 min-w-0">
                      <span data-sf-part="itemName" className="block truncate text-sm font-medium capitalize text-user-fg transition-colors group-hover:text-user-accent">
                        {fieldOf(brand, "name")}
                      </span>
                      <span data-sf-part="itemMeta" className="text-[0.625rem] text-user-fg-muted">
                        {t("header.productsCount", { count: productCount })}
                      </span>
                    </div>
                    <ChevronRight
                      size={14}
                      className="text-user-fg-subtle group-hover:text-user-accent group-hover:translate-x-1 transition-all shrink-0"
                    />
                  </Link>
                );
              })}
            </div>
          </div>
        </div>

        <div data-sf-part="bottom" className="p-4 border-t border-user-line shrink-0 bg-user-card">
          <p data-sf-part="copyright" className="text-[0.625rem] text-user-fg-subtle text-center">
            © 2026 {storeName}. {t("header.allRightsReserved")}
          </p>
        </div>
      </div>

      <LoginModal isOpen={loginOpen} onClose={() => setLoginOpen(false)} />
    </>
  );
}
