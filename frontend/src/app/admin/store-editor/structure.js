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
// Text ka basic set: size · thickness · color · letter case
const TEXT = (part, size, range = [8, 40]) => [
  S(part, "fontSize", "Text size", { fallback: size, range }),
  S(part, "fontWeight", "Thickness"),
  S(part, "color", "Color"),
  S(part, "textTransform", "Letter case"),
];
// Jagah thodi khiskao (asli layout wahi rehta hai) + dikhao / chhupao
// mx = surface (card / section / bar) ki width ka % · y = px — dono ki hadd preview naap kar deta hai (surface se bahar nahi)
const MOVE = (part) => [S(part, "mx", "Move left / right", { fallback: 0 }), S(part, "y", "Move up / down", { fallback: 0 })];
const HIDE = (part) => S(part, "hidden", "Show");
// Popup ka ek element = list ki ek entry (part id hi item id)
// Popups: andar ki jagah (padding) — horizontal = left & right, vertical = top & bottom
const GAP_H = (part, label = "Horizontal gap (inside)") => ({ part, prop: "padding", sides: ["l", "r"], label, range: [0, 48] });
const GAP_V = (part, label = "Vertical gap (inside)") => ({ part, prop: "padding", sides: ["t", "b"], label, range: [0, 48] });
const ONE = (part, label, controls) => ({ id: part, label, parts: [part], controls });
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
      { setting: ["filters", "side"], label: "Sidebar side" },
      S("bar", "width", "Width", { fallback: 260, range: [180, 420] }),
      S("bar", "background", "Background color"),
      S("bar", "radius", "Rounded corners", { fallback: 16, range: [0, 32] }),
      S("bar", "borderColor", "Border color"),
      S("bar", "shadow", "Shadow"),
    ],
    children: [
      { id: "heading", label: "Heading “Filter”", parts: ["heading"], controls: [...TEXT("heading", 16, [10, 32]), ...MOVE("heading"), HIDE("heading")] },
      { id: "titles", label: "Filter titles", parts: ["title"], controls: [...TEXT("title", 12, [10, 24]), ...MOVE("title")] },
      { id: "options", label: "Options", parts: ["option"], controls: [...TEXT("option", 13, [10, 22]), ...MOVE("option")] },
      {
        id: "checkbox",
        label: "Checkboxes",
        parts: ["checkbox"],
        controls: [S("checkbox", "scale", "Size"), S("checkbox", "radius", "Rounded corners", { fallback: 4, range: [0, 10] }), S("checkbox", "borderColor", "Border color"), HIDE("checkbox")],
      },
    ],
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
  // ── Popups (drawers) — editor me chuno to preview khud khol deta hai (storefront/EditorDrawerOpener.js) ──
  // Har element ki apni entry: click karo to right side sirf USI ki controls (pehle groups the → sab dikhte the)
  cart: {
    label: "Cart drawer",
    anchor: "a:cart",
    root: "bar",
    controls: [
      S("bar", "background", "Background color"),
      S("bar", "color", "Text color"),
      S("bar", "width", "Width (desktop)", { fallback: 420, range: [320, 640] }),
    ],
    children: [
      ONE("title", "Title", [...TEXT("title", 16, [12, 28]), HIDE("title")]),
      ONE("badge", "Item count", [S("badge", "background", "Background color"), S("badge", "color", "Text color"), S("badge", "fontSize", "Text size", { fallback: 12, range: [9, 20] }), HIDE("badge")]),
      ONE("close", "Close button", [S("close", "scale", "Size"), S("close", "color", "Color"), S("close", "background", "Background color")]),
      ONE("lineItem", "Item rows", [
        S("lineItem", "background", "Background color"),
        S("lineItem", "radius", "Rounded corners", { fallback: 0, range: [0, 24] }),
        S("lineItem", "borderColor", "Border color"),
        GAP_V("lineItem", "Vertical gap (row height)"),
        GAP_H("lineItem", "Horizontal gap (row sides)"),
        S("lineItem", "gapX", "Gap between image, name and price", { fallback: 8, range: [0, 40] }),
      ]),
      ONE("lineImage", "Item images", [S("lineImage", "scale", "Size"), S("lineImage", "radius", "Rounded corners", { fallback: 8, range: [0, 32] }), S("lineImage", "background", "Background color"), HIDE("lineImage")]),
      ONE("lineName", "Item names", [...TEXT("lineName", 14, [10, 22]), ...MOVE("lineName")]),
      ONE("price", "Prices", [...TEXT("price", 14, [10, 24]), ...MOVE("price")]),
      ONE("quantity", "Quantity box", [S("quantity", "background", "Background color"), S("quantity", "color", "Text color"), S("quantity", "borderColor", "Border color"), S("quantity", "radius", "Rounded corners", { fallback: 6, range: [0, 20] }), S("quantity", "scale", "Size")]),
      ONE("iconButton", "Remove button", [S("iconButton", "scale", "Size"), S("iconButton", "color", "Color"), S("iconButton", "background", "Background color"), HIDE("iconButton")]),
      ONE("summaryRow", "Subtotal / shipping / tax", [S("summaryRow", "fontSize", "Text size", { fallback: 14, range: [10, 20] }), S("summaryRow", "color", "Text color"), S("summaryRow", "fontWeight", "Thickness")]),
      ONE("total", "Total", [S("total", "fontSize", "Text size", { fallback: 16, range: [12, 28] }), S("total", "color", "Color"), S("total", "fontWeight", "Thickness")]),
      ONE("primaryButton", "Checkout button", [
        S("primaryButton", "background", "Button color"),
        S("primaryButton", "color", "Text color"),
        S("primaryButton", "fontSize", "Text size", { fallback: 14, range: [10, 22] }),
        S("primaryButton", "radius", "Rounded corners", { fallback: 8, range: [0, 30] }),
        S("primaryButton", "height", "Height", { fallback: 44, range: [32, 64] }),
        GAP_H("primaryButton"),
      ]),
      ONE("pageText", "Messages", [S("pageText", "fontSize", "Text size", { fallback: 13, range: [10, 20] }), S("pageText", "color", "Color"), HIDE("pageText")]),
      ONE("emptyState", "Empty cart box", [S("emptyState", "background", "Background color"), S("emptyState", "color", "Text color"), GAP_H("emptyState"), GAP_V("emptyState")]),
      ONE("secondaryButton", "“Start shopping” button", [S("secondaryButton", "background", "Button color"), S("secondaryButton", "color", "Text color"), S("secondaryButton", "borderColor", "Border color"), S("secondaryButton", "radius", "Rounded corners", { fallback: 8, range: [0, 30] }), GAP_H("secondaryButton"), GAP_V("secondaryButton")]),
    ],
  },
  quickbuy: {
    label: "Options popup (View options)",
    anchor: "a:quickbuy",
    root: "bar",
    controls: [
      S("bar", "background", "Background color"),
      S("bar", "color", "Text color"),
      S("bar", "width", "Width (desktop)", { fallback: 420, range: [320, 640] }),
    ],
    children: [
      ONE("title", "Product title", [...TEXT("title", 16, [12, 28]), HIDE("title")]),
      ONE("subtitle", "Selected option line", [S("subtitle", "fontSize", "Text size", { fallback: 12, range: [9, 20] }), S("subtitle", "color", "Color"), HIDE("subtitle")]),
      ONE("close", "Close button", [S("close", "scale", "Size"), S("close", "color", "Color"), S("close", "background", "Background color")]),
      ONE("label", "Labels (Options, Quantity)", [...TEXT("label", 12, [9, 20])]),
      ONE("option", "Option cards", [
        S("option", "background", "Background color"),
        S("option", "borderColor", "Border color"),
        S("option", "radius", "Rounded corners", { fallback: 10, range: [0, 24] }),
        GAP_H("option"),
        GAP_V("option"),
        S("option", "gapX", "Gap between image, name and price", { fallback: 12, range: [0, 40] }),
        { part: "option", prop: "margin", sides: ["b"], label: "Vertical gap between options", range: [0, 32] },
      ]),
      ONE("optionImage", "Option images", [S("optionImage", "scale", "Size"), S("optionImage", "radius", "Rounded corners", { fallback: 8, range: [0, 24] }), HIDE("optionImage")]),
      ONE("optionName", "Option names", [...TEXT("optionName", 14, [10, 22])]),
      ONE("optionPrice", "Option prices", [...TEXT("optionPrice", 14, [10, 22])]),
      ONE("quantity", "Quantity box", [S("quantity", "background", "Background color"), S("quantity", "color", "Text color"), S("quantity", "borderColor", "Border color"), S("quantity", "radius", "Rounded corners", { fallback: 8, range: [0, 20] })]),
      ONE("total", "Total", [S("total", "fontSize", "Text size", { fallback: 18, range: [12, 32] }), S("total", "color", "Color"), S("total", "fontWeight", "Thickness")]),
      ONE("primaryButton", "Add to cart button", [
        S("primaryButton", "background", "Button color"),
        S("primaryButton", "color", "Text color"),
        S("primaryButton", "fontSize", "Text size", { fallback: 14, range: [10, 22] }),
        S("primaryButton", "radius", "Rounded corners", { fallback: 8, range: [0, 30] }),
        S("primaryButton", "height", "Height", { fallback: 44, range: [32, 64] }),
        GAP_H("primaryButton"),
        S("buttonRow", "gapX", "Horizontal gap between the two buttons", { fallback: 8, range: [0, 40] }),
      ]),
      ONE("secondaryButton", "Buy now button", [
        S("secondaryButton", "background", "Button color"),
        S("secondaryButton", "color", "Text color"),
        S("secondaryButton", "borderColor", "Border color"),
        S("secondaryButton", "radius", "Rounded corners", { fallback: 8, range: [0, 30] }),
        S("secondaryButton", "height", "Height", { fallback: 44, range: [32, 64] }),
        GAP_H("secondaryButton"),
        S("buttonRow", "gapX", "Horizontal gap between the two buttons", { fallback: 8, range: [0, 40] }),
      ]),
    ],
  },
};

