/* ==========================================================
   STORE EDITOR — structure (left list) + simple controls (right sidebar)
   ----------------------------------------------------------
   Left: Header (Announcement bar, Header › items, Navigation bar) ·
         page sections (› parts) · Footer (› parts).
   Right: har item ke liye chhoti, kaam ki controls ki list (yahi file).
   Control:
     { part, prop, label }           → theme.elements["<scope>~<anchor>~@<part>"][prop]
     { part, prop: "padding", sides } → ek slider jo di gayi sides badalta hai
     { setting: [group, key], label } → theme.settings[group][key] (schema field)
     { sectionSetting: key }          → section.settings[key] (sirf agar section me ho)
     { headerItem: true }            → header item: jagah (left / middle / right) + dikhao / chhupao
   Storefront me parts = [data-sf-part="<id>"] (Header.js, Footer.js, HomeNav.js,
   AnnouncementBar.js, sections). Key grammar: storefront/elementStyles.js.
   ========================================================== */

import { partKey } from "@/storefront/elementStyles";

const S = (part, prop, label, extra = {}) => ({ part, prop, label, ...extra });
const GAP_LR = (part) => ({ part, prop: "padding", sides: ["l", "r"], label: "Left & right gap" });
const GAP_TB = (part) => ({ part, prop: "padding", sides: ["t", "b"], label: "Top & bottom gap" });
const GAP_4 = (part) => [
  { part, prop: "padding", sides: ["t"], label: "Gap top" },
  { part, prop: "padding", sides: ["b"], label: "Gap bottom" },
  { part, prop: "padding", sides: ["l"], label: "Gap left" },
  { part, prop: "padding", sides: ["r"], label: "Gap right" },
];
const ICON = (part) => [{ headerItem: true }, S(part, "scale", "Size"), S(part, "color", "Color")];

