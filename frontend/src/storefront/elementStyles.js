/* ==========================================================
   ELEMENT STYLES — store editor "Edit mode" per-element overrides
   ----------------------------------------------------------
   theme.elements = { "<scope>~<anchor>~<path>": { color, background, fontSize, ... } }
     scope  "*" (header/footer/announcement, har page) | pageScope(pathname)
     anchor "s:<sectionId>"  → [data-sf-section="<id>"]  (section ka wrapper div)
            "a:<name>"       → [data-sf-anchor="<name>"] (announcement/header/main/footer)
     path   "div.2/h2.1"     → > div:nth-child(2) > h2:nth-child(1)
   Server par bhi CSS banti hai (SSR, koi flash nahi) → live store par bhi wahi look.
   Backend mirror (validation): backend/utils/elementStyles.js — dono saath badlein.
   ========================================================== */

const SCOPE_RE = /^(?:\*|[a-z0-9_-]{1,40}(?:\/[a-z0-9_-]{1,40}){0,4})$/;
const ANCHOR_RE = /^(?:s:[a-z0-9_:-]{1,60}|a:(?:announcement|header|nav|filters|main|footer|mobilenav|whatsapp|cart|quickbuy|profilemenu|navmenu|sidebar))$/;
// "div.3" = 3rd child; "div.*" = har div child (list ka har item — product cards, category tiles …)
const SEGMENT_RE = /^([a-z][a-z0-9]{0,9})\.([1-9]\d{0,2}|\*)$/;
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
// Named part ("@heading", "@logo") — backend mirror same
export const PART_RE = /^@[a-z][a-zA-Z0-9]{0,30}$/;

/** Part key: "<scope>~<anchor>~@<part>" */
export const partKey = (scope, anchor, part) => `${scope}~${anchor}~@${part}`;
// Anchor se kitne levels neeche tak (product page jaise gehre DOM) — backend mirror same
const MAX_DEPTH = 40;
const MAX_KEY = 600;

// Har page par (scope "*"): header / footer / announcement / mobile bottom nav / WhatsApp button
export const GLOBAL_ANCHORS = ["announcement", "header", "nav", "filters", "footer", "mobilenav", "whatsapp", "cart", "quickbuy", "profilemenu", "navmenu", "sidebar"];

// Editor sliders + backend clamp ranges
export const ELEMENT_RANGES = {
  fontSize: [8, 120],
  radius: [0, 100],
  scale: [50, 200],
  opacity: [0, 100],
  padding: [0, 200],
  margin: [-200, 200],
  width: [16, 2400],
  height: [16, 2400],
  lineHeight: [80, 300], // % of font size (150 → line-height 1.5)
  letterSpacing: [-10, 50], // 1/100 em (5 → 0.05em)
  borderWidth: [0, 20],
  gapX: [0, 120], // items ke beech horizontal gap px
  gapY: [0, 120], // vertical gap px
  x: [-1000, 1000], // position offset (translate) px — purana
  y: [-1000, 1000],
  mx: [-100, 100], // left / right move: surface ki width ka % (cqw — card / section / filters container)
};
export const FONT_WEIGHTS = [300, 400, 500, 600, 700, 800, 900];
export const TEXT_ALIGNS = ["start", "center", "end", "justify"];
// Enum properties (editor buttons + backend allowlist)
export const TEXT_TRANSFORMS = ["none", "uppercase", "lowercase", "capitalize"];
export const TEXT_DECORATIONS = ["none", "underline", "line-through"];
export const BORDER_STYLES = ["solid", "dashed", "dotted"];
export const SHADOWS = ["none", "sm", "md", "lg", "xl"];
export const OBJECT_FITS = ["cover", "contain", "fill"];

/** Pathname → page scope ("home", "product", "pages/about", "orders/_") */
export function pageScope(pathname = "/") {
  const parts = String(pathname || "/")
    .split("?")[0]
    .split("/")
    .filter(Boolean)
    .map((p) => p.toLowerCase());
  if (!parts.length) return "home";
  if (parts[0] === "product") return "product";
  if (parts[0] === "filtering-product") return "category";
  if (parts[0] === "pages" && parts[1]) return `pages/${parts[1].replace(/[^a-z0-9_-]/g, "").slice(0, 40) || "_"}`;
  // ids / numbers / tokens → "_" (ek template ke saare pages ek scope)
  return parts
    .slice(0, 5)
    .map((p) => (/\d/.test(p) || p.length > 40 || /[^a-z0-9_-]/.test(p) ? "_" : p))
    .join("/");
}