// ── Dropdowns + hamburger sidebar — chuno to preview khud kholta hai (Header.js / HomeNav.js) ──
// Ye header / nav ke andar hain → part naam header ke parts (logo, cart, account, bar, link …) se alag rakhein
const PANEL = (width) => [
  S("panel", "background", "Background color"),
  S("panel", "borderColor", "Border color"),
  S("panel", "radius", "Rounded corners", { fallback: 16, range: [0, 32] }),
  S("panel", "shadow", "Shadow"),
  ...(width ? [S("panel", "width", "Width", width)] : []),
];
const ROW = (part, padding = true) => [
  S(part, "background", "Background color"),
  S(part, "color", "Text color"),
  S(part, "fontSize", "Text size", { fallback: 13, range: [10, 22] }),
  S(part, "fontWeight", "Thickness"),
  S(part, "radius", "Rounded corners", { fallback: 12, range: [0, 24] }),
  ...(padding ? [GAP_V(part, "Row height (inside gap)"), GAP_H(part, "Row sides (inside gap)")] : []),
];
const ICON_BOX = (part) => [S(part, "scale", "Size"), S(part, "color", "Icon color"), S(part, "background", "Background color"), S(part, "radius", "Rounded corners", { fallback: 8, range: [0, 24] }), S(part, "borderColor", "Border color"), HIDE(part)];

