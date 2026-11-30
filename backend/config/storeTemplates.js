// ==========================================================
// STORE TEMPLATES — storefront ke designs ki list (single source of truth)
// ----------------------------------------------------------
// Template = poore storefront ka design (header, footer, product card,
// sections ka look). Har store ka theme `templateId` rakhta hai
// (theme.draft / theme.published) — isliye template badalna bhi draft →
// preview → publish → versions ke usi flow se guzarta hai.
//
// Seller ki customization (colors, fonts, sections, menus) template ke
// UPAR chalti hai — config/themeSchema.js ka schema har template par lagu.
//
// Naya template:
//   1. yahan TEMPLATES me entry (id = lowercase slug)
//   2. frontend/src/storefront/templates/<id>/index.js + registry me entry
//   Frontend me jo component template na de, wo "default" wala chalta hai.
//
// "default" = aaj ka storefront bilkul waisa hi. Isko kabhi mat badlo
// (purane stores isi par hain) — naya look = naya template.
// ==========================================================

const DEFAULT_TEMPLATE_ID = "default";

const TEMPLATES = {
  default: {
    id: "default",
    name: "Default",
    description: "The classic storefront: category sidebar, banner slider, and product grid.",
    // null = har section type allowed. Array do to template sirf wahi sections le
    // (validator baaqi reject karta hai).
    sectionTypes: null,
  },
};

const isKnownTemplate = (id) => typeof id === "string" && Object.prototype.hasOwnProperty.call(TEMPLATES, id);

/** Unknown / missing id → default (purane themes me templateId nahi tha) */
const getTemplate = (id) => (isKnownTemplate(id) ? TEMPLATES[id] : TEMPLATES[DEFAULT_TEMPLATE_ID]);

/** Editor ke liye (GET /theme/schema) */
const publicTemplates = () =>
  Object.values(TEMPLATES).map(({ id, name, description, sectionTypes }) => ({ id, name, description, sectionTypes }));

module.exports = {
  DEFAULT_TEMPLATE_ID,
  TEMPLATES,
  isKnownTemplate,
  getTemplate,
  publicTemplates,
};