// ── Fixed areas (har page par) ──
export const AREAS = {
  announcement: {
    label: "Announcement bar",
    anchor: "a:announcement",
    root: "bar",
    controls: [
      { setting: ["announcement", "enabled"], label: "Show announcement bar" },
      { setting: ["announcement", "text"], label: "Text" },
      { setting: ["announcement", "link"], label: "Link (optional)" },
      S("bar", "fontSize", "Text size", { fallback: 13 }),
      S("bar", "color", "Text color"),
      S("bar", "background", "Background color"),
      ...GAP_4("bar"),
    ],
    children: [],
  },
  header: {
    label: "Header",
    anchor: "a:header",
    root: "bar",
    controls: [
      GAP_LR("bar"),
      { setting: ["header", "background"], label: "Header color" },
      { setting: ["header", "sticky"], label: "Stay on top while scrolling" },
    ],
    children: [
      { id: "menu", label: "Menu button", controls: ICON("menu") },
      {
        id: "logo",
        label: "Logo",
        controls: [{ headerItem: true }, S("logo", "scale", "Size"), S("logo", "color", "Letter color"), { setting: ["header", "logoLetter"], label: "Letter when there is no logo image" }],
      },
      { id: "storeName", label: "Store name", controls: [{ headerItem: true }, S("storeName", "fontSize", "Text size", { fallback: 18 }), S("storeName", "color", "Color")] },
      {
        id: "search",
        label: "Search",
        controls: [
          { headerItem: true },
          S("search", "width", "Width", { fallback: 600, range: [120, 1000] }),
          S("search", "height", "Height", { fallback: 40, range: [28, 72] }),
          { setting: ["header", "searchPlaceholder"], label: "Placeholder text" },
          S("search", "fontSize", "Placeholder text size", { fallback: 13, range: [10, 24] }),
          S("search", "color", "Text color"),
          S("search", "borderColor", "Outline color"),
        ],
      },
      {
        id: "language",
        label: "Language",
        controls: [
          { headerItem: true },
          S("language", "borderColor", "Outline color"),
          S("language", "borderWidth", "Outline thickness", { fallback: 0, range: [0, 4] }),
          S("language", "fontSize", "Text size", { fallback: 13, range: [10, 24] }),
          S("language", "color", "Color"),
        ],
      },
      { id: "themeToggle", label: "Light / dark mode", controls: ICON("themeToggle") },
      { id: "wishlist", label: "Wishlist", controls: ICON("wishlist") },
      { id: "cart", label: "Cart", controls: ICON("cart") },
      {
        id: "account",
        label: "Profile / Login",
        controls: [{ headerItem: true }, S("account", "scale", "Size"), S("account", "color", "Text color"), S("account", "background", "Login button color")],
      },
    ],
  },
  nav: {
    label: "Navigation bar",
    anchor: "a:nav",
    root: "bar",
    controls: [
      { setting: ["navigation", "show"], label: "Show navigation bar" },
      { setting: ["navigation", "align"], label: "Links alignment" },
      { setting: ["navigation", "categoryCount"], label: "Top categories shown" },
      S("link", "fontSize", "Link text size", { fallback: 13, range: [10, 24] }),
      S("link", "color", "Link color"),
      { setting: ["navigation", "background"], label: "Bar color" },
      GAP_LR("bar"),
    ],
    children: [],
  },
  filters: {
    label: "Filters sidebar",
    anchor: "a:filters",
    root: "bar",
    controls: [
      { setting: ["filters", "show"], label: "Show on the homepage" },
      S("bar", "width", "Width", { fallback: 260, range: [180, 420] }),
      S("bar", "background", "Background color"),
      S("bar", "radius", "Rounded corners", { fallback: 16, range: [0, 32] }),
      S("title", "fontSize", "Filter title size", { fallback: 12, range: [10, 22] }),
      S("title", "color", "Filter title color"),
      S("option", "fontSize", "Option text size", { fallback: 12, range: [10, 20] }),
      S("option", "color", "Option text color"),
    ],
    children: [],
  },
  footer: {
    label: "Footer",
    anchor: "a:footer",
    root: "bar",
    controls: [{ setting: ["footer", "background"], label: "Footer color" }, GAP_TB("bar"), GAP_LR("bar")],
    children: [
      {
        id: "about",
        label: "About text",
        parts: ["about"],
        controls: [{ setting: ["footer", "aboutText"], label: "Text" }, S("about", "fontSize", "Text size", { fallback: 13, range: [10, 24] }), S("about", "color", "Color")],
      },
      {
        id: "columns",
        label: "Columns",
        parts: ["title", "link"],
        controls: [
          { setting: ["footer", "showCategories"], label: "Show categories column" },
          { setting: ["footer", "showHelp"], label: "Show help column" },
          { setting: ["footer", "helpTitle"], label: "Help column title" },
          S("title", "fontSize", "Title size", { fallback: 14, range: [10, 28] }),
          S("title", "color", "Title color"),
          S("link", "fontSize", "Link size", { fallback: 13, range: [10, 24] }),
          S("link", "color", "Link color"),
        ],
      },
      {
        id: "icons",
        label: "Social & payment icons",
        parts: ["social", "badge"],
        controls: [
          { setting: ["footer", "showSocials"], label: "Show social icons" },
          S("social", "scale", "Social icon size"),
          S("social", "color", "Social icon color"),
          { setting: ["footer", "showBadges"], label: "Show payment & security badges" },
          S("badge", "scale", "Badge size"),
        ],
      },
      {
        id: "bottom",
        label: "Newsletter & copyright",
        parts: ["newsletterTitle", "copyright"],
        controls: [
          { setting: ["footer", "showNewsletter"], label: "Show newsletter signup" },
          { setting: ["footer", "newsletterTitle"], label: "Newsletter title" },
          S("newsletterTitle", "fontSize", "Newsletter title size", { fallback: 14, range: [10, 28] }),
          { setting: ["footer", "copyright"], label: "Copyright text" },
          S("copyright", "fontSize", "Copyright size", { fallback: 12, range: [10, 20] }),
          S("copyright", "color", "Copyright color"),
        ],
      },
    ],
  },
};

export const TOP_AREAS = ["announcement", "header", "nav"];