const scopeFor = (anchor, scope) => (GLOBAL_ANCHORS.includes(anchor.slice(2)) && anchor.startsWith("a:") ? "*" : scope);

export function parseElementKey(key) {
  if (typeof key !== "string" || key.length > MAX_KEY) return null;
  const [scope, anchor, path, extra] = key.split("~");
  if (extra !== undefined || !SCOPE_RE.test(scope || "") || !ANCHOR_RE.test(anchor || "")) return null;
  // "@logo" → anchor ke andar [data-sf-part="logo"] (naam se, DOM order se nahi — editor ke simple parts)
  if (path?.startsWith("@")) return PART_RE.test(path) ? { scope, anchor, segments: [], part: path.slice(1) } : null;
  const segments = path ? path.split("/") : [];
  if (segments.length > MAX_DEPTH) return null;
  const parsed = [];
  for (const seg of segments) {
    const m = SEGMENT_RE.exec(seg);
    if (!m) return null;
    parsed.push({ tag: m[1], n: m[2] === "*" ? "*" : Number(m[2]) });
  }
  return { scope, anchor, segments: parsed };
}

export function elementSelector(parsed) {
  const base = parsed.anchor.startsWith("s:")
    ? `[data-sf-section="${parsed.anchor.slice(2)}"]`
    : `[data-sf-anchor="${parsed.anchor.slice(2)}"]`;
  // "cardGrid" = cards ka parent (grid / row) — gap wahin lagta hai
  if (parsed.part === "cardGrid") return `${base} :has(> [data-sf-part="card"])`;
  // "tabActive" = abhi khula tab (Featured products) — "tab" se zyada specific, isliye uska color jeetta hai
  if (parsed.part === "tabActive") return `${base} [data-sf-part="tab"][aria-pressed="true"]`;
  // Anchor khud bhi part ho sakta hai (filters sidebar ka <aside>)
  if (parsed.part) return `${base}[data-sf-part="${parsed.part}"], ${base} [data-sf-part="${parsed.part}"]`;
  return parsed.segments.reduce((sel, { tag, n }) => (n === "*" ? `${sel} > ${tag}` : `${sel} > ${tag}:nth-child(${n})`), base);
}

/* ── Repeating lists (product cards, category tiles, brand logos, nav links …) ──
   Ek item select karo → poori list ek saath (key me us level par "tag.*").
   List item = jiske kam az kam 3 bhai same tag + lagbhag same classes wale hon
   (active tab jaisi 1-2 class ka farq chalta hai). */
const MIN_REPEAT = 3;
const classTokens = (el) => new Set((el.getAttribute("class") || "").split(/\s+/).filter(Boolean));
function similar(a, b) {
  if (a.tagName !== b.tagName) return false;
  const ta = classTokens(a);
  const tb = classTokens(b);
  if (!ta.size && !tb.size) return true;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared += 1;
  return shared / Math.max(ta.size, tb.size) >= 0.7;
}
/** el list ka ek item hai? (siblings me ≥3 milte-julte) */
export function isRepeatItem(el) {
  // Header items (logo, search, cart …) alag cheezein hain, list nahi
  if (el?.hasAttribute?.("data-sf-header-item")) return false;
  const parent = el?.parentElement;
  if (!parent || parent.children.length < MIN_REPEAT) return false;
  let count = 0;
  for (const sib of parent.children) {
    if (similar(sib, el)) count += 1;
    if (count >= MIN_REPEAT) return true;
  }
  return false;
}

/** Key kitne elements par lagti hai (list key → saare items) */
export function countForKey(key) {
  const parsed = parseElementKey(key);
  if (!parsed || typeof document === "undefined") return 0;
  try {
    return document.querySelectorAll(elementSelector(parsed)).length;
  } catch {
    return 0;
  }
}

