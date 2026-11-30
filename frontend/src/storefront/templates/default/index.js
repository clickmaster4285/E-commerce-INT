/* ==========================================================
   TEMPLATE: "default" — aaj ka storefront, bilkul waisa hi
   ----------------------------------------------------------
   Default template koi override nahi deta: Header, Footer, ProductCard
   aur sab sections wahi built-in components hain jo pehle se chal rahe
   hain (components/user/*, storefront/sections/*). Baaki templates jo
   cheez na dein, wo isi default par gir jati hai.

   ⚠️ Is template ka look kabhi mat badlo — purane sab stores isi par hain.
   Naya design = naya template (steps: storefront/templates/index.js).
   ========================================================== */

const defaultTemplate = {
  id: "default",
  // Header / Footer / ProductCard — khali = built-in component
  slots: {},
  // Home section type → component override — khali = built-in section
  sections: {},
};

export default defaultTemplate;