// ── Section parts (sections ke andar jo [data-sf-part] milein) ──
export const SECTION_PARTS = {
  heading: { label: "Heading", controls: [{ sectionSetting: "heading" }, S("heading", "fontSize", "Text size", { fallback: 24, range: [12, 64] }), S("heading", "color", "Color"), S("heading", "textAlign", "Alignment")] },
  text: { label: "Text", controls: [{ sectionSetting: "subheading" }, S("text", "fontSize", "Text size", { fallback: 14, range: [10, 32] }), S("text", "color", "Color"), S("text", "textAlign", "Alignment")] },
  tabs: {
    label: "Tabs",
    controls: [
      { sectionSetting: "tabs" },
      S("tabs", "fontSize", "Text size", { fallback: 13, range: [10, 24] }),
      S("tabs", "color", "Color"),
      S("tabs", "gapX", "Gap between tabs", { fallback: 12, range: [0, 48] }),
    ],
  },
  button: {
    label: "Buttons",
    controls: [S("button", "background", "Button color"), S("button", "color", "Text color"), S("button", "fontSize", "Text size", { fallback: 14, range: [10, 24] }), S("button", "radius", "Rounded corners", { fallback: 8, range: [0, 40] })],
  },
  card: {
    label: "Cards",
    controls: [
      S("cardGrid", "gapX", "Horizontal gap", { fallback: 12, range: [0, 64] }),
      S("cardGrid", "gapY", "Vertical gap", { fallback: 12, range: [0, 64] }),
      S("card", "background", "Card color"),
      S("card", "radius", "Rounded corners", { fallback: 12, range: [0, 40] }),
      S("card", "borderColor", "Border color"),
      S("card", "shadow", "Shadow"),
    ],
  },
  image: { label: "Image", controls: [S("image", "radius", "Rounded corners", { fallback: 12, range: [0, 60] }), S("image", "height", "Height", { fallback: 360, range: [120, 900] })] },
};
export const SECTION_PART_ORDER = ["heading", "text", "tabs", "button", "card", "image"];

// Footer ke DOM parts → list ka item
const FOOTER_PART_ITEM = Object.fromEntries(AREAS.footer.children.flatMap((c) => c.parts.map((p) => [p, c.id])));

/* ── Selection ──
   { kind: "area", area }            (Header, Footer, Announcement bar, Navigation bar)
   { kind: "areaItem", area, item }  (Header › Logo, Footer › Columns)
   { kind: "section", id } · { kind: "sectionPart", id, part } · { kind: "block", id, blockId }
   (section ke blocks: Featured products ke apne tabs, slides …) · { kind: "productBlock", ... } */

const ANCHOR_AREA = { "a:announcement": "announcement", "a:header": "header", "a:nav": "nav", "a:filters": "filters", "a:footer": "footer" };

/** Selection → preview me kaun sa element highlight ho (element key) */
export function selectionKey(sel, pageScope = "home") {
  if (!sel) return null;
  if (sel.kind === "area") return partKey("*", AREAS[sel.area].anchor, AREAS[sel.area].root);
  if (sel.kind === "areaItem") {
    const item = AREAS[sel.area].children.find((c) => c.id === sel.item);
    return partKey("*", AREAS[sel.area].anchor, item?.parts?.[0] || sel.item);
  }
  if (sel.kind === "sectionPart") return partKey(pageScope, `s:${sel.id}`, sel.part);
  return null;
}

/** Preview click (element key) → list selection (ya null) */
export function selectionFromKey(key) {
  const [, anchor, path = ""] = String(key || "").split("~");
  const part = path.startsWith("@") ? path.slice(1) : null;
  const area = ANCHOR_AREA[anchor];
  if (area) {
    if (!part || part === AREAS[area].root) return { kind: "area", area };
    if (area === "header" && AREAS.header.children.some((c) => c.id === part)) return { kind: "areaItem", area, item: part };
    if (area === "footer" && FOOTER_PART_ITEM[part]) return { kind: "areaItem", area, item: FOOTER_PART_ITEM[part] };
    return { kind: "area", area };
  }
  if (anchor?.startsWith("s:")) {
    const id = anchor.slice(2);
    const m = /^product:(info|below):([a-z0-9_-]+)$/.exec(id);
    if (m) return { kind: "productBlock", zone: m[1], id: m[2] };
    return part && SECTION_PARTS[part] ? { kind: "sectionPart", id, part } : { kind: "section", id };
  }
  return null;
}

/** Control ki element key */
export const controlKey = (sel, part, pageScope = "home") =>
  sel.kind === "sectionPart" || sel.kind === "section" ? partKey(pageScope, `s:${sel.id}`, part) : partKey("*", AREAS[sel.area].anchor, part);