AREAS.profilemenu = {
  label: "Profile menu",
  anchor: "a:profilemenu",
  root: "panel",
  controls: PANEL({ fallback: 240, range: [180, 400] }),
  children: [
    ONE("top", "Name box", [S("top", "background", "Background color"), S("top", "borderColor", "Line color"), GAP_V("top"), GAP_H("top")]),
    ONE("name", "Customer name", [...TEXT("name", 14, [10, 24]), HIDE("name")]),
    ONE("email", "Email", [S("email", "fontSize", "Text size", { fallback: 12, range: [9, 20] }), S("email", "color", "Color"), HIDE("email")]),
    ONE("item", "Links (My account, My orders)", ROW("item")),
    ONE("itemIcon", "Link icons", [S("itemIcon", "scale", "Size"), S("itemIcon", "color", "Icon color"), HIDE("itemIcon")]),
    ONE("divider", "Divider line", [S("divider", "background", "Color"), HIDE("divider")]),
    ONE("logout", "Logout button", ROW("logout")),
  ],
};
AREAS.navmenu = {
  label: "Dropdown menus (More categories, menu links)",
  anchor: "a:navmenu",
  root: "panel",
  controls: PANEL(),
  children: [
    ONE("heading", "Heading", [...TEXT("heading", 11, [8, 20]), HIDE("heading")]),
    ONE("item", "Rows / links", ROW("item")),
    ONE("itemIcon", "Category icons", ICON_BOX("itemIcon")),
    ONE("itemName", "Names", [...TEXT("itemName", 13, [10, 22])]),
    ONE("count", "Product counts", [S("count", "fontSize", "Text size", { fallback: 10, range: [8, 18] }), S("count", "color", "Text color"), S("count", "background", "Background color"), HIDE("count")]),
    ONE("itemImage", "Menu images (mega menu)", [S("itemImage", "radius", "Rounded corners", { fallback: 8, range: [0, 24] }), S("itemImage", "borderColor", "Border color"), S("itemImage", "background", "Background color"), HIDE("itemImage")]),
    ONE("viewAll", "“View all” / “All categories” link", [...TEXT("viewAll", 13, [10, 22]), S("viewAll", "background", "Background color"), HIDE("viewAll")]),
  ],
};
AREAS.sidebar = {
  label: "Menu sidebar (hamburger)",
  anchor: "a:sidebar",
  root: "panel",
  controls: [
    S("panel", "background", "Background color"),
    S("panel", "color", "Text color"),
    S("panel", "width", "Width", { fallback: 340, range: [240, 480] }),
  ],
  children: [
    ONE("top", "Top box (logo + store name)", [S("top", "background", "Background color"), S("top", "borderColor", "Line color"), GAP_V("top"), GAP_H("top")]),
    ONE("storeTitle", "Store name", [...TEXT("storeTitle", 14, [10, 28]), HIDE("storeTitle")]),
    ONE("tagline", "Tagline under the name", [...TEXT("tagline", 9, [8, 18]), HIDE("tagline")]),
    ONE("close", "Close button", [S("close", "scale", "Size"), S("close", "color", "Icon color"), S("close", "background", "Background color"), S("close", "borderColor", "Border color")]),
    ONE("loginButton", "Login / sign up button", [S("loginButton", "background", "Button color"), S("loginButton", "color", "Text color"), S("loginButton", "fontSize", "Text size", { fallback: 12, range: [10, 20] }), S("loginButton", "radius", "Rounded corners", { fallback: 8, range: [0, 30] }), S("loginButton", "height", "Height", { fallback: 36, range: [28, 60] })]),
    ONE("tile", "Account tiles", [S("tile", "background", "Background color"), S("tile", "borderColor", "Border color"), S("tile", "radius", "Rounded corners", { fallback: 12, range: [0, 24] }), GAP_V("tile"), HIDE("tile")]),
    ONE("tileIcon", "Tile icons", ICON_BOX("tileIcon")),
    ONE("tileLabel", "Tile names", [...TEXT("tileLabel", 12, [9, 20])]),
    ONE("heading", "Headings (Top categories, Top brands)", [...TEXT("heading", 11, [8, 22]), HIDE("heading")]),
    ONE("item", "Category / brand rows", ROW("item")),
    ONE("itemIcon", "Row icons / logos", ICON_BOX("itemIcon")),
    ONE("itemName", "Row names", [...TEXT("itemName", 14, [10, 22])]),
    ONE("itemMeta", "Product counts", [S("itemMeta", "fontSize", "Text size", { fallback: 10, range: [8, 18] }), S("itemMeta", "color", "Color"), HIDE("itemMeta")]),
    ONE("bottom", "Bottom box", [S("bottom", "background", "Background color"), S("bottom", "borderColor", "Line color"), HIDE("bottom")]),
    ONE("copyright", "Copyright text", [S("copyright", "fontSize", "Text size", { fallback: 10, range: [8, 18] }), S("copyright", "color", "Color"), HIDE("copyright")]),
  ],
};