/** Key ke saare elements (list outlines ke liye, max 80) */
export function elementsForKey(key, max = 80) {
  const parsed = parseElementKey(key);
  if (!parsed || typeof document === "undefined") return [];
  try {
    return [...document.querySelectorAll(elementSelector(parsed))].slice(0, max);
  } catch {
    return [];
  }
}

/* ── DOM side (sirf preview iframe me) ── */

/**
 * Hover / click target → editable element (ya null).
 * Editor UI (toolbars, overlay) kabhi nahi. Preview-only section wrapper
 * ([data-section-id], live store par hota hi nahi) → uske andar ka [data-sf-section]
 * — warna uska style live par kisi aur element par lagta.
 */
export function editableTarget(el) {
  if (!el?.closest || el.closest("[data-sf-editor-ui],[data-editor-toolbar]")) return null;
  if (el.hasAttribute("data-section-id")) return el.querySelector(":scope > [data-sf-section]");
  // Icon ke andar ka <path> → poora icon (<svg>)
  const svg = el.closest("svg");
  if (svg) return svg.parentElement?.closest("svg") || svg;
  return el;
}

/* ── Element kind → kaun si properties dikhein (editor panel + preview toolbar) ── */

// Har kind ki properties (ElementPanel isi se groups banata hai)
const TYPO = ["color", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "textTransform", "italic", "textDecoration"];
const BORDER = ["borderWidth", "borderStyle", "borderColor"];
export const KIND_PROPS = {
  text: [...TYPO, "textAlign", "background", "radius", ...BORDER, "padding", "margin", "x", "y", "opacity", "hidden"],
  button: [...TYPO, "background", "radius", ...BORDER, "shadow", "width", "height", "padding", "margin", "scale", "x", "y", "opacity", "hidden"],
  field: ["color", "fontSize", "fontWeight", "background", "radius", ...BORDER, "shadow", "width", "height", "padding", "margin", "x", "y", "opacity", "hidden"],
  icon: ["color", "scale", "background", "radius", "padding", "margin", "x", "y", "opacity", "hidden"],
  image: ["width", "height", "objectFit", "radius", ...BORDER, "shadow", "scale", "margin", "x", "y", "opacity", "hidden"],
  card: ["background", "radius", ...BORDER, "shadow", "width", "height", "padding", "margin", "textAlign", "color", "scale", "x", "y", "opacity", "hidden"],
  box: ["background", "radius", ...BORDER, "shadow", "width", "height", "padding", "margin", "textAlign", "color", "x", "y", "opacity", "hidden"],
  section: ["background", "radius", ...BORDER, "shadow", "padding", "margin", "textAlign", "color", "hidden"],
  area: ["background", "color", ...BORDER, "shadow", "padding"],
};

/* ── Pointer → element (overlays / pointer-events:none / disabled ke peeche bhi) ──
   Sirf click ka e.target kaafi nahi: card ke upar poori "absolute inset-0" link, banner
   par gradient, pointer-events-none label, disabled button — ye sab asli cheez tak
   pahunchne nahi dete the. */
const MEDIA_TAGS_SET = new Set(["img", "picture", "video", "iframe", "canvas", "svg", "input", "textarea", "select"]);
const isContentless = (el) =>
  !el.textContent?.trim() && !el.querySelector?.("img,svg,video,picture,canvas,iframe,input,textarea,select") && !MEDIA_TAGS_SET.has(el.tagName.toLowerCase());
const isInvisible = (cs) => cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0;

/** Khali overlay (koi text / media nahi, absolute / fixed) → iske neeche wali cheez select ho */
function isEmptyOverlay(el) {
  if (!isContentless(el)) return false;
  const cs = window.getComputedStyle(el);
  // CSS background image wala div asli image hai (gradient overlay nahi)
  if (cs.backgroundImage.includes("url(")) return false;
  return cs.position === "absolute" || cs.position === "fixed";
}

