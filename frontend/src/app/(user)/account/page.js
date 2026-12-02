"use client";

import FallbackImage from "@/components/common/FallbackImage";
/* ==========================================================
   ACCOUNT PAGE — "profile workspace" layout
   ----------------------------------------------------------
   Design inspiration: dark SaaS account screen (identity card +
   profile info grid + preference toggles + right rail for
   security & quick stats).

   ⚠️ user.css ko chhua nahi gaya — saara styling maujooda theme
   variables (--user-accent, --user-bg-card, ...) aur Tailwind
   arbitrary values se hui hai.

   ⚠️ Koi hardcoded data nahi — har value API se aati hai:
        GET /users/profile   → name, username, email, phone, dob,
                               avatar, provider,
                               preferences, created_at / updated_at
        GET /orders/my       → orders + status counts
        GET /addresses       → saved addresses
        GET /users/wishlist  → wishlist (WishlistContext ke through)
   ========================================================== */

import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { userHttp } from "@/apis/axiosInstance";
import { addressApi } from "@/apis/user/addressApi";
import { isValidPhone, normalizePhone, PHONE_MAX, PHONE_MIN } from "@/utils/phoneValidator";
import { useWishlist } from "@/components/user/WishlistContext";
import { useTranslation } from "@/i18n/LanguageProvider";
import dynamic from "next/dynamic";
// ✅ country-state-city wala form alag chunk me (home bundle se bahar) — behavior same
const AddressForm = dynamic(() => import("@/components/user/AddressForm"), {
  loading: () => null,
});
import OrdersView from "../orders/page";
import WishlistView from "../wishlist/page";
import MyReviews from "@/components/user/MyReviews";
import RewardsView from "@/components/user/RewardsView";
import ReferralProgramView from "@/components/user/ReferralProgramView";
import AccountPageHeader from "@/components/user/AccountPageHeader";
import { useRewardPrograms } from "@/hooks/user/useRewardPrograms";
import {
  User, Package, Heart, MapPin, Settings, LogOut, Phone, Mail, Calendar,
  Plus, Pencil, Trash2, ShoppingBag, ArrowRight, ArrowLeft, Loader2, X,
  CheckCircle2, Clock, Truck, XCircle, Eye, EyeOff, ShieldCheck, Star, Save, UserRoundPlus,
  ChevronRight, SlidersHorizontal, KeyRound, Globe, Gift,
} from "lucide-react";

