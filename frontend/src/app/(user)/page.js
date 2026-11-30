/* ==========================================================
   USER HOME PAGE (server shell)
   - Banners SSR se aate hain (initialData) taake LCP image API
     round-trip ka wait na kare. Client queryKey / polling / fallback
     bilkul same — server fail ho to client fetch chalta hai.
   - Baaki poora home client hai (HomeClient) — filters/URL/sidebar
     behavior me zero change.
   - Multi-tenant: har store ke apne banners → page host-wise dynamic hai
     (ISR cache sab stores me share hota tha, is liye hata diya). Backend ko
     platform address par call karte hain aur asli store host `x-store-host`
     header me bhejte hain (src/proxy.js ye header set karta hai).
   ========================================================== */

import HomeClient from "./HomeClient";
import { SERVER_API_BASE, getServerStoreHost } from "@/lib/serverStore";

async function getInitialBanners() {
  try {
    // Internal URL (proxy.js jaisa) — public HTTPS cert Node me fail hota tha
    const base = SERVER_API_BASE;
    if (!base) return null;
    // Tenant asli Host se (client ka x-store-host kabhi forward nahi) — lib/serverStore.js
    const storeHost = await getServerStoreHost();
    if (!storeHost) return null;
    const res = await fetch(`${base}/banners/active?limit=12`, {
      // Backend `x-store-host` sirf INTERNAL_PROXY_SECRET ke saath maanta hai (server-only env)
      headers: {
        "x-store-host": storeHost,
        "x-internal-proxy-secret": process.env.INTERNAL_PROXY_SECRET || "",
      },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const d = await res.json();
    if (Array.isArray(d?.data)) return d.data;
    if (Array.isArray(d)) return d;
    return null;
  } catch {
    return null;
  }
}

export default async function Home({ searchParams }) {
  // Store editor "Load mock data" iframe (?mock=1) — asli banners SSR mat karo, client mock se laata hai
  const mock = (await searchParams)?.mock === "1";
  const initialBanners = mock ? null : await getInitialBanners();
  return (
    <>
      <HeroPreload banners={initialBanners} />
      <HomeClient initialBanners={initialBanners} />
    </>
  );
}

/* LCP preload (server): slide-0 ka URL pehle se pata hai — client API
   round-trip ka wait nahi. React <link> ko head me hoist karta hai.
   Banners na hon to kuch render nahi (client fallback same).
   ✅ FAST-CDN (picsum/fastly/unsplash): seedha CDN preload — optimizer
   round-trip (cold par seconds) se bacho. Baaki local images optimizer
   srcSet se (smartImageLoader parity). */
const FAST_CDN_PRELOAD =
  /^(picsum\.photos|fastly\.picsum\.photos|images\.unsplash\.com|cdn\.shopify\.com)$/i;

function HeroPreload({ banners }) {
  const first = Array.isArray(banners) ? banners[0] : null;
  const raw = first?.desktopImage || first?.tabletImage || first?.mobileImage;
  if (!raw) return null;
  let src = raw;
  if (!/^(https?:|blob:|data:)/i.test(src)) {
    const base = process.env.NEXT_PUBLIC_SERVERURL?.replace(/\/api\/?$/, "");
    if (!base) return null;
    src = `${base}${src.startsWith("/") ? "" : "/"}${src}`;
  }
  let isFastCdn = false;
  try {
    const host = new URL(src, "http://localhost").hostname;
    isFastCdn = FAST_CDN_PRELOAD.test(host);
  } catch {
    // neeche optimizer path
  }
  if (isFastCdn) {
    return <link rel="preload" as="image" href={src} fetchPriority="high" />;
  }
  const enc = encodeURIComponent(src);
  const srcSet = [640, 1080, 1920]
    .map((w) => `/_next/image?url=${enc}&w=${w}&q=75 ${w}w`)
    .join(", ");
  return (
    <link
      rel="preload"
      as="image"
      imageSrcSet={srcSet}
      imageSizes="100vw"
      fetchPriority="high"
    />
  );
}