/** el ke andar point (x, y) par sabse andar wala dikhne wala element (pointer-events ka farq nahi) */
function deepestAt(el, x, y) {
  let node = el;
  for (let depth = 0; depth < 60; depth += 1) {
    if (node.tagName.toLowerCase() === "svg") return node;
    let next = null;
    // Ulta → DOM me baad wala (upar dikhne wala) pehle
    for (let i = node.children.length - 1; i >= 0; i -= 1) {
      const c = node.children[i];
      if (c.closest("[data-sf-editor-ui],[data-editor-toolbar]")) continue;
      const cs = window.getComputedStyle(c);
      if (isInvisible(cs)) continue;
      const r = c.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      if (isEmptyOverlay(c)) continue;
      next = c;
      break;
    }
    if (!next) return node;
    node = next;
  }
  return node;
}

/** Viewport point → editable element (ya null). Hover + click dono isi se. */
export function elementAtPoint(x, y) {
  const stack = document.elementsFromPoint(x, y);
  for (const el of stack) {
    if (el.closest("[data-sf-editor-ui],[data-editor-toolbar]")) continue;
    if (!el.closest("[data-sf-section],[data-sf-anchor]")) {
      // Store ka koi drawer / modal upar hai → wo select nahi hota, peeche wala bhi nahi
      if (el === document.documentElement || el === document.body || el.id === "user-theme") continue;
      return null;
    }
    if (isEmptyOverlay(el)) continue;
    return editableTarget(deepestAt(el, x, y));
  }
  return null;
}

const MEDIA_TAGS = ["img", "picture", "video", "iframe", "canvas"];
const FIELD_TAGS = ["input", "textarea", "select"];
const INLINE_DISPLAYS = ["inline", "inline-block", "inline-flex", "contents"];

const isTransparent = (c) => !c || c === "transparent" || /rgba\([^)]*,\s*0\)$/.test(c);

/** DOM element → "text" | "button" | "field" | "icon" | "image" | "card" | "box" | "section" | "area" */
export function elementKind(el) {
  if (!el) return "box";
  if (el.hasAttribute("data-sf-section")) return "section";
  if (el.hasAttribute("data-sf-anchor") || el.tagName === "MAIN") return "area";
  const tag = el.tagName.toLowerCase();
  if (tag === "svg") return "icon";
  if (MEDIA_TAGS.includes(tag)) return "image";
  if (FIELD_TAGS.includes(tag)) return "field";
  const cs = window.getComputedStyle(el);
  const hasText = Boolean(el.textContent?.trim());
  // Sirf inline bachche (text, chhota icon) → text jaisa element
  const inlineOnly = [...el.children].every((c) => {
    const t = c.tagName.toLowerCase();
    if (MEDIA_TAGS.includes(t)) return false;
    return t === "svg" || t === "br" || INLINE_DISPLAYS.includes(window.getComputedStyle(c).display);
  });
  const filled = !isTransparent(cs.backgroundColor) || parseFloat(cs.borderTopWidth) > 0;
  if (tag === "button" || ((tag === "a" || el.getAttribute("role") === "button") && hasText && inlineOnly && filled)) return "button";
  if (hasText && inlineOnly) return "text";
  if (!hasText && el.children.length === 1 && MEDIA_TAGS.includes(el.children[0].tagName.toLowerCase())) return "image";
  const boxed = filled || cs.boxShadow !== "none";
  return boxed ? "card" : "box";
}

const TAG_LABELS = {
  h1: "Heading", h2: "Heading", h3: "Heading", h4: "Heading", h5: "Heading", h6: "Heading",
  p: "Paragraph", blockquote: "Quote", li: "List item", label: "Label", figcaption: "Caption", a: "Link",
};
const KIND_LABELS = {
  text: "Text", button: "Button", field: "Input field", icon: "Icon", image: "Image",
  card: "Card", box: "Container", section: "Section", area: "Page area",
};

/** Hover / panel ka naam: "Heading", "Button", "Card", "Image" ... */
export function elementLabel(el, kind = elementKind(el)) {
  if (kind === "area") {
    const a = el.dataset?.sfAnchor;
    return a ? `${a[0].toUpperCase()}${a.slice(1)}` : "Page area";
  }
  if (kind === "text") return TAG_LABELS[el.tagName.toLowerCase()] || "Text";
  return KIND_LABELS[kind] || "Container";
}

