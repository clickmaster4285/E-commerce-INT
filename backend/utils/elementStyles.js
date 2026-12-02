// ==========================================================
// ELEMENT STYLES — store editor "Edit mode" ke per-element style overrides
// ----------------------------------------------------------
// theme.elements = { "<key>": { <style> } }
//
// Key = "<scope>~<anchor>~<path>"  (frontend storefront/elementStyles.js banata hai)
//   scope  → "*" (header / footer / announcement — har page) ya page type:
//            "home" | "product" | "category" | "pages/about" | "cart" ...
//   anchor → "s:<sectionId>" (data-sf-section) | "a:header|main|footer|announcement"
//   path   → "" ya "div.2/h2.1" (tag.nth-child, anchor se neeche)
//
// Frontend in keys se CSS selector banata hai — isliye key aur har value yahan
// strict regex / range se guzarti hai (koi raw CSS string kabhi store nahi hoti).
// Frontend mirror: frontend/src/storefront/elementStyles.js (dono saath badlein).
// ==========================================================

const ELEMENT_LIMITS = { maxElements: 300 };

const SCOPE = "(?:\\*|[a-z0-9_-]{1,40}(?:\\/[a-z0-9_-]{1,40}){0,4})";
const ANCHOR = "(?:s:[a-z0-9_:-]{1,60}|a:(?:announcement|header|nav|filters|main|footer|mobilenav|whatsapp|cart|quickbuy|profilemenu|navmenu|sidebar))";
// "div.3" = 3rd child, "div.*" = list ka har item (frontend isRepeatItem)
const SEGMENT = "[a-z][a-z0-9]{0,9}\\.(?:[1-9]\\d{0,2}|\\*)";
// Max 40 levels + key 600 chars — frontend MAX_DEPTH / MAX_KEY ke saath
// "@logo" = anchor ke andar [data-sf-part="logo"] (editor ke naam wale parts) — frontend PART_RE
const PART = "@[a-z][a-zA-Z0-9]{0,30}";
const ELEMENT_KEY = new RegExp(`^${SCOPE}~${ANCHOR}~(?:${PART}|(?:${SEGMENT}(?:\\/${SEGMENT}){0,39})?)$`);
const MAX_KEY = 600;

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const ALIGN = ["start", "center", "end", "justify"];
const WEIGHTS = [300, 400, 500, 600, 700, 800, 900];
const SIDES = ["t", "r", "b", "l"];
const TEXT_TRANSFORMS = ["none", "uppercase", "lowercase", "capitalize"];
const TEXT_DECORATIONS = ["none", "underline", "line-through"];
const BORDER_STYLES = ["solid", "dashed", "dotted"];
const SHADOWS = ["none", "sm", "md", "lg", "xl"];
const OBJECT_FITS = ["cover", "contain", "fill"];

// Number ranges (px / %) — editor sliders bhi yahi use karte hain
const RANGES = {
  fontSize: [8, 120],
  radius: [0, 100],
  scale: [50, 200],
  opacity: [0, 100],
  padding: [0, 200],
  margin: [-200, 200],
  width: [16, 2400],
  height: [16, 2400],
  lineHeight: [80, 300], // % of font size
  letterSpacing: [-10, 50], // 1/100 em
  borderWidth: [0, 20],
  gapX: [0, 120], // items ke beech gap px
  gapY: [0, 120],
  x: [-1000, 1000], // position offset px (purana)
  y: [-1000, 1000],
  mx: [-100, 100], // left / right move — surface (card / section / bar) ki width ka % (0.1 tak)
};

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function num(raw, [min, max]) {
  if (raw === null || raw === undefined || raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(max, Math.max(min, Math.round(n)));
}
// Percent values (mx) — 0.1 tak
const tenth = (raw, [min, max]) => {
  if (raw === null || raw === undefined || raw === "") return undefined;
  const v = num(Number(raw) * 10, [min * 10, max * 10]);
  return v === undefined ? undefined : v / 10;
};

function sides(raw, range) {
  if (!isPlainObject(raw)) return undefined;
  const out = {};
  for (const s of SIDES) {
    const v = num(raw[s], range);
    if (v !== undefined) out[s] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Ek element ka style — unknown keys drop, invalid values drop (error nahi) */
function sanitizeElementStyle(raw) {
  if (!isPlainObject(raw)) return null;
  const out = {};
  for (const key of ["color", "background", "borderColor"]) {
    if (typeof raw[key] === "string" && HEX_COLOR.test(raw[key])) out[key] = raw[key].toLowerCase();
  }
  for (const key of ["fontSize", "radius", "scale", "opacity", "width", "height", "lineHeight", "letterSpacing", "borderWidth", "gapX", "gapY", "x", "y"]) {
    const v = num(raw[key], RANGES[key]);
    if (v !== undefined) out[key] = v;
  }
  const mx = tenth(raw.mx, RANGES.mx);
  if (mx !== undefined) out.mx = mx;
  const weight = Number(raw.fontWeight);
  if (WEIGHTS.includes(weight)) out.fontWeight = weight;
  if (ALIGN.includes(raw.textAlign)) out.textAlign = raw.textAlign;
  if (TEXT_TRANSFORMS.includes(raw.textTransform)) out.textTransform = raw.textTransform;
  if (TEXT_DECORATIONS.includes(raw.textDecoration)) out.textDecoration = raw.textDecoration;
  if (BORDER_STYLES.includes(raw.borderStyle)) out.borderStyle = raw.borderStyle;
  if (SHADOWS.includes(raw.shadow)) out.shadow = raw.shadow;
  if (OBJECT_FITS.includes(raw.objectFit)) out.objectFit = raw.objectFit;
  if (raw.italic === true) out.italic = true;
  const padding = sides(raw.padding, RANGES.padding);
  if (padding) out.padding = padding;
  const margin = sides(raw.margin, RANGES.margin);
  if (margin) out.margin = margin;
  if (raw.hidden === true) out.hidden = true;
  return Object.keys(out).length ? out : null;
}

/** theme.elements validate → { value, errors } (khali styles hata diye jate hain) */
function validateElements(input, path = "elements") {
  const errors = [];
  if (input === undefined || input === null) return { value: {}, errors };
  if (!isPlainObject(input)) return { value: {}, errors: [`${path}: must be an object`] };
  const entries = Object.entries(input);
  if (entries.length > ELEMENT_LIMITS.maxElements) errors.push(`${path}: max ${ELEMENT_LIMITS.maxElements} styled elements`);
  const value = {};
  for (const [key, style] of entries.slice(0, ELEMENT_LIMITS.maxElements)) {
    if (key.length > MAX_KEY || !ELEMENT_KEY.test(key)) {
      errors.push(`${path}: invalid element key "${key.slice(0, 60)}"`);
      continue;
    }
    const clean = sanitizeElementStyle(style);
    if (clean) value[key] = clean;
  }
  return { value, errors };
}

module.exports = { ELEMENT_KEY, ELEMENT_LIMITS, ELEMENT_RANGES: RANGES, sanitizeElementStyle, validateElements };
