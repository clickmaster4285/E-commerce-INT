/* ==========================================================
   STORE TEMPLATES (frontend) — template id → components
   ----------------------------------------------------------
   Template list + rules backend config/storeTemplates.js me hain; theme
   ka `templateId` batata hai kaun sa template chalega. Yahan sirf ye
   map hai ki us template ke components kaun se hain.

   Template object:
     id        — backend wala id
     slots     — { Header, Footer, ProductCard } jo template badalna chahe
                 (jo na de → built-in default component)
     sections  — { <section type>: Component } home sections ka apna look
                 Props: { settings, blocks, data } — data = HomeClient ka
                 catalog (categoryTiles, brands, brandCounts, initialBanners,
                 totalProducts, hasOffers, isLoading)

   Naya template:
     1. backend config/storeTemplates.js me entry
     2. storefront/templates/<id>/index.js (default/index.js jaisa)
     3. neeche TEMPLATES me add
   Slot components ProductCard.js / Header.js ko import kar sakte hain
   (circular import render time par hi resolve hota hai — module top par
   unhe call mat karo).

   CSS: storefront root (#user-theme) par data-template="<id>" lagta hai
   → template-specific CSS `[data-template="<id>"] ...` se scope karo.
   ========================================================== */

import { useStoreTheme } from "@/storefront/ThemeProvider";
import defaultTemplate from "./default";

export const DEFAULT_TEMPLATE_ID = "default";

const TEMPLATES = {
  default: defaultTemplate,
};

/** Unknown id (naya backend template, purana frontend) → default */
export function getStoreTemplate(id) {
  return (typeof id === "string" && Object.prototype.hasOwnProperty.call(TEMPLATES, id) && TEMPLATES[id]) || TEMPLATES[DEFAULT_TEMPLATE_ID];
}

/** Current store ka template (preview me draft wala).
    Slot aise lo: `const template = useStoreTemplate(); const Card = template.slots.ProductCard || BuiltIn;`
    (hook se seedha component lena react-hooks/static-components lint fail karta hai) */
export function useStoreTemplate() {
  const { theme } = useStoreTheme() || {};
  return getStoreTemplate(theme?.templateId);
}