/* ============ HELPERS ============ */
/* ✅ Mobile breakpoint — hydration-safe (server par false, phir subscribe) */
const MOBILE_QUERY = "(max-width: 1023px)";
const subscribeMobile = (cb) => {
  const mq = window.matchMedia(MOBILE_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const getMobileSnapshot = () => window.matchMedia(MOBILE_QUERY).matches;
const getMobileServerSnapshot = () => false;
function useIsMobile() {
  return useSyncExternalStore(subscribeMobile, getMobileSnapshot, getMobileServerSnapshot);
}
const fmtDate = (d, opts) => {
  if (!d) return null;
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return null;
  return dt.toLocaleDateString(
    "en-GB",
    opts || { day: "numeric", month: "short", year: "numeric" },
  );
};

/* ✅ Sidebar — sirf ye 5 tabs + Logout (aur kuch nahi) */
const NAV_ITEMS = [
  { id: "profile", label: "My Profile", icon: User },
  { id: "orders", label: "My Orders", icon: Package },
  { id: "reviews", label: "My Reviews", icon: Star },
  { id: "rewards", label: "Rewards", icon: Gift },
  { id: "referrals", label: "Refer a Friend", icon: UserRoundPlus },
  { id: "wishlist", label: "Wishlist", icon: Heart },
  { id: "address", label: "Address", icon: MapPin },
  { id: "settings", label: "Setting", icon: Settings },
];

const TAB_TITLES = {
  profile: "My Profile",
  orders: "My Orders",
  reviews: "My Reviews",
  rewards: "Rewards",
  referrals: "Refer a Friend",
  wishlist: "Wishlist",
  address: "Address",
  settings: "Setting",
};

/* Reviews aur Rewards apna header khud render karte hain (shared component se). */
const TAB_HEADERS = {
  profile: { title: "My Profile", subtitle: "account.header.profile.subtitle" },
  orders: { title: "My Orders", subtitle: "account.header.orders.subtitle" },
  wishlist: { title: "Wishlist", subtitle: "account.header.wishlist.subtitle" },
  address: { title: "Address", subtitle: "account.header.address.subtitle" },
  settings: { title: "Setting", subtitle: "account.header.settings.subtitle" },
};

/* purane URL tabs (overview / addresses) bhi kaam karte rahen */
const TAB_ALIASES = { overview: "profile", addresses: "address" };
const normalizeTab = (t) =>
  !t ? "profile" : TAB_ALIASES[t] || (TAB_TITLES[t] ? t : "profile");

/* ============ SMALL BUILDING BLOCKS ============ */
function Card({ className = "", children, part = "panel" }) {
  return (
    <div
      data-sf-part={part}
      className={`rounded-2xl border border-user-line bg-user-card shadow-sm ${className}`}
    >
      {children}
    </div>
  );
}

function CardHeader({ icon: Icon, title, subtitle, action, tone = "accent" }) {
  return (
    <div data-sf-part="panelHeader" className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 sm:px-5 py-4 border-b border-user-line">
      <div className="flex items-center gap-3 min-w-0">
        {Icon && (
          <span
            data-sf-part="iconBox"
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              tone === "success"
                ? "bg-user-success/10 text-user-success"
                : tone === "danger"
                  ? "bg-user-danger/10 text-user-danger"
                  : "bg-user-accent/10 text-user-accent"
            }`}
          >
            <Icon size={16} />
          </span>
        )}
        <div className="min-w-0">
          <h2 data-sf-part="sectionTitle" className="text-[0.9375rem] font-black text-user-fg truncate">
            {title}
          </h2>
          {subtitle && (
            <p data-sf-part="subtitle" className="text-[0.6875rem] text-user-fg-muted mt-0.5 truncate">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

function MetaRow({ icon: Icon, children }) {
  return (
    <span data-sf-part="pageText" className="flex items-center gap-1.5 min-w-0 text-[0.75rem] text-user-fg-muted">
      {Icon && <Icon size={13} className="text-user-accent shrink-0" />}
      <span className="truncate">{children}</span>
    </span>
  );
}

function StatusPill({ status, size = "md" }) {
  const active = status === "Active";
  return (
    <span
      data-sf-part="statusPill"
      className={`inline-flex items-center gap-1 rounded-full font-medium border ${
        size === "sm" ? "text-[0.5625rem] px-1.5 py-0.5" : "text-[0.625rem] px-2 py-0.5"
      } ${
        active
          ? "text-user-success bg-user-success/10 border-user-success/30"
          : "text-user-danger bg-user-danger/10 border-user-danger/30"
      }`}
    >
      <CheckCircle2 size={size === "sm" ? 9 : 11} /> {status}
    </span>
  );
}

function EmptyBlock({ icon: Icon, title, text, action }) {
  return (
    <div data-sf-part="emptyState" className="text-center py-10 sm:py-12 px-4">
      <div data-sf-part="iconBox" className="w-14 h-14 mx-auto rounded-2xl bg-user-hover flex items-center justify-center mb-3 text-user-fg-subtle">
        <Icon size={24} />
      </div>
      <p data-sf-part="sectionTitle" className="text-sm font-bold text-user-fg mb-1">{title}</p>
      {text && <p data-sf-part="pageText" className="text-xs text-user-fg-muted mb-4">{text}</p>}
      {action}
    </div>
  );
}


/* ============ SIDEBAR (DESKTOP) ============ */
function navItemCls(active) {
  return `w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[0.8125rem] font-medium transition-all duration-200 ${
    active
      ? "bg-user-accent text-user-accent-fg shadow-md"
      : "text-user-fg-secondary hover:bg-user-hover hover:text-user-fg"
  }`;
}

function navBadgeCls(active) {
  return `ml-auto text-[0.625rem] font-semibold px-1.5 py-0.5 rounded-full shrink-0 ${
    active
      ? "bg-user-accent-fg/15 text-user-accent-fg"
      : "bg-user-hover text-user-fg-muted"
  }`;
}

function SidebarNav({ user, status, tab, counts, items, onNavigate, onLogout }) {
  return (
    <div className="space-y-4">
    <Card part="sidebar" className="overflow-hidden rounded-l-none border-l-0">
      {/* identity block */}
      <div data-sf-part="identity" className="relative p-4 border-b border-user-line overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-user-accent/12 via-transparent to-transparent pointer-events-none" />
        <div className="relative flex items-center gap-3">
          <div className="relative shrink-0">
            <FallbackImage data-sf-part="avatar" src={user.avatar} alt={user.name || user.username} className="w-11 h-11 rounded-full object-cover border border-user-line" />
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-user-card ${
                status === "Active" ? "bg-user-success" : "bg-user-danger"
              }`}
            />
          </div>
          <div className="min-w-0">
            <p data-sf-part="userName" className="text-[0.8125rem] font-black text-user-fg truncate capitalize">
              {user.name || user.username}
            </p>
            <p data-sf-part="userEmail" className="text-[0.625rem] text-user-fg-muted truncate">{user.email}</p>
          </div>
        </div>

        <div className="relative mt-3">
          <StatusPill status={status} />
        </div>
      </div>

      {/* nav — sirf 5 tabs + logout */}
      <nav className="p-2 space-y-0.5">
        {items.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          const count = counts?.[item.id] || 0;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              data-sf-part={active ? "navActive" : "navItem"}
              className={navItemCls(active)}
            >
              <Icon size={16} className="shrink-0" />
              <span className="truncate">{item.label}</span>
              {count > 0 && <span data-sf-part="badge" className={navBadgeCls(active)}>{count}</span>}
            </button>
          );
        })}

        <div data-sf-part="divider" className="h-px bg-user-line my-2" />

        <button
          onClick={onLogout}
          data-sf-part="logoutButton"
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[0.8125rem] font-bold text-user-danger hover:bg-user-danger/10 transition-colors duration-200"
        >
          <LogOut size={16} className="shrink-0" /> Logout
        </button>
      </nav>
    </Card>

    {/* PERKS — logout ke neeche sirf 2 (scroll nahi chahiye isliye chhota rakha) */}
    <Card part="sidebar" className="overflow-hidden rounded-l-none border-l-0">
      <div className="space-y-0.5 p-2">
        {[
          { icon: ShieldCheck, title: "Secure Shopping", desc: "100% protected payments" },
          { icon: Truck, title: "Fast Delivery", desc: "Quick dispatch on every order" },
        ].map((perk) => {
          const Icon = perk.icon;
          return (
            <div key={perk.title} data-sf-part="linkRow" className="flex items-center gap-2.5 rounded-xl px-2.5 py-2">
              <span data-sf-part="iconBox" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-user-accent/10 text-user-accent">
                <Icon size={14} />
              </span>
              <span className="min-w-0">
                <span data-sf-part="lineName" className="block truncate text-[0.75rem] font-bold text-user-fg">
                  {perk.title}
                </span>
                <span data-sf-part="pageText" className="block truncate text-[0.625rem] text-user-fg-muted">
                  {perk.desc}
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </Card>
    </div>
  );
}


/* ============ MOBILE MENU ============ */
function MobileMenu({
  user,
  status,
  memberSince,
  stats,
  counts,
  items,
  onNavigate,
  onLogout,
}) {
  return (
    <div className="lg:hidden space-y-3">
      {/* identity */}
      <Card className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-user-accent/12 via-transparent to-transparent pointer-events-none" />
        <div className="absolute -right-6 -bottom-10 opacity-[0.05] pointer-events-none">
          <ShoppingBag size={150} className="text-user-accent" />
        </div>
        <div className="relative p-4 sm:p-5">
          <div className="flex items-center gap-4">
            <FallbackImage data-sf-part="avatar" src={user.avatar} alt={user.name || user.username} className="w-16 h-16 rounded-2xl object-cover border border-user-line shadow-lg shrink-0" />
            <div className="min-w-0 flex-1">
              <h1 data-sf-part="userName" className="text-base font-black text-user-fg capitalize truncate">
                {user.name || user.username}
              </h1>
              <p data-sf-part="userEmail" className="text-[0.6875rem] text-user-fg-muted truncate mt-0.5">
                {user.email}
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <StatusPill status={status} />
                {memberSince && (
                  <span data-sf-part="pageText" className="text-[0.625rem] text-user-fg-subtle">
                    Since {memberSince}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* quick stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4">
            {stats.map((s) => (
              <button
                key={s.label}
                onClick={s.onClick}
                data-sf-part="stat"
                className="rounded-xl border border-user-line bg-user-hover/60 px-3 py-2.5 text-left active:scale-[0.98] transition"
              >
                <span data-sf-part="iconBox" className="inline-flex text-user-accent"><s.icon size={14} /></span>
                <p data-sf-part="statValue" className="text-base font-black text-user-fg mt-1.5">{s.value}</p>
                <p data-sf-part="statLabel" className="text-[0.5625rem] text-user-fg-muted uppercase tracking-wider">
                  {s.label}
                </p>
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* nav list */}
      <Card className="overflow-hidden">
        <div data-sf-part="panelHeader" className="px-4 py-3 border-b border-user-line">
          <p data-sf-part="sectionTitle" className="text-[0.625rem] font-black text-user-fg-muted uppercase tracking-widest">
            Account Menu
          </p>
        </div>
        <nav className="p-2 space-y-0.5">
          {items.map((item) => {
            const Icon = item.icon;
            const count = counts?.[item.id] || 0;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                data-sf-part="navItem"
                className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-[0.8125rem] font-bold text-user-fg-secondary hover:bg-user-hover hover:text-user-fg active:bg-user-hover transition-colors duration-200"
              >
                <span data-sf-part="iconBox" className="w-9 h-9 rounded-lg bg-user-accent/10 text-user-accent flex items-center justify-center shrink-0">
                  <Icon size={16} />
                </span>
                <span className="truncate">{item.label}</span>
                {count > 0 && (
                  <span data-sf-part="badge" className="ml-auto text-[0.625rem] font-black px-1.5 py-0.5 rounded-full bg-user-hover text-user-fg-muted shrink-0">
                    {count}
                  </span>
                )}
                <ChevronRight size={15} className="text-user-fg-subtle shrink-0" />
              </button>
            );
          })}

          <div data-sf-part="divider" className="h-px bg-user-line my-2" />

          <button
            onClick={onLogout}
            data-sf-part="logoutButton"
            className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-[0.8125rem] font-bold text-user-danger hover:bg-user-danger/10 transition-colors duration-200"
          >
            <span className="w-9 h-9 rounded-lg bg-user-danger/10 flex items-center justify-center shrink-0">
              <LogOut size={16} />
            </span>
            Logout
          </button>
        </nav>
      </Card>
    </div>
  );
}


/* ============ MOBILE TOP BAR (back to menu) ============ */
function MobileTopBar({ title, onBack }) {
  return (
    <div data-sf-part="toolbar" className="lg:hidden sticky top-[3.5625rem] z-30 -mx-3 px-3 bg-user-elevated/95 backdrop-blur-md border-b border-user-line mb-4">
      <div className="flex items-center gap-3 h-12">
        <button
          onClick={onBack}
          aria-label="Back to account menu"
          data-sf-part="iconButton"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-user-fg hover:bg-user-hover active:scale-95 transition"
        >
          <ArrowLeft size={18} />
        </button>
        <h1 data-sf-part="pageTitle" className="text-base font-black text-user-fg flex-1 truncate">{title}</h1>
      </div>
    </div>
  );
}

/* ==========================================================
   ACCOUNT PAGE
   ========================================================== */
export default function AccountPage() {
  const { dir, t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { count: wishlistCount } = useWishlist();

  const [tab, setTab] = useState(() => {
    if (typeof window === "undefined") return "profile";
    return normalizeTab(new URLSearchParams(window.location.search).get("tab"));
  });
  const isMobile = useIsMobile();
  const [hadTabInUrl] = useState(
    () =>
      typeof window !== "undefined" &&
      !!new URLSearchParams(window.location.search).get("tab"),
  );
  /* null = auto: mobile par menu, agar URL me tab na bheja gaya ho */
  const [mobileMenu, setMobileMenu] = useState(null);
  const showMobileMenu = mobileMenu === null ? isMobile && !hadTabInUrl : mobileMenu;

  const [editingProfile, setEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [pwForm, setPwForm] = useState({ current: "", next: "", confirm: "" });
  const [showPw, setShowPw] = useState(false);
  const [savingPw, setSavingPw] = useState(false);

  /* New password strength (0-4): length + case mix + digit + symbol */
  const pwStrength = useMemo(() => {
    const value = pwForm.next || "";
    if (!value) return 0;
    let score = 0;
    if (value.length >= 6) score += 1;
    if (value.length >= 10) score += 1;
    if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
    if (/\d/.test(value) && /[^A-Za-z0-9]/.test(value)) score += 1;
    return Math.min(score, 4);
  }, [pwForm.next]);
  const pwStrengthMeta = [
    { label: "", bar: "bg-user-line" },
    { label: "Weak", bar: "bg-red-500" },
    { label: "Fair", bar: "bg-orange-500" },
    { label: "Good", bar: "bg-amber-400" },
    { label: "Strong", bar: "bg-emerald-500" },
  ][pwStrength];

  const [showAddressModal, setShowAddressModal] = useState(false);
  const [editAddress, setEditAddress] = useState(null);
  const [deleteAddressId, setDeleteAddressId] = useState(null);

  /* ---------- URL ↔ tab sync (Header.js ke "account:tab" event ke sath) ---------- */
  useEffect(() => {
    const applyTab = (next) => {
      setTab(normalizeTab(next));
      setEditingProfile(false);
      setProfileForm(null);
    };
    const fromUrl = () => {
      const urlTab = new URLSearchParams(window.location.search).get("tab");
      if (urlTab) applyTab(urlTab);
    };
    const onTab = (e) => {
      if (!e.detail) return;
      applyTab(e.detail);
      setMobileMenu(false);
      const url = new URL(window.location.href);
      url.searchParams.set("tab", normalizeTab(e.detail));
      window.history.pushState({}, "", url);
    };
    fromUrl();
    window.addEventListener("popstate", fromUrl);
    window.addEventListener("account:tab", onTab);
    return () => {
      window.removeEventListener("popstate", fromUrl);
      window.removeEventListener("account:tab", onTab);
    };
  }, []);

  /* ---------- data ---------- */
  const { data: user = null, isLoading: userLoading } = useQuery({
    queryKey: ["userProfile"],
    queryFn: async () => {
      const res = await userHttp.get("/users/profile");
      return res.data?.user || res.data;
    },
    retry: false,
  });

  const { data: orderSummary = { total: 0, active: 0, byStatus: {} } } = useQuery({
    queryKey: ["myOrders", "summary"],
    queryFn: async () => {
      const res = await userHttp.get("/orders/my/summary");
      return res.data?.data || { total: 0, active: 0, byStatus: {} };
    },
    enabled: !!user,
    staleTime: 60 * 1000,
  });

  const { data: addresses = [] } = useQuery({
    queryKey: ["addresses"],
    queryFn: addressApi.getAll,
    enabled: !!user,
  });

  /* ---------- rewards visibility (admin master switch) ---------- */
  const { rewardsEnabled, referralEnabled, isLoading: programsLoading } = useRewardPrograms({
    enabled: Boolean(user),
  });

  const navItems = useMemo(
    () =>
      NAV_ITEMS.filter((item) => {
        if (item.id === "rewards") return rewardsEnabled;
        if (item.id === "referrals") return referralEnabled;
        return true;
      }),
    [rewardsEnabled, referralEnabled],
  );

  // Rewards off ho to chhupi hui tab par na rukein — profile dikhao.
  const tabHidden =
    !programsLoading &&
    ((tab === "rewards" && !rewardsEnabled) ||
      (tab === "referrals" && !referralEnabled));
  const activeTab = tabHidden ? "profile" : tab;

  useEffect(() => {
    if (!tabHidden) return;
    const url = new URL(window.location.href);
    url.searchParams.set("tab", "profile");
    window.history.replaceState({}, "", url);
  }, [tabHidden]);

  if (userLoading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Loader2 className="animate-spin text-user-accent" size={28} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-24 text-center">
        <div className="w-16 h-16 mx-auto rounded-full bg-user-card border border-user-line flex items-center justify-center mb-5">
          <User size={28} className="text-user-accent opacity-60" />
        </div>
        <h1 data-sf-part="pageTitle" className="text-lg font-bold text-user-fg mb-2">Login Required</h1>
        <p data-sf-part="pageText" className="text-sm text-user-fg-muted mb-6">
          Please login to view your account.
        </p>
        <Link
          href="/login?redirect=/account"
          data-sf-part="primaryButton"
          className="inline-block bg-user-accent text-user-accent-fg px-6 py-2.5 rounded-xl text-sm font-bold hover:opacity-90 transition"
        >
          Login to Your Account
        </Link>
      </div>
    );
  }


  /* ---------- derived ---------- */
  const memberSince = fmtDate(user.created_at);
  const accountStatus =
    user.is_deleted || String(user.status || "").toLowerCase() === "inactive"
      ? "Inactive"
      : "Active";
  const activeCount = Number(orderSummary.active) || 0;
  const counts = {
    orders: Number(orderSummary.total) || 0,
    wishlist: wishlistCount,
    address: addresses.length,
  };

  const navigate = (nextTab) => {
    const id = normalizeTab(nextTab);
    setTab(id);
    setMobileMenu(false);
    setEditingProfile(false);
    setProfileForm(null);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", id);
    window.history.pushState({}, "", url);
  };

  const stats = [
    { label: "Total Orders", value: Number(orderSummary.total) || 0, icon: Package, onClick: () => navigate("orders") },
    { label: "Active Orders", value: activeCount, icon: Truck, onClick: () => navigate("orders") },
    { label: "Wishlist", value: wishlistCount, icon: Heart, onClick: () => navigate("wishlist") },
    { label: "Addresses", value: addresses.length, icon: MapPin, onClick: () => navigate("address") },
  ];

  const refreshUser = () => queryClient.invalidateQueries({ queryKey: ["userProfile"] });
  const refreshAddresses = () => queryClient.invalidateQueries({ queryKey: ["addresses"] });

  /* ---------- profile edit ---------- */
  const startEditProfile = () => {
    setProfileForm({
      name: user.name || "",
      username: user.username || "",
      phone: user.phone || "",
      dob: user.dob ? String(user.dob).slice(0, 10) : "",
    });
    setEditingProfile(true);
  };
  const cancelEditProfile = () => {
    setEditingProfile(false);
    setProfileForm(null);
  };
  const setField = (key, value) => setProfileForm((f) => ({ ...(f || {}), [key]: value }));

  const saveDetails = async () => {
    const form = profileForm || {};
    if (!String(form.name || "").trim()) return toast.error("Name is required");
    if (!String(form.username || "").trim()) return toast.error("Username is required");
    if (form.phone && !isValidPhone(String(form.phone)))
      return toast.error(String(form.phone).length < PHONE_MIN ? `Phone number must be at least ${PHONE_MIN} digits` : `Phone number must be at most ${PHONE_MAX} digits`);
    setSavingProfile(true);
    try {
      await userHttp.put("/users/profile", {
        name: String(form.name).trim(),
        username: String(form.username).trim(),
        phone: normalizePhone(form.phone || ""),
        dob: form.dob || "",
      });
      await refreshUser();
      toast.success("Profile updated!");
      setEditingProfile(false);
      setProfileForm(null);
    } catch (e) {
      toast.error(e.response?.data?.message || "Failed to update profile");
    } finally {
      setSavingProfile(false);
    }
  };


  /* ---------- password ---------- */
  const savePassword = async () => {
    if (!pwForm.current) return toast.error("Enter your current password");
    if (pwForm.next.length < 6) return toast.error("New password must be 6+ characters");
    if (pwForm.next !== pwForm.confirm) return toast.error("Passwords do not match");
    setSavingPw(true);
    try {
      await userHttp.post("/users/change-password", {
        currentPassword: pwForm.current,
        newPassword: pwForm.next,
      });
      toast.success("Password changed!");
      setPwForm({ current: "", next: "", confirm: "" });
    } catch (e) {
      toast.error(e.response?.data?.message || "Failed to change password");
    } finally {
      setSavingPw(false);
    }
  };

  /* ---------- logout ---------- */
  const handleLogout = async () => {
    try {
      await userHttp.post("/users/logout");
    } catch {}
    try {
      const { clearSensitiveClientStorage } = await import("@/lib/clientStorage");
      clearSensitiveClientStorage("user");
    } catch { /* ignore */ }
    queryClient.removeQueries({ queryKey: ["userProfile"] });
    queryClient.removeQueries({ queryKey: ["myOrders"] });
    queryClient.removeQueries({ queryKey: ["addresses"] });
    queryClient.removeQueries({ queryKey: ["wishlist"] });
    router.push("/");
  };

  /* ---------- addresses ---------- */
  const setDefaultAddress = async (a) => {
    try {
      await addressApi.update(a._id, { ...a, is_default: true });
      refreshAddresses();
      toast.success("Default address set!");
    } catch {
      toast.error("Failed to set default");
    }
  };
  const removeAddress = async () => {
    try {
      await addressApi.remove(deleteAddressId);
      refreshAddresses();
      toast.success("Address deleted!");
      setDeleteAddressId(null);
    } catch {
      toast.error("Failed to delete address");
      setDeleteAddressId(null);
    }
  };

  /* ---------- shared class strings ---------- */
  const inputCls =
    "w-full h-11 px-3 rounded-xl text-sm outline-none transition bg-user-input border border-user-line text-user-fg placeholder:text-user-fg-subtle focus:ring-2 focus:ring-user-accent/30 focus:border-user-accent";
  const fieldCls = (editable) =>
    `${inputCls} ${
      editable ? "" : "cursor-default opacity-80 focus:ring-0 focus:border-user-line"
    }`;
  const labelCls =
    "block text-[0.6875rem] font-bold text-user-fg-muted mb-1.5 uppercase tracking-wider";
  const btnPrimary =
    "h-10 px-3.5 rounded-xl bg-user-accent text-user-accent-fg text-xs font-bold flex items-center justify-center gap-1.5 hover:opacity-90 transition disabled:opacity-50 active:scale-[0.98]";
  const btnSecondary =
    "h-10 px-3.5 rounded-xl border border-user-line bg-user-card text-xs font-bold text-user-fg hover:bg-user-hover hover:border-user-accent/40 transition disabled:opacity-50 flex items-center justify-center gap-1.5 active:scale-[0.98]";


  /* ---------- shared sidebar props ---------- */
  const sidebarProps = {
    user,
    status: accountStatus,
    tab: activeTab,
    counts,
    items: navItems,
    onNavigate: navigate,
    onLogout: handleLogout,
  };

  return (
    <main className="w-full min-w-0 pl-3 pr-3 pt-4 sm:pl-4 sm:pr-4 lg:pl-0 lg:pr-8 lg:pt-5 xl:pl-0 xl:pr-10 2xl:pl-0 2xl:pr-12 pb-24 md:pb-10">
      <style>{`@keyframes slideUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
        @keyframes fadeUp { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }`}</style>

      <div dir="ltr" className="flex w-full items-start gap-4 lg:gap-6 xl:gap-8">
        {/* DESKTOP SIDEBAR — home page ki tara left edge ke sath attached */}
        <aside dir={dir} className="hidden w-[16.375rem] shrink-0 lg:block lg:sticky lg:top-24 xl:w-[18rem] 2xl:w-[20rem]">
          <SidebarNav {...sidebarProps} />
        </aside>

        {/* CONTENT */}
        <div dir={dir} className="w-full min-w-0 flex-1">
          {showMobileMenu ? (
            <MobileMenu
              {...sidebarProps}
              memberSince={memberSince}
              stats={stats}
              onNavigate={navigate}
            />
          ) : (
            <div style={{ animation: "fadeUp .25s ease" }}>
              <MobileTopBar title={TAB_TITLES[activeTab]} onBack={() => setMobileMenu(true)} />

              {TAB_HEADERS[activeTab] && (
                <div className="mb-5">
                  <AccountPageHeader
                    title={TAB_HEADERS[activeTab].title}
                    subtitle={t(TAB_HEADERS[activeTab].subtitle)}
                  />
                </div>
              )}

              {/* ============ MY PROFILE ============ */}
              {activeTab === "profile" && (
                <div className="grid xl:grid-cols-[minmax(0,1fr)_19rem] gap-4 items-start">
                  <div className="space-y-4 min-w-0">
                    {/* identity */}
                    <Card className="relative overflow-hidden">
                      <div className="absolute inset-0 bg-gradient-to-br from-user-accent/10 via-transparent to-transparent pointer-events-none" />
                      <div className="absolute -right-6 -bottom-10 opacity-[0.05] pointer-events-none">
                        <ShoppingBag size={160} className="text-user-accent" />
                      </div>
                      <div className="relative p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                        <FallbackImage data-sf-part="avatar" src={user.avatar} alt={user.name || user.username} className="w-16 h-16 rounded-2xl object-cover border border-user-line shadow-lg shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h1 data-sf-part="userName" className="text-lg font-black text-user-fg capitalize truncate">
                              {user.name || user.username}
                            </h1>
                            <StatusPill status={accountStatus} />
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2">
                            <MetaRow icon={Mail}>{user.email}</MetaRow>
                            <MetaRow icon={Phone}>{user.phone || "Phone not added"}</MetaRow>
                            {memberSince && (
                              <MetaRow icon={Calendar}>Member since {memberSince}</MetaRow>
                            )}
                          </div>
                        </div>
                      </div>
                    </Card>


                    {/* profile information */}
                    <Card className="overflow-hidden">
                      <div data-sf-part="accentLine" className="h-1 bg-gradient-to-r from-user-accent via-user-accent-hover to-transparent" />
                      <CardHeader
                        icon={User}
                        title="Profile Information"
                        subtitle="Manage your account details"
                        action={
                          editingProfile ? (
                            <div className="flex items-center gap-2">
                              <button onClick={cancelEditProfile} data-sf-part="secondaryButton" className={btnSecondary}>
                                Cancel
                              </button>
                              <button
                                onClick={saveDetails}
                                disabled={savingProfile}
                                data-sf-part="primaryButton" className={btnPrimary}
                              >
                                {savingProfile ? (
                                  <Loader2 size={13} className="animate-spin" />
                                ) : (
                                  <Save size={13} />
                                )}
                                Save
                              </button>
                            </div>
                          ) : (
                            <button onClick={startEditProfile} data-sf-part="secondaryButton" className={btnSecondary}>
                              <Pencil size={13} /> Edit Profile
                            </button>
                          )
                        }
                      />

                      <div className="p-4 sm:p-5 grid sm:grid-cols-2 gap-3.5">
                        <div>
                          <label data-sf-part="label" className={labelCls}>Full Name</label>
                          <input
                            data-sf-part="input"
                            value={editingProfile ? profileForm?.name ?? "" : user.name || ""}
                            onChange={(e) => setField("name", e.target.value)}
                            readOnly={!editingProfile}
                            placeholder="Your full name"
                            className={fieldCls(editingProfile)}
                          />
                        </div>

                        <div>
                          <label data-sf-part="label" className={labelCls}>Username</label>
                          <input
                            data-sf-part="input"
                            value={
                              editingProfile ? profileForm?.username ?? "" : user.username || ""
                            }
                            onChange={(e) => setField("username", e.target.value)}
                            readOnly={!editingProfile}
                            placeholder="Username"
                            className={fieldCls(editingProfile)}
                          />
                        </div>

                        <div>
                          <label data-sf-part="label" className={labelCls}>Email Address</label>
                          <input data-sf-part="input" value={user.email || ""} readOnly className={fieldCls(false)} />
                        </div>

                        <div>
                          <label data-sf-part="label" className={labelCls}>Phone Number</label>
                          <input
                            data-sf-part="input"
                            type="tel"
                            inputMode="numeric"
                            maxLength={PHONE_MAX}
                            value={editingProfile ? profileForm?.phone ?? "" : user.phone || ""}
                            onChange={(e) => setField("phone", normalizePhone(e.target.value))}
                            readOnly={!editingProfile}
                            placeholder="Not added"
                            className={fieldCls(editingProfile)}
                          />
                        </div>

                        <div>
                          <label data-sf-part="label" className={labelCls}>Date of Birth</label>
                          <input
                            data-sf-part="input"
                            type="date"
                            value={editingProfile ? profileForm?.dob ?? "" : user.dob || ""}
                            onChange={(e) => setField("dob", e.target.value)}
                            readOnly={!editingProfile}
                            className={fieldCls(editingProfile)}
                          />
                        </div>

                        <div>
                          <label data-sf-part="label" className={labelCls}>Member Since</label>
                          <input data-sf-part="input" value={memberSince || ""} readOnly className={fieldCls(false)} />
                        </div>
                      </div>
                    </Card>

                  </div>

                  {/* right rail */}
                  <div className="space-y-4 min-w-0">
                    {/* account security */}
                    <Card className="overflow-hidden">
                      <div data-sf-part="accentLine" className="h-1 bg-gradient-to-r from-user-accent via-user-accent-hover to-transparent" />
                      <CardHeader
                        icon={ShieldCheck}
                        title="Account Security"
                        subtitle="Keep your account safe"
                      />
                      <div className="p-2 space-y-0.5">
                        <button
                          onClick={() => navigate("settings")}
                          data-sf-part="linkRow"
                          className="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-user-hover transition text-left"
                        >
                          <span data-sf-part="iconBox" className="w-9 h-9 rounded-xl bg-user-hover text-user-accent flex items-center justify-center shrink-0">
                            <KeyRound size={16} />
                          </span>
                          <span className="flex-1 min-w-0">
                            <span data-sf-part="lineName" className="block text-[0.8125rem] font-bold text-user-fg">
                              Change Password
                            </span>
                            <span data-sf-part="pageText" className="block text-[0.6875rem] text-user-fg-muted truncate">
                              {user.provider === "google"
                                ? "Signed up with Google"
                                : "Keep your account safe"}
                            </span>
                          </span>
                          <ChevronRight size={15} className="text-user-fg-muted shrink-0" />
                        </button>
                      </div>
                    </Card>


                    {/* quick stats */}
                    <Card className="overflow-hidden">
                      <div data-sf-part="accentLine" className="h-1 bg-gradient-to-r from-user-accent via-user-accent-hover to-transparent" />
                      <CardHeader icon={Package} title="Quick Stats" />
                      <div className="p-3 grid grid-cols-2 gap-2.5">
                        {stats.map((s) => {
                          const Icon = s.icon;
                          return (
                            <button
                              key={s.label}
                              onClick={s.onClick}
                              data-sf-part="stat"
                              className="rounded-xl border border-user-line bg-user-hover/50 p-3 text-left hover:border-user-accent/50 hover:-translate-y-0.5 transition-all active:scale-[0.98]"
                            >
                              <span data-sf-part="iconBox" className="w-8 h-8 rounded-lg bg-user-accent/10 text-user-accent flex items-center justify-center mb-2">
                                <Icon size={15} />
                              </span>
                              <p data-sf-part="statValue" className="text-base font-black text-user-fg">
                                {s.value}
                              </p>
                              <p data-sf-part="statLabel" className="text-[0.5625rem] text-user-fg-muted uppercase tracking-wider">
                                {s.label}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </Card>
                  </div>
                </div>
              )}

              {/* ============ MY ORDERS — orders page wala hi design (reuse) ============ */}
              {activeTab === "orders" && <OrdersView compact />}

              {activeTab === "reviews" && <MyReviews />}

              {/* ============ REWARDS — loyalty points ============ */}
              {activeTab === "rewards" && rewardsEnabled && <RewardsView />}
              {activeTab === "referrals" && referralEnabled && <ReferralProgramView showContinue={false} />}

              {/* ============ WISHLIST — wishlist page wala hi design (reuse) ============ */}
              {activeTab === "wishlist" && <WishlistView compact />}

              {/* ============ ADDRESS ============ */}
              {activeTab === "address" && (
                <Card className="overflow-hidden">
                  <div data-sf-part="accentLine" className="h-1 bg-gradient-to-r from-user-accent via-user-accent-hover to-transparent" />
                  <CardHeader
                    icon={MapPin}
                    title={`Addresses (${addresses.length})`}
                    subtitle="Shipping addresses saved on your account"
                    action={
                      <button
                        onClick={() => {
                          setEditAddress(null);
                          setShowAddressModal(true);
                        }}
                        data-sf-part="primaryButton" className={btnPrimary}
                      >
                        <Plus size={14} /> Add New
                      </button>
                    }
                  />
                  <div className="p-3 sm:p-4">
                    {addresses.length === 0 ? (
                      <EmptyBlock
                        icon={MapPin}
                        title="No saved addresses yet"
                        text="Add an address to make checkout faster."
                        action={
                          <button
                            onClick={() => {
                              setEditAddress(null);
                              setShowAddressModal(true);
                            }}
                            data-sf-part="primaryButton" className={btnPrimary + " inline-flex"}
                          >
                            <Plus size={13} /> Add Address
                          </button>
                        }
                      />
                    ) : (
                      <div className="grid sm:grid-cols-2 gap-2.5 sm:gap-3">
                        {addresses.map((a) => (
                          <div
                            key={a._id}
                            data-sf-part="addressCard"
                            className={`flex flex-col p-4 sm:p-5 rounded-xl border-2 hover:-translate-y-0.5 hover:shadow-lg transition-all active:scale-[0.99] ${
                              a.is_default
                                ? "border-user-accent bg-user-accent/5"
                                : "border-user-line"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 mb-2">
                              <p data-sf-part="lineName" className="text-sm font-bold text-user-fg capitalize">
                                {a.full_name}
                              </p>
                              {a.is_default && (
                                <span data-sf-part="badge" className="text-[0.5rem] font-black text-user-accent bg-user-accent/10 border border-user-accent/30 px-1.5 py-0.5 rounded shrink-0">
                                  DEFAULT
                                </span>
                              )}
                            </div>

                            <div className="flex-1 space-y-1.5">
                              <p data-sf-part="pageText" className="text-xs text-user-fg leading-relaxed">
                                {a.street_address1}
                                {a.street_address2 && <>, {a.street_address2}</>}
                              </p>
                              <p data-sf-part="pageText" className="text-xs text-user-fg-muted leading-relaxed">
                                {a.city}, {a.state} {a.zip_code && `(${a.zip_code})`}
                              </p>
                              <p data-sf-part="pageText" className="text-xs text-user-fg-muted">{a.country}</p>
                            </div>

                            <div className="flex items-center gap-1.5 pt-3 mt-3 border-t border-user-line">
                              <span data-sf-part="pageText" className="text-[0.6875rem] text-user-fg-secondary flex items-center gap-1 flex-1">
                                <Phone size={11} className="text-user-accent" /> {a.phone}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 pt-3">
                              {!a.is_default && (
                                <button
                                  onClick={() => setDefaultAddress(a)}
                                  data-sf-part="link"
                                  className="flex-1 h-8 rounded-md text-[0.625rem] font-bold text-user-accent hover:bg-user-accent/10 transition flex items-center justify-center gap-1 active:scale-95"
                                >
                                  <Star size={11} /> Default
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  setEditAddress(a);
                                  setShowAddressModal(true);
                                }}
                                data-sf-part="link"
                                className="flex-1 h-8 rounded-md text-[0.625rem] font-bold text-user-fg-secondary hover:bg-user-hover transition flex items-center justify-center gap-1 active:scale-95"
                              >
                                <Pencil size={11} /> Edit
                              </button>
                              <button
                                onClick={() => setDeleteAddressId(a._id)}
                                data-sf-part="link"
                                className="flex-1 h-8 rounded-md text-[0.625rem] font-bold text-user-danger hover:bg-user-danger/10 transition flex items-center justify-center gap-1 active:scale-95"
                              >
                                <Trash2 size={11} /> Delete
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </Card>
              )}


              {/* ============ SETTING ============ */}
              {activeTab === "settings" && (
                <div className="space-y-4">
                <div className="grid xl:grid-cols-[minmax(0,1fr)_19rem] gap-4 items-start">
                  <div className="space-y-4 min-w-0">
                    {/* change password */}
                    <Card className="overflow-hidden">
                      <div data-sf-part="accentLine" className="h-1 bg-gradient-to-r from-user-accent via-user-accent-hover to-transparent" />
                      <CardHeader
                        icon={KeyRound}
                        title="Change Password"
                        subtitle="Use a strong password you don't use anywhere else"
                      />
                      <div className="p-4 sm:p-5 space-y-3">
                        <div>
                          <label data-sf-part="label" className={labelCls}>Current Password</label>
                          <div className="relative">
                            <input
                              data-sf-part="input"
                              type={showPw ? "text" : "password"}
                              value={pwForm.current}
                              onChange={(e) =>
                                setPwForm({ ...pwForm, current: e.target.value })
                              }
                              placeholder="Current password"
                              className={inputCls + " pr-10"}
                            />
                            <button
                              onClick={() => setShowPw(!showPw)}
                              aria-label={showPw ? "Hide password" : "Show password"}
                              data-sf-part="iconButton"
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-user-fg-subtle hover:text-user-fg transition"
                            >
                              {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                          </div>
                        </div>

                        <div className="grid sm:grid-cols-2 gap-3.5">
                          <div>
                            <label data-sf-part="label" className={labelCls}>New Password</label>
                            <input
                              data-sf-part="input"
                              type={showPw ? "text" : "password"}
                              value={pwForm.next}
                              onChange={(e) => setPwForm({ ...pwForm, next: e.target.value })}
                              placeholder="New password"
                              className={inputCls}
                            />
                          </div>
                          <div>
                            <label data-sf-part="label" className={labelCls}>Confirm New Password</label>
                            <input
                              data-sf-part="input"
                              type={showPw ? "text" : "password"}
                              value={pwForm.confirm}
                              onChange={(e) => setPwForm({ ...pwForm, confirm: e.target.value })}
                              placeholder="Confirm new password"
                              className={inputCls}
                            />
                          </div>
                        </div>

                        <div className="flex justify-end pt-1">
                          <button
                            onClick={savePassword}
                            disabled={savingPw}
                            data-sf-part="primaryButton" className={btnPrimary}
                          >
                            {savingPw ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <ShieldCheck size={13} />
                            )}
                            Update Password
                          </button>
                        </div>

                        {/* password strength */}
                        {pwForm.next ? (
                          <div>
                            <div className="mb-1.5 flex items-center justify-between">
                              <span className="text-[0.625rem] font-bold uppercase tracking-wider text-user-fg-subtle">
                                Password strength
                              </span>
                              <span
                                className={`text-[0.625rem] font-semibold uppercase tracking-wider ${
                                  pwStrength >= 3
                                    ? "text-emerald-500"
                                    : pwStrength === 2
                                      ? "text-orange-500"
                                      : "text-red-500"
                                }`}
                              >
                                {pwStrengthMeta.label}
                              </span>
                            </div>
                            <div className="flex gap-1">
                              {[1, 2, 3, 4].map((segment) => (
                                <span
                                  key={segment}
                                  className={`h-1.5 flex-1 rounded-full ${
                                    segment <= pwStrength
                                      ? pwStrengthMeta.bar
                                      : "bg-user-hover"
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                        ) : null}

                        {/* security tip */}
                        <div data-sf-part="infoBox" className="flex items-start gap-2.5 rounded-xl border border-user-accent/25 bg-user-accent-soft px-3.5 py-3">
                          <ShieldCheck size={15} className="mt-0.5 shrink-0 text-user-accent" />
                          <p data-sf-part="infoText" className="text-[0.6875rem] leading-relaxed text-user-fg-muted">
                            Use 10+ characters with uppercase, numbers and symbols — and never
                            reuse a password from another site.
                          </p>
                        </div>
                      </div>
                    </Card>
                  </div>


                  {/* right rail — account details */}
                  <div className="space-y-4 min-w-0">
                    <Card className="overflow-hidden">
                      <div data-sf-part="accentLine" className="h-1 bg-gradient-to-r from-user-accent via-user-accent-hover to-transparent" />
                      <CardHeader
                        icon={Globe}
                        title="Account Details"
                        subtitle="Read-only information from your account"
                      />
                      <div className="divide-y divide-user-line">
                        <div data-sf-part="linkRow" className="flex items-center gap-3 px-4 sm:px-5 py-3.5">
                          <span data-sf-part="iconBox" className="w-8 h-8 rounded-lg bg-user-hover text-user-accent flex items-center justify-center shrink-0">
                            <Mail size={14} />
                          </span>
                          <div className="min-w-0">
                            <p data-sf-part="label" className="text-[0.625rem] text-user-fg-muted uppercase tracking-wider">
                              Email
                            </p>
                            <p data-sf-part="lineName" className="text-[0.8125rem] font-semibold text-user-fg truncate">
                              {user.email}
                            </p>
                          </div>
                        </div>

                        <div data-sf-part="linkRow" className="flex items-center gap-3 px-4 sm:px-5 py-3.5">
                          <span data-sf-part="iconBox" className="w-8 h-8 rounded-lg bg-user-hover text-user-accent flex items-center justify-center shrink-0">
                            <Globe size={14} />
                          </span>
                          <div className="min-w-0">
                            <p data-sf-part="label" className="text-[0.625rem] text-user-fg-muted uppercase tracking-wider">
                              Sign-in Method
                            </p>
                            <p data-sf-part="lineName" className="text-[0.8125rem] font-semibold text-user-fg truncate">
                              {user.provider === "google" ? "Google" : "Email & Password"}
                            </p>
                          </div>
                        </div>

                        <div data-sf-part="linkRow" className="flex items-center gap-3 px-4 sm:px-5 py-3.5">
                          <span data-sf-part="iconBox" className="w-8 h-8 rounded-lg bg-user-hover text-user-accent flex items-center justify-center shrink-0">
                            <ShieldCheck size={14} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p data-sf-part="label" className="text-[0.625rem] text-user-fg-muted uppercase tracking-wider">
                              Account Status
                            </p>
                            <div className="mt-1">
                              <StatusPill status={accountStatus} size="sm" />
                            </div>
                          </div>
                        </div>

                        <div data-sf-part="linkRow" className="flex items-center gap-3 px-4 sm:px-5 py-3.5">
                          <span data-sf-part="iconBox" className="w-8 h-8 rounded-lg bg-user-hover text-user-accent flex items-center justify-center shrink-0">
                            <Calendar size={14} />
                          </span>
                          <div className="min-w-0">
                            <p data-sf-part="label" className="text-[0.625rem] text-user-fg-muted uppercase tracking-wider">
                              Member Since
                            </p>
                            <p data-sf-part="lineName" className="text-[0.8125rem] font-semibold text-user-fg truncate">
                              {memberSince || "—"}
                            </p>
                          </div>
                        </div>

                        <div data-sf-part="linkRow" className="flex items-center gap-3 px-4 sm:px-5 py-3.5">
                          <span data-sf-part="iconBox" className="w-8 h-8 rounded-lg bg-user-hover text-user-accent flex items-center justify-center shrink-0">
                            <Clock size={14} />
                          </span>
                          <div className="min-w-0">
                            <p data-sf-part="label" className="text-[0.625rem] text-user-fg-muted uppercase tracking-wider">
                              Last Updated
                            </p>
                            <p data-sf-part="lineName" className="text-[0.8125rem] font-semibold text-user-fg truncate">
                              {fmtDate(user.updated_at) || "—"}
                            </p>
                          </div>
                        </div>
                      </div>
                    </Card>
                  </div>
                </div>

                {/* bottom row — Default Address + Quick Actions ek hi row me */}
                <div className="grid items-start gap-4 sm:grid-cols-2">
                    <Card className="overflow-hidden">
                      <div data-sf-part="accentLine" className="h-1 bg-gradient-to-r from-user-accent via-user-accent-hover to-transparent" />
                      <CardHeader
                        icon={MapPin}
                        title="Default Address"
                        subtitle="Used automatically at checkout"
                        action={
                          <button
                            onClick={() => navigate("address")}
                            data-sf-part="secondaryButton"
                            className="inline-flex items-center gap-1.5 rounded-xl border border-user-line px-3 py-1.5 text-[0.6875rem] font-bold uppercase tracking-wider text-user-fg-muted transition-colors hover:border-user-accent hover:text-user-accent"
                          >
                            Manage
                            <ChevronRight size={12} />
                          </button>
                        }
                      />
                      {(() => {
                        const defaultAddress = addresses.find((a) => a.is_default);
                        if (!defaultAddress) {
                          return (
                            <div data-sf-part="emptyState" className="px-4 sm:px-5 py-5 text-center">
                              <span data-sf-part="iconBox" className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-user-hover text-user-fg-subtle">
                                <MapPin size={18} />
                              </span>
                              <p data-sf-part="sectionTitle" className="text-[0.8125rem] font-bold text-user-fg">
                                {addresses.length ? "No default address set" : "No saved addresses"}
                              </p>
                              <p data-sf-part="pageText" className="mt-1 text-[0.6875rem] text-user-fg-muted">
                                {addresses.length
                                  ? "Pick one as default from your addresses."
                                  : "Add an address to make checkout faster."}
                              </p>
                              <button
                                onClick={() => navigate("address")}
                                data-sf-part="primaryButton"
                                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-user-accent px-4 py-2 text-[0.6875rem] font-bold uppercase tracking-wider text-user-accent-fg transition-opacity hover:opacity-90"
                              >
                                {addresses.length ? "Choose Default" : "Add Address"}
                              </button>
                            </div>
                          );
                        }
                        return (
                          <div className="px-4 sm:px-5 py-4">
                            <div data-sf-part="addressCard" className="rounded-xl border-2 border-user-accent bg-user-accent/5 p-3.5">
                              <div className="mb-1.5 flex items-start justify-between gap-2">
                                <p data-sf-part="lineName" className="text-[0.8125rem] font-bold capitalize text-user-fg">
                                  {defaultAddress.full_name}
                                </p>
                                <span data-sf-part="badge" className="shrink-0 rounded border border-user-accent/30 bg-user-accent/10 px-1.5 py-0.5 text-[0.5rem] font-black text-user-accent">
                                  DEFAULT
                                </span>
                              </div>
                              <p data-sf-part="pageText" className="text-[0.6875rem] leading-relaxed text-user-fg">
                                {defaultAddress.street_address1}
                                {defaultAddress.street_address2 && <>, {defaultAddress.street_address2}</>}
                              </p>
                              <p data-sf-part="pageText" className="text-[0.6875rem] leading-relaxed text-user-fg-muted">
                                {defaultAddress.city}, {defaultAddress.state}
                                {defaultAddress.zip_code && ` (${defaultAddress.zip_code})`} · {defaultAddress.country}
                              </p>
                              <p data-sf-part="pageText" className="mt-1.5 flex items-center gap-1 text-[0.6875rem] font-semibold text-user-fg-secondary">
                                <Phone size={11} className="text-user-accent" />
                                {defaultAddress.phone}
                              </p>
                            </div>
                          </div>
                        );
                      })()}
                    </Card>

                    <Card className="overflow-hidden">
                      <div data-sf-part="accentLine" className="h-1 bg-gradient-to-r from-user-accent via-user-accent-hover to-transparent" />
                      <CardHeader icon={Star} title="Quick Actions" subtitle="Jump to your stuff" />
                      <div className="space-y-0.5 p-2">
                        {[
                          { id: "orders", label: "My Orders", icon: Package, count: counts.orders },
                          { id: "wishlist", label: "Wishlist", icon: Heart, count: counts.wishlist },
                          { id: "address", label: "Addresses", icon: MapPin, count: counts.address },
                        ].map((item) => {
                          const Icon = item.icon;
                          return (
                            <button
                              key={item.id}
                              onClick={() => navigate(item.id)}
                              data-sf-part="linkRow"
                              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-user-hover"
                            >
                              <span data-sf-part="iconBox" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-user-hover text-user-accent">
                                <Icon size={14} />
                              </span>
                              <span data-sf-part="lineName" className="min-w-0 flex-1 truncate text-[0.8125rem] font-bold text-user-fg">
                                {item.label}
                              </span>
                              {item.count > 0 ? (
                                <span data-sf-part="badge" className="shrink-0 rounded-full bg-user-hover px-1.5 py-0.5 text-[0.625rem] font-bold text-user-fg-subtle">
                                  {item.count}
                                </span>
                              ) : null}
                              <ChevronRight size={14} className="shrink-0 text-user-fg-subtle" />
                            </button>
                          );
                        })}
                      </div>
                    </Card>
                </div>
                </div>
              )}

            </div>
          )}
        </div>
      </div>

      {/* ---------- modals (address form / delete confirm / mobile filter) ---------- */}
      {showAddressModal && (
        <AddressForm
          initialAddress={editAddress}
          onSuccess={() => {
            setShowAddressModal(false);
            refreshAddresses();
          }}
          onCancel={() => setShowAddressModal(false)}
        />
      )}

      {deleteAddressId && (
        <div
          className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => setDeleteAddressId(null)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl border-t-2 sm:border border-user-line bg-user-card shadow-2xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-black text-user-fg mb-2">
              Delete this address?
            </h3>
            <p className="text-xs text-user-fg-muted mb-5">
              This action cannot be undone.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setDeleteAddressId(null)}
                className="flex-1 h-10 sm:h-9 rounded-xl border border-user-line text-xs font-bold text-user-fg hover:bg-user-hover transition"
              >
                Cancel
              </button>
              <button
                onClick={removeAddress}
                className="flex-1 h-10 sm:h-9 rounded-xl bg-user-danger text-white text-xs font-bold hover:opacity-90 transition"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

    </main>
  );
}