/** Element → key ya null (editor UI / portals / anchor ke bahar).
    group: true → list item levels "tag.*" (poori list); false → sirf yahi element */
export function elementKeyFor(el, pathname, { group = false } = {}) {
  el = editableTarget(el);
  if (!el) return null;
  const anchorEl = el.closest("[data-sf-section],[data-sf-anchor]");
  if (!anchorEl) return null;
  const anchor = anchorEl.dataset.sfSection !== undefined ? `s:${anchorEl.dataset.sfSection}` : `a:${anchorEl.dataset.sfAnchor}`;
  if (!ANCHOR_RE.test(anchor)) return null;
  // Naam wala part (logo, heading, card …) → "@part" key (store editor ki simple controls isi par)
  const part = el.getAttribute("data-sf-part");
  if (part && PART_RE.test(`@${part}`)) return `${scopeFor(anchor, pageScope(pathname))}~${anchor}~@${part}`;
  const segments = [];
  let node = el;
  while (node && node !== anchorEl) {
    const parent = node.parentElement;
    if (!parent) return null;
    const index = Array.prototype.indexOf.call(parent.children, node) + 1;
    const tag = node.tagName.toLowerCase();
    if (!/^[a-z][a-z0-9]{0,9}$/.test(tag) || index > 999) return null;
    segments.unshift(group && isRepeatItem(node) ? `${tag}.*` : `${tag}.${index}`);
    node = parent;
  }
  if (segments.length > MAX_DEPTH) return null;
  const key = `${scopeFor(anchor, pageScope(pathname))}~${anchor}~${segments.join("/")}`;
  return parseElementKey(key) ? key : null;
}

/* ── CSS ── */

const px = (n) => `${n}px`;
const SHADOW_CSS = {
  none: "none",
  sm: "0 1px 3px rgba(0,0,0,.10)",
  md: "0 4px 12px rgba(0,0,0,.12)",
  lg: "0 10px 30px rgba(0,0,0,.16)",
  xl: "0 20px 50px rgba(0,0,0,.22)",
};
const ALIGN_CSS = { start: "start", center: "center", end: "end", justify: "justify" };

