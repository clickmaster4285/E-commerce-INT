/* ==========================================================
   STORE TEXT KEYS — built-in text overrides ke rules + preview registry
   (React nahi — editor (editableFields) aur storefront dono import karte hain)
   theme.texts = { "<i18n key>": { "<locale>": "text" } } — backend: themeValidator validateTexts
   ========================================================== */

export const TEXT_KEY_RE = /^[A-Za-z0-9_.-]{1,150}$/;
export const TEXT_MAX = 500;

// key → abhi preview me dikhne wala text (sirf editor iframe me bharta hai: textOverrides.js)
const rendered = new Map();
const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();

export function recordRenderedText(key, text) {
  rendered.set(key, text);
}

/** Element ka poora text kin keys se aaya? (ek hi text kai jagah ho to sab keys) */
export function keysForText(text) {
  const target = norm(text);
  if (!target) return [];
  const keys = [];
  for (const [key, value] of rendered) if (norm(value) === target) keys.push(key);
  return keys;
}
