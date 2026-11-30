/* ==========================================================
   MOCK DATA MODE — store editor "Load mock data" (sirf testing)
   ----------------------------------------------------------
   Editor preview iframe me storefront ko sample catalog (products,
   categories, brands, deals, banners) se bhar deta hai taake seller dekh
   sake store bhara hua kaisa lagega. Checkout bhi chalta hai lekin order
   asal me KABHI nahi banta — sab kuch is iframe ki memory me.

   Kab ON:  editor iframe (window.name = sf-store-preview, same-origin parent)
            AUR editor ne is tab ki sessionStorage me flag set kiya ho.
   Kabhi ON nahi: asli customer tab (iframe nahi), shared preview link
            (top-level), doosra store (sessionStorage origin-scoped).

   ON hone par:
     • apis/axiosInstance.js userHttp → storefront/mock/server.js (network nahi)
     • window.localStorage → memory copy (mock cart / wishlist asli browser
       storage me leak nahi hote; tab session me rehti hai)
   ========================================================== */

export const MOCK_FLAG_KEY = "sf-mock-mode";
// storefront/ThemeProvider.js PREVIEW_FRAME_NAME — yahan import nahi (axiosInstance → ThemeProvider cycle)
const PREVIEW_FRAME_NAME = "sf-store-preview";
const STORAGE_STATE_KEY = "sf-mock-localstorage";

let cached = null;

function detect() {
  if (typeof window === "undefined") return false;
  try {
    if (window.parent === window || window.name !== PREVIEW_FRAME_NAME) return false;
    // Cross-origin parent → throw → false
    if (window.parent.location.origin !== window.location.origin) return false;
    return window.sessionStorage.getItem(MOCK_FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

/** Mock mode chal raha hai? (page ki zindagi me nahi badalta — editor toggle iframe reload karta hai) */
export function isMockMode() {
  if (cached === null) cached = detect();
  return cached;
}

// ── Editor side (parent window) ──
export function setMockModeFlag(on) {
  try {
    if (on) window.sessionStorage.setItem(MOCK_FLAG_KEY, "1");
    else {
      window.sessionStorage.removeItem(MOCK_FLAG_KEY);
      // Agli baar fresh mock store (cart / orders / addresses)
      window.sessionStorage.removeItem(STORAGE_STATE_KEY);
      window.sessionStorage.removeItem("sf-mock-server");
    }
  } catch {
    // storage blocked → mock mode nahi chalega
  }
}

export function readMockModeFlag() {
  try {
    return window.sessionStorage.getItem(MOCK_FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

// ── localStorage → memory (sessionStorage me persist, iframe reload par bhi wahi) ──
function createMemoryStorage() {
  let data = {};
  try {
    data = JSON.parse(window.sessionStorage.getItem(STORAGE_STATE_KEY) || "{}") || {};
  } catch {
    data = {};
  }
  const persist = () => {
    try {
      window.sessionStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(data));
    } catch {
      // quota → sirf memory
    }
  };
  return {
    get length() {
      return Object.keys(data).length;
    },
    key: (i) => Object.keys(data)[i] ?? null,
    getItem: (k) => (Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null),
    setItem: (k, v) => {
      data[String(k)] = String(v);
      persist();
    },
    removeItem: (k) => {
      delete data[k];
      persist();
    },
    clear: () => {
      data = {};
      persist();
    },
  };
}

let storageInstalled = false;
export function installMockStorage() {
  if (storageInstalled || !isMockMode()) return;
  storageInstalled = true;
  try {
    Object.defineProperty(window, "localStorage", { value: createMemoryStorage(), configurable: true });
  } catch {
    // Browser ne override nahi karne diya — mock cart asli storage me jayega (sirf is browser me)
  }
}

// Module load par hi (axiosInstance har storefront page par pehle load hota hai) — CartContext /
// WishlistContext ke pehle localStorage read se PEHLE swap ho jaye
if (typeof window !== "undefined") installMockStorage();