function styleDeclarations(style, { preview }) {
  const out = [];
  const add = (prop, value) => out.push(`${prop}:${value} !important`);
  if (HEX.test(style.color || "")) add("color", style.color);
  if (HEX.test(style.background || "")) add("background-color", style.background);
  if (Number.isFinite(style.fontSize)) add("font-size", px(style.fontSize));
  if (FONT_WEIGHTS.includes(style.fontWeight)) add("font-weight", String(style.fontWeight));
  if (ALIGN_CSS[style.textAlign]) add("text-align", ALIGN_CSS[style.textAlign]);
  if (Number.isFinite(style.radius)) add("border-radius", px(style.radius));
  if (Number.isFinite(style.gapX)) add("column-gap", px(style.gapX));
  if (Number.isFinite(style.gapY)) add("row-gap", px(style.gapY));
  if (Number.isFinite(style.opacity)) add("opacity", String(style.opacity / 100));
  if (Number.isFinite(style.scale) && style.scale !== 100) add("scale", String(style.scale / 100));
  // Position: layout nahi badalta, sirf element khiskta hai (scale ke saath bhi chalta hai)
  // mx = surface (product card / section / filters sidebar = CSS container) ki width ka % → har screen par
  // usi nisbat se; container na ho (header, footer …) to cqw = screen width
  if (Number.isFinite(style.x) || Number.isFinite(style.y) || Number.isFinite(style.mx)) {
    const tx = [Number.isFinite(style.x) ? px(style.x) : null, Number.isFinite(style.mx) ? `${style.mx}cqw` : null].filter(Boolean);
    add("translate", `${tx.length > 1 ? `calc(${tx.join(" + ")})` : tx[0] || "0px"} ${px(style.y || 0)}`);
  }
  // Size (resize handles / px inputs): flex / grid card par bhi chale; parent se bada na ho
  if (Number.isFinite(style.width)) {
    add("width", px(style.width));
    add("flex-basis", px(style.width));
    add("flex-grow", "0");
    add("flex-shrink", "0");
    add("max-width", "100%");
    add("min-width", "0");
  }
  if (Number.isFinite(style.height)) {
    add("height", px(style.height));
    add("min-height", "0");
    add("overflow", "hidden");
  }
  // Image fit — chuna ho to wahi; warna size badla → khinchne ke bajaye crop (sirf img/video par asar)
  if (OBJECT_FITS.includes(style.objectFit)) add("object-fit", style.objectFit);
  else if (Number.isFinite(style.width) || Number.isFinite(style.height)) add("object-fit", "cover");
  // Typography extras
  if (Number.isFinite(style.lineHeight)) add("line-height", String(style.lineHeight / 100));
  if (Number.isFinite(style.letterSpacing)) add("letter-spacing", `${style.letterSpacing / 100}em`);
  if (TEXT_TRANSFORMS.includes(style.textTransform)) add("text-transform", style.textTransform);
  if (style.italic === true) add("font-style", "italic");
  if (TEXT_DECORATIONS.includes(style.textDecoration)) add("text-decoration-line", style.textDecoration);
  // Border — sirf color badla to mojooda border ka color; width diya to style bhi (default solid)
  if (Number.isFinite(style.borderWidth)) {
    add("border-width", px(style.borderWidth));
    add("border-style", BORDER_STYLES.includes(style.borderStyle) ? style.borderStyle : "solid");
  } else if (BORDER_STYLES.includes(style.borderStyle)) add("border-style", style.borderStyle);
  if (HEX.test(style.borderColor || "")) add("border-color", style.borderColor);
  if (SHADOW_CSS[style.shadow]) add("box-shadow", SHADOW_CSS[style.shadow]);
  for (const [prop, sides] of [["padding", style.padding], ["margin", style.margin]]) {
    if (!sides || typeof sides !== "object") continue;
    for (const [s, name] of [["t", "top"], ["r", "right"], ["b", "bottom"], ["l", "left"]]) {
      if (Number.isFinite(sides[s])) add(`${prop}-${name}`, px(sides[s]));
    }
  }
  if (style.hidden) {
    // Editor me chhupa element bhi dhoondna mumkin rahe (dhundla + dashed)
    if (preview) {
      add("opacity", "0.3");
      add("outline", "1px dashed currentColor");
    } else add("display", "none");
  }
  return out;
}

/* Editor ke apne toolbars (EditableSection) store ke DOM ke andar hote hain →
   kisi bade box (column / section) ka font / color / align inherit na karein.
   (globals.css: button { font: inherit } Tailwind text-xs ko bhi hara deta hai) */
const EDITOR_CHROME_RESET =
  "[data-editor-toolbar]{font-size:12px !important;font-weight:600 !important;line-height:1rem !important;" +
  "letter-spacing:normal !important;text-align:start !important;text-transform:none !important;font-style:normal !important}" +
  "[data-editor-toolbar] *{font-size:inherit !important;font-weight:inherit !important;line-height:inherit !important}";

/** Current page ke liye CSS (global + is scope ke elements) */
export function buildElementCss(elements, pathname, { preview = false } = {}) {
  const rules = preview ? [EDITOR_CHROME_RESET] : [];
  if (!elements || typeof elements !== "object") return rules.join("\n");
  const scope = pageScope(pathname);
  for (const [key, style] of Object.entries(elements)) {
    if (!style || typeof style !== "object") continue;
    const parsed = parseElementKey(key);
    if (!parsed || (parsed.scope !== "*" && parsed.scope !== scope)) continue;
    const decl = styleDeclarations(style, { preview });
    if (decl.length) rules.push(`${elementSelector(parsed)}{${decl.join(";")}}`);
  }
  return rules.join("\n");
}

/** Khali values hata kar style object (editor) — sab khali → null */
export function compactStyle(style) {
  if (!style || typeof style !== "object") return null;
  const out = {};
  for (const [k, v] of Object.entries(style)) {
    if (v === null || v === undefined || v === "" || v === false) continue;
    if (typeof v === "object") {
      const inner = Object.fromEntries(Object.entries(v).filter(([, x]) => Number.isFinite(x)));
      if (Object.keys(inner).length) out[k] = inner;
    } else out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}