export const TOP_AREAS = ["announcement", "header", "nav"];
// Har page par list ke neeche "Popups & menus"
export const POPUP_AREAS = ["cart", "quickbuy", "profilemenu", "navmenu", "sidebar"];

// Tabs ka style — har tab button "tab" part hai → ek control sab tabs par ek saath lagta hai
// (tabActive = abhi khula tab, tabLine = uske neeche ki line, tabs = poori row)
export const TAB_STYLE = [
  S("tab", "fontSize", "Text size", { fallback: 11, range: [9, 24] }),
  S("tab", "fontWeight", "Thickness"),
  S("tab", "textTransform", "Letter case"),
  S("tab", "color", "Text color"),
  S("tabActive", "color", "Selected tab text color"),
  S("tabLine", "background", "Selected tab line color"),
  S("tabs", "gapX", "Gap between tabs", { fallback: 12, range: [0, 48] }),
];
const TAB_PARTS = ["tab", "tabActive", "tabLine"];

// ── Section parts (sections ke andar jo [data-sf-part] milein) ──
export const SECTION_PARTS = {
  heading: { label: "Heading", controls: [{ sectionSetting: "heading" }, S("heading", "fontSize", "Text size", { fallback: 24, range: [12, 64] }), S("heading", "color", "Color"), S("heading", "textAlign", "Alignment")] },
  text: { label: "Text", controls: [{ sectionSetting: "subheading" }, S("text", "fontSize", "Text size", { fallback: 14, range: [10, 32] }), S("text", "color", "Color"), S("text", "textAlign", "Alignment")] },
  tabs: {
    label: "Tabs",
    controls: [{ sectionSetting: "tabs" }, ...TAB_STYLE],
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
  // Product card ke andar ke hisse — ek badlo to section ke SAARE cards badalte hain
  cardImage: { label: "Product image", controls: [S("cardImage", "height", "Image height", { fallback: 224, range: [100, 500] }), S("cardImage", "radius", "Rounded corners", { fallback: 0, range: [0, 40] }), S("cardImage", "background", "Background color")] },
  cardBrand: { label: "Brand name", controls: [...TEXT("cardBrand", 10, [8, 24]), ...MOVE("cardBrand"), HIDE("cardBrand")] },
  cardName: { label: "Product name", controls: [...TEXT("cardName", 13, [9, 28]), S("cardName", "textAlign", "Alignment"), ...MOVE("cardName"), HIDE("cardName")] },
  cardRating: { label: "Rating stars", controls: [S("cardRating", "scale", "Size"), S("cardRating", "color", "Text color"), ...MOVE("cardRating"), HIDE("cardRating")] },
  cardPrice: { label: "Price", controls: [...TEXT("cardPrice", 15, [10, 32]), ...MOVE("cardPrice"), HIDE("cardPrice")] },
  cardButton: {
    label: "Add to cart button",
    controls: [
      S("cardButton", "background", "Button color"),
      S("cardButton", "color", "Text color"),
      S("cardButton", "fontSize", "Text size", { fallback: 13, range: [9, 22] }),
      S("cardButton", "radius", "Rounded corners", { fallback: 8, range: [0, 30] }),
      HIDE("cardButton"),
    ],
  },
  cardDeal: {
    label: "Deal label",
    controls: [
      S("cardDeal", "scale", "Size"),
      S("cardDeal", "fontSize", "Text size", { fallback: 9, range: [7, 20] }),
      S("cardDeal", "color", "Text color"),
      S("cardDeal", "background", "Background color"),
      S("cardDeal", "radius", "Rounded corners", { fallback: 10, range: [0, 20] }),
      ...MOVE("cardDeal"),
      HIDE("cardDeal"),
    ],
  },
  cardBadge: { label: "Badges (discount, stock)", controls: [S("cardBadge", "scale", "Size"), ...MOVE("cardBadge"), HIDE("cardBadge")] },
  cardWishlist: { label: "Wishlist heart", controls: [S("cardWishlist", "scale", "Size"), S("cardWishlist", "color", "Color"), S("cardWishlist", "background", "Background color"), HIDE("cardWishlist")] },
  image: { label: "Image", controls: [S("image", "radius", "Rounded corners", { fallback: 12, range: [0, 60] }), S("image", "height", "Height", { fallback: 360, range: [120, 900] })] },
};
export const SECTION_PART_ORDER = ["heading", "text", "tabs", "button", "card", "image"];
// "Cards ▸" ke andar (sirf jo is section me mile)
export const CARD_PARTS = ["cardImage", "cardBadge", "cardWishlist", "cardBrand", "cardName", "cardRating", "cardPrice", "cardDeal", "cardButton"];

// Area ke DOM parts → list ka item (footer, filters: { title: "titles" } …)
const PART_ITEM = Object.fromEntries(
  ["footer", "filters", "cart", "quickbuy", "profilemenu", "navmenu", "sidebar"].map((area) => [area, Object.fromEntries(AREAS[area].children.flatMap((c) => c.parts.map((p) => [p, c.id])))]),
);

// ── Page parts (product / category / cart / checkout … — <main> ke andar, section ke bahar) ──
// Ek part badlo → us page type ke HAR page par (har product page, har category page …)
const TEXTX = (part, size, range) => [...TEXT(part, size, range), S(part, "textAlign", "Alignment"), ...MOVE(part), HIDE(part)];
const BUTTON = (part, size = 14) => [
  S(part, "background", "Button color"),
  S(part, "color", "Text color"),
  S(part, "fontSize", "Text size", { fallback: size, range: [10, 24] }),
  S(part, "fontWeight", "Thickness"),
  S(part, "radius", "Rounded corners", { fallback: 8, range: [0, 40] }),
  S(part, "borderColor", "Border color"),
  S(part, "height", "Height", { fallback: 44, range: [28, 72] }),
  ...MOVE(part),
  HIDE(part),
];
const BOX = (part) => [
  S(part, "background", "Background color"),
  S(part, "radius", "Rounded corners", { fallback: 12, range: [0, 40] }),
  S(part, "borderColor", "Border color"),
  S(part, "shadow", "Shadow"),
  { part, prop: "padding", sides: ["t", "r", "b", "l"], label: "Inner space", range: [0, 64] },
  HIDE(part),
];
const PICTURE = (part, height) => [
  ...(height ? [S(part, "height", "Height", { fallback: height, range: [60, 900] })] : []),
  S(part, "radius", "Rounded corners", { fallback: 8, range: [0, 40] }),
  S(part, "borderColor", "Border color"),
  S(part, "background", "Background color"),
  HIDE(part),
];

export const PAGE_PARTS = {
  breadcrumb: { label: "Breadcrumb", controls: [S("breadcrumb", "fontSize", "Text size", { fallback: 12, range: [9, 20] }), S("breadcrumb", "color", "Color"), ...MOVE("breadcrumb"), HIDE("breadcrumb")] },
  pageTitle: { label: "Page title", controls: TEXTX("pageTitle", 24, [14, 64]) },
  brand: { label: "Brand name", controls: TEXTX("brand", 12, [9, 28]) },
  rating: { label: "Rating", controls: [S("rating", "scale", "Size"), S("rating", "color", "Text color"), ...MOVE("rating"), HIDE("rating")] },
  price: { label: "Price", controls: TEXTX("price", 20, [10, 48]) },
  oldPrice: { label: "Old price", controls: TEXTX("oldPrice", 14, [9, 32]) },
  discount: { label: "Discount", controls: [...TEXT("discount", 12, [9, 28]), S("discount", "background", "Background color"), ...MOVE("discount"), HIDE("discount")] },
  stock: { label: "Stock status", controls: [...TEXT("stock", 12, [9, 24]), S("stock", "background", "Background color"), ...MOVE("stock"), HIDE("stock")] },
  gallery: { label: "Main image", controls: PICTURE("gallery", 480) },
  thumb: { label: "Thumbnails", controls: [S("thumb", "scale", "Size"), ...PICTURE("thumb")] },
  label: { label: "Field labels", controls: TEXTX("label", 13, [9, 24]) },
  optionButton: { label: "Option buttons", controls: BUTTON("optionButton", 13) },
  // Checkout delivery / payment option cards ke andar ke hisse
  optionTitle: { label: "Option names", controls: TEXTX("optionTitle", 14, [10, 24]) },
  optionText: { label: "Option details", controls: TEXTX("optionText", 12, [9, 20]) },
  optionIcon: {
    label: "Option icons",
    controls: [
      S("optionIcon", "scale", "Size"),
      S("optionIcon", "color", "Icon color"),
      S("optionIcon", "background", "Background color"),
      S("optionIcon", "radius", "Rounded corners", { fallback: 8, range: [0, 24] }),
      S("optionIcon", "borderColor", "Border color"),
      HIDE("optionIcon"),
    ],
  },
  optionCheck: { label: "Option select circles", controls: [S("optionCheck", "scale", "Size"), S("optionCheck", "borderColor", "Border color"), HIDE("optionCheck")] },
  notice: {
    label: "Notice boxes (free shipping, cancelled order …)",
    controls: [
      S("notice", "background", "Background color"),
      S("notice", "color", "Text color"),
      S("notice", "borderColor", "Border color"),
      S("notice", "fontSize", "Text size", { fallback: 12, range: [9, 22] }),
      S("notice", "fontWeight", "Thickness"),
      S("notice", "radius", "Rounded corners", { fallback: 12, range: [0, 30] }),
      { part: "notice", prop: "padding", sides: ["t", "r", "b", "l"], label: "Inner space", range: [0, 40] },
      HIDE("notice"),
    ],
  },
  noticeText: { label: "Notice text", controls: TEXTX("noticeText", 12, [9, 22]) },
  infoBox: { label: "Info boxes (bank / card details, tips, store replies)", controls: BOX("infoBox") },
  infoTitle: { label: "Info box titles", controls: TEXTX("infoTitle", 12, [9, 22]) },
  infoText: { label: "Info box text", controls: TEXTX("infoText", 12, [9, 20]) },
  paymentCard: { label: "Card picture", controls: [S("paymentCard", "scale", "Size"), S("paymentCard", "radius", "Rounded corners", { fallback: 24, range: [0, 40] }), S("paymentCard", "shadow", "Shadow"), HIDE("paymentCard")] },
  quantity: { label: "Quantity box", controls: [S("quantity", "background", "Background color"), S("quantity", "color", "Text color"), S("quantity", "radius", "Rounded corners", { fallback: 8, range: [0, 30] }), S("quantity", "borderColor", "Border color"), S("quantity", "scale", "Size"), HIDE("quantity")] },
  primaryButton: { label: "Main button", controls: BUTTON("primaryButton") },
  secondaryButton: { label: "Second button", controls: BUTTON("secondaryButton") },
  iconButton: { label: "Icon buttons", controls: [S("iconButton", "scale", "Size"), S("iconButton", "color", "Icon color"), S("iconButton", "background", "Background color"), S("iconButton", "radius", "Rounded corners", { fallback: 999, range: [0, 30] }), HIDE("iconButton")] },
  deal: { label: "Deal boxes", controls: BOX("deal") },
  tabs: { label: "Tabs", controls: [S("tabs", "fontSize", "Text size", { fallback: 14, range: [10, 24] }), S("tabs", "color", "Text color"), S("tabs", "gapX", "Gap between tabs", { fallback: 12, range: [0, 48] }), HIDE("tabs")] },
  sectionTitle: { label: "Box titles", controls: TEXTX("sectionTitle", 16, [11, 40]) },
  pageText: { label: "Text", controls: TEXTX("pageText", 14, [10, 28]) },
  link: { label: "Links", controls: [...TEXT("link", 13, [10, 24]), HIDE("link")] },
  badge: { label: "Badges", controls: [...TEXT("badge", 11, [8, 20]), S("badge", "background", "Background color"), S("badge", "radius", "Rounded corners", { fallback: 999, range: [0, 20] }), HIDE("badge")] },
  toolbar: { label: "Toolbar", controls: BOX("toolbar") },
  input: { label: "Form fields", controls: [S("input", "background", "Background color"), S("input", "color", "Text color"), S("input", "borderColor", "Border color"), S("input", "radius", "Rounded corners", { fallback: 8, range: [0, 30] }), S("input", "height", "Height", { fallback: 40, range: [28, 64] }), S("input", "fontSize", "Text size", { fallback: 14, range: [10, 22] })] },
  lineItem: { label: "Item rows", controls: BOX("lineItem") },
  lineImage: { label: "Item images", controls: [S("lineImage", "scale", "Size"), ...PICTURE("lineImage")] },
  lineName: { label: "Item names", controls: TEXTX("lineName", 14, [10, 28]) },
  lineBrand: { label: "Item brand", controls: TEXTX("lineBrand", 10, [8, 22]) },
  lineVariant: { label: "Item options (size, color …)", controls: TEXTX("lineVariant", 12, [9, 22]) },
  lineQty: { label: "Item quantity", controls: [...TEXT("lineQty", 11, [8, 22]), S("lineQty", "background", "Background color"), ...MOVE("lineQty"), HIDE("lineQty")] },
  lineStatus: { label: "Item savings / free items", controls: TEXTX("lineStatus", 11, [8, 22]) },
  summaryRow: { label: "Summary rows", controls: [...TEXT("summaryRow", 14, [10, 24]), HIDE("summaryRow")] },
  total: { label: "Total", controls: [...TEXT("total", 16, [11, 36]), S("total", "background", "Background color")] },
  image: { label: "Images", controls: PICTURE("image") },
  panel: { label: "Boxes", controls: BOX("panel") },
  sidebar: { label: "Sidebar", controls: BOX("sidebar") },
  emptyState: { label: "Empty message", controls: BOX("emptyState") },
  // ── Customer account (My Profile / Orders / Reviews / Wishlist / Address / Setting) ──
  panelHeader: {
    label: "Box headers",
    controls: [S("panelHeader", "background", "Background color"), S("panelHeader", "borderColor", "Line color"), GAP_V("panelHeader"), GAP_H("panelHeader")],
  },
  subtitle: { label: "Box subtitles", controls: TEXTX("subtitle", 11, [9, 20]) },
  accentLine: { label: "Colored line on top of boxes", controls: [S("accentLine", "background", "Color"), HIDE("accentLine")] },
  iconBox: {
    label: "Icons",
    controls: [
      S("iconBox", "scale", "Size"),
      S("iconBox", "color", "Icon color"),
      S("iconBox", "background", "Background color"),
      S("iconBox", "radius", "Rounded corners", { fallback: 10, range: [0, 30] }),
      HIDE("iconBox"),
    ],
  },
  identity: { label: "Profile box (sidebar)", controls: [S("identity", "background", "Background color"), S("identity", "borderColor", "Line color"), GAP_V("identity"), GAP_H("identity")] },
  avatar: { label: "Profile picture", controls: [S("avatar", "scale", "Size"), S("avatar", "radius", "Rounded corners", { fallback: 999, range: [0, 40] }), S("avatar", "borderColor", "Border color"), HIDE("avatar")] },
  userName: { label: "Customer name", controls: TEXTX("userName", 16, [10, 32]) },
  userEmail: { label: "Customer email", controls: TEXTX("userEmail", 11, [9, 20]) },
  statusPill: {
    label: "Status labels (Active, order status …)",
    controls: [S("statusPill", "fontSize", "Text size", { fallback: 11, range: [8, 18] }), S("statusPill", "radius", "Rounded corners", { fallback: 999, range: [0, 20] }), S("statusPill", "scale", "Size"), HIDE("statusPill")],
  },
  navItem: {
    label: "Menu items",
    controls: [
      S("navItem", "color", "Text color"),
      S("navItem", "background", "Background color"),
      S("navItem", "fontSize", "Text size", { fallback: 13, range: [10, 22] }),
      S("navItem", "fontWeight", "Thickness"),
      S("navItem", "radius", "Rounded corners", { fallback: 12, range: [0, 24] }),
      GAP_V("navItem", "Row height (inside gap)"),
    ],
  },
  navActive: {
    label: "Selected menu item",
    controls: [S("navActive", "background", "Background color"), S("navActive", "color", "Text color"), S("navActive", "fontWeight", "Thickness"), S("navActive", "radius", "Rounded corners", { fallback: 12, range: [0, 24] }), S("navActive", "shadow", "Shadow")],
  },
  divider: { label: "Divider lines", controls: [S("divider", "background", "Color"), HIDE("divider")] },
  logoutButton: { label: "Logout button", controls: [S("logoutButton", "color", "Text color"), S("logoutButton", "background", "Background color"), S("logoutButton", "fontSize", "Text size", { fallback: 13, range: [10, 22] }), S("logoutButton", "radius", "Rounded corners", { fallback: 12, range: [0, 24] }), HIDE("logoutButton")] },
  linkRow: { label: "Link rows (quick actions, details, perks)", controls: [S("linkRow", "background", "Background color"), S("linkRow", "radius", "Rounded corners", { fallback: 12, range: [0, 24] }), GAP_V("linkRow", "Row height (inside gap)"), GAP_H("linkRow", "Row sides (inside gap)"), HIDE("linkRow")] },
  stat: { label: "Stat tiles", controls: BOX("stat") },
  statValue: { label: "Stat numbers", controls: TEXTX("statValue", 16, [10, 36]) },
  statLabel: { label: "Stat names", controls: TEXTX("statLabel", 9, [8, 18]) },
  addressCard: { label: "Address cards", controls: BOX("addressCard") },
  orderCard: { label: "Order cards", controls: BOX("orderCard") },
  orderMeta: { label: "Order details (number, date, payment)", controls: TEXTX("orderMeta", 14, [10, 22]) },
  progress: { label: "Order progress steps", controls: [S("progress", "scale", "Size"), HIDE("progress")] },
  dangerButton: { label: "Delete / cancel buttons", controls: BUTTON("dangerButton", 13) },
  pagination: { label: "Pagination", controls: [S("pagination", "fontSize", "Text size", { fallback: 13, range: [10, 22] }), S("pagination", "color", "Text color"), ...MOVE("pagination"), HIDE("pagination")] },
  // Shared components (SectionHeading, ProductCard) page par bhi
  heading: { label: "Heading", controls: TEXTX("heading", 22, [12, 64]) },
  text: { label: "Heading subtitle", controls: TEXTX("text", 14, [10, 32]) },
  button: { label: "“View all” links", controls: SECTION_PARTS.button.controls },
  card: SECTION_PARTS.card,
  ...Object.fromEntries(CARD_PARTS.map((p) => [p, SECTION_PARTS[p]])),
};
// List ka order (sirf jo page par milein); cards ke hisse "Product cards ▸" ke andar
export const PAGE_PART_ORDER = Object.keys(PAGE_PARTS).filter((p) => !CARD_PARTS.includes(p));

/* ── Selection ──
   { kind: "area", area }            (Header, Footer, Announcement bar, Navigation bar)
   { kind: "areaItem", area, item }  (Header › Logo, Footer › Columns)
   { kind: "section", id } · { kind: "sectionPart", id, part } · { kind: "block", id, blockId }
   (section ke blocks: Featured products ke apne tabs, slides …) · { kind: "productBlock", ... } */

const ANCHOR_AREA = { "a:announcement": "announcement", "a:header": "header", "a:nav": "nav", "a:filters": "filters", "a:footer": "footer", "a:cart": "cart", "a:quickbuy": "quickbuy", "a:profilemenu": "profilemenu", "a:navmenu": "navmenu", "a:sidebar": "sidebar" };

/** Selection → preview me kaun sa element highlight ho (element key) */
export function selectionKey(sel, pageScope = "home") {
  if (!sel) return null;
  if (sel.kind === "area") return partKey("*", AREAS[sel.area].anchor, AREAS[sel.area].root);
  if (sel.kind === "areaItem") {
    const item = AREAS[sel.area].children.find((c) => c.id === sel.item);
    return partKey("*", AREAS[sel.area].anchor, item?.parts?.[0] || sel.item);
  }
  if (sel.kind === "sectionPart") return partKey(pageScope, `s:${sel.id}`, sel.part);
  if (sel.kind === "pagePart") return partKey(sel.scope, "a:main", sel.part);
  // Apna tab (block) → preview me tabs highlight (jin sections me tabs nahi, wahan kuch nahi milta)
  if (sel.kind === "block") return partKey(pageScope, `s:${sel.id}`, "tab");
  return null;
}

/** Preview click (element key) → list selection (ya null) */
export function selectionFromKey(key) {
  const [scope, anchor, path = ""] = String(key || "").split("~");
  const part = path.startsWith("@") ? path.slice(1) : null;
  // Page ka apna part (product / cart / checkout … page)
  if (anchor === "a:main") return part && PAGE_PARTS[part] && scope && scope !== "*" ? { kind: "pagePart", scope, part } : null;
  const area = ANCHOR_AREA[anchor];
  if (area) {
    if (!part || part === AREAS[area].root) return { kind: "area", area };
    if (area === "header" && AREAS.header.children.some((c) => c.id === part)) return { kind: "areaItem", area, item: part };
    if (PART_ITEM[area]?.[part]) return { kind: "areaItem", area, item: PART_ITEM[area][part] };
    return { kind: "area", area };
  }
  if (anchor?.startsWith("s:")) {
    const id = anchor.slice(2);
    const m = /^product:(info|below):([a-z0-9_-]+)$/.exec(id);
    // Block ke andar page part (box title, text …) → wahi page part; warna poora block
    if (m && part && PAGE_PARTS[part]) return { kind: "pagePart", scope, part };
    if (m) return { kind: "productBlock", zone: m[1], id: m[2] };
    if (TAB_PARTS.includes(part)) return { kind: "sectionPart", id, part: "tabs" };
    return part && SECTION_PARTS[part] ? { kind: "sectionPart", id, part } : { kind: "section", id };
  }
  return null;
}

/** Control ki element key */
export const controlKey = (sel, part, pageScope = "home") =>
  sel.kind === "pagePart"
    ? partKey(sel.scope, "a:main", part)
    : sel.kind === "sectionPart" || sel.kind === "section" ? partKey(pageScope, `s:${sel.id}`, part) : partKey("*", AREAS[sel.area].anchor, part);

/** Right sidebar me jo controls dikhti hain — restore / dirty check ke liye */
export function controlsOf(selection) {
  if (!selection) return [];
  if (selection.kind === "area") {
    // Parent area → apni + children items ki controls (Header › Logo …)
    const area = AREAS[selection.area];
    if (!area) return [];
    return [...area.controls, ...area.children.flatMap((c) => c.controls)];
  }
  if (selection.kind === "areaItem") {
    return AREAS[selection.area]?.children.find((c) => c.id === selection.item)?.controls || [];
  }
  if (selection.kind === "pagePart") return PAGE_PARTS[selection.part]?.controls || [];
  if (selection.kind === "sectionPart") return SECTION_PARTS[selection.part]?.controls || [];
  return [];
}

/* Parent part → andar ke child parts (DOM me nested data-sf-part).
   Parent "Restore as default" tab enable ho jab koi child edit ho, aur click par sab saaf. */
export const PART_CHILDREN = {
  card: CARD_PARTS,
  // Bundle / checkout / listing boxes — andar image, name, price, buttons …
  panel: [
    "image",
    "badge",
    "lineItem",
    "lineImage",
    "lineName",
    "lineBrand",
    "lineVariant",
    "lineQty",
    "lineStatus",
    "link",
    "price",
    "oldPrice",
    "discount",
    "primaryButton",
    "secondaryButton",
    "iconButton",
    "pageText",
    "sectionTitle",
    "heading",
    "text",
    "button",
    "label",
    "input",
    "quantity",
    "summaryRow",
    "total",
  ],
  lineItem: ["lineImage", "lineName", "lineBrand", "lineVariant", "lineQty", "lineStatus", "price", "oldPrice", "quantity", "iconButton", "badge"],
  deal: ["heading", "text", "price", "oldPrice", "discount", "badge", "primaryButton", "secondaryButton"],
  sidebar: ["label", "input", "link", "pageText", "primaryButton", "secondaryButton"],
  emptyState: ["pageText", "image", "primaryButton", "secondaryButton"],
  toolbar: ["label", "input", "link", "primaryButton", "secondaryButton", "iconButton"],
  tabs: TAB_PARTS,
};

/** Selection ke apne + nested child parts (restore / dirty) */
export function partsForSelection(selection) {
  const parts = new Set();
  for (const control of controlsOf(selection)) {
    if (control.part) parts.add(control.part);
  }
  if (selection?.kind === "pagePart" || selection?.kind === "sectionPart") {
    parts.add(selection.part);
    for (const child of PART_CHILDREN[selection.part] || []) parts.add(child);
    // Nested: panel › lineItem › lineName …
    for (const child of PART_CHILDREN[selection.part] || []) {
      for (const nested of PART_CHILDREN[child] || []) parts.add(nested);
    }
  }
  if (selection?.kind === "sectionPart" && selection.part === "card") {
    for (const child of CARD_PARTS) parts.add(child);
  }
  return [...parts];
}
