import "./globals.css";
import "./user.css";
import Providers from "./providers";
import { LanguageProvider } from "@/i18n/LanguageProvider";
import Script from "next/script";
import { headers } from "next/headers";

export const metadata = {
  title: "Store",
  description: "Online Shopping Store",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#000000",
};

// Theme scripts run synchronously before first paint to avoid dark-mode flash.
const isAdminLikePanel = '(location.pathname==="/admin"||location.pathname.indexOf("/admin/")===0||location.pathname==="/super-admin"||location.pathname.indexOf("/super-admin/")===0)';

const adminThemeScript = `(function(){try{if(!${isAdminLikePanel})return;var m=document.cookie.match("(^|;)\\s*theme\\s*=\\s*([^;]+)");var t=m?decodeURIComponent(m[2]):"light";if(t==="dark"){document.documentElement.classList.add("dark");}}catch(e){}})()`;

const userThemeScript = `(function(){try{if(${isAdminLikePanel})return;var m=document.cookie.match("(^|;)\\s*user-theme\\s*=\\s*([^;]+)");var t=m?decodeURIComponent(m[2]):"light";if(t==="dark"){document.documentElement.classList.add("user-dark");}}catch(e){}})()`;

export default async function RootLayout({ children }) {
  const nonce = (await headers()).get("x-nonce") || undefined;
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <body>
        {/* Arabic -> Noto Naskh Arabic, Urdu -> Noto Nastaliq Urdu. Loaded on demand
            via the media trick so English (LTR) never blocks on them. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- Urdu/Arabic families runtime par chahiye; app router root layout me hai */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700&family=Tajawal:wght@400;500;600;700&family=Noto+Naskh+Arabic:wght@400;500;600;700&family=Noto+Nastaliq+Urdu:wght@400;500;600;700&display=swap"
        />
        <Script
          id="admin-theme-script"
          strategy="beforeInteractive"
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: adminThemeScript }}
        />
        <Script
          id="user-theme-script"
          strategy="beforeInteractive"
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: userThemeScript }}
        />
        <Providers>
          <LanguageProvider>{children}</LanguageProvider>
        </Providers>
      </body>
    </html>
  );
}
