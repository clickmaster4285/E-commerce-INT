/* ==========================================================
   HEADER LAYOUT — store editor "Header items" (theme.settings.header.layout)
   ----------------------------------------------------------
   layout = { left: [ids], center: [ids], right: [ids] } — jo id kisi zone me
   nahi woh header me chhupa hai. layout null (purane stores) → purani settings
   (logoPosition / show* checkboxes) se wahi aaj wala header banta hai.
   Backend mirror: themeValidator "zones" field (config/themeSchema.js header.layout).
   ========================================================== */

export const HEADER_ZONES = ["left", "center", "right"];

// DOM order fixed rehta hai (element styles ke nth-child keys stable) — position CSS order se
export const HEADER_ITEMS = ["menu", "logo", "storeName", "search", "language", "themeToggle", "wishlist", "cart", "account"];

/** Purani settings → layout (aaj ka header bilkul waisa) */
export function legacyHeaderLayout(cfg = {}) {
  const logoCenter = cfg.logoPosition === "center";
  const left = ["menu"];
  const center = [];
  const right = [];
  const logoZone = logoCenter ? center : left;
  logoZone.push("logo");
  if (cfg.showStoreName !== false) logoZone.push("storeName");
  // Logo beech me → search bar ki jagah right me search icon
  if (cfg.showSearch !== false) (logoCenter ? right : center).push("search");
  if (cfg.showLanguage !== false) right.push("language");
  if (cfg.showThemeToggle !== false) right.push("themeToggle");
  if (cfg.showWishlist !== false) right.push("wishlist");
  right.push("cart", "account");
  return { left, center, right };
}

/** Kuch bhi → saaf layout (unknown / duplicate ids hata kar) */
export function normalizeHeaderLayout(raw) {
  const seen = new Set();
  const out = {};
  for (const zone of HEADER_ZONES) {
    const list = Array.isArray(raw?.[zone]) ? raw[zone] : [];
    out[zone] = list.filter((id) => HEADER_ITEMS.includes(id) && !seen.has(id) && seen.add(id));
  }
  return out;
}

export function resolveHeaderLayout(cfg = {}) {
  return cfg?.layout && typeof cfg.layout === "object" ? normalizeHeaderLayout(cfg.layout) : legacyHeaderLayout(cfg);
}

/** Item kis zone me hai (null = chhupa) */
export function zoneOf(layout, id) {
  return HEADER_ZONES.find((z) => layout[z].includes(id)) || null;
}

// Item dobara dikhane par uski default jagah
export const DEFAULT_ZONE = {
  menu: "left",
  logo: "left",
  storeName: "left",
  search: "center",
  language: "right",
  themeToggle: "right",
  wishlist: "right",
  cart: "right",
  account: "right",
};
