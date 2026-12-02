// Store editor Edit mode — per-element style validation (backend/utils/elementStyles.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const { validateElements, sanitizeElementStyle } = require("../utils/elementStyles");

const deepPath = (n) => Array.from({ length: n }, () => "div.1").join("/");

test("typography, border, shadow and image fit values are kept", () => {
  const out = sanitizeElementStyle({
    lineHeight: 150,
    letterSpacing: 5,
    textTransform: "uppercase",
    italic: true,
    textDecoration: "underline",
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: "#FF0000",
    shadow: "md",
    objectFit: "contain",
  });
  assert.deepEqual(out, {
    borderColor: "#ff0000",
    lineHeight: 150,
    letterSpacing: 5,
    borderWidth: 2,
    textTransform: "uppercase",
    textDecoration: "underline",
    borderStyle: "dashed",
    shadow: "md",
    objectFit: "contain",
    italic: true,
  });
});

test("invalid new values are dropped and numbers clamped", () => {
  const out = sanitizeElementStyle({
    lineHeight: 9999,
    letterSpacing: -99,
    textTransform: "shout",
    italic: "yes",
    borderStyle: "groove",
    shadow: "huge",
    objectFit: "scale-down",
    borderColor: "red; background:url(x)",
  });
  assert.deepEqual(out, { lineHeight: 300, letterSpacing: -10 });
});

test("mobile nav and WhatsApp anchors are accepted", () => {
  const r = validateElements({ "*~a:mobilenav~nav.1/a.2": { color: "#000000" }, "*~a:whatsapp~a.1": { scale: 120 } });
  assert.deepEqual(r.errors, []);
  assert.equal(Object.keys(r.value).length, 2);
});

test("element keys up to 40 levels deep are accepted, deeper rejected", () => {
  const ok = validateElements({ [`product~a:main~${deepPath(40)}`]: { color: "#000000" } });
  assert.deepEqual(ok.errors, []);
  const bad = validateElements({ [`product~a:main~${deepPath(41)}`]: { color: "#000000" } });
  assert.equal(bad.errors.length, 1);
});

test("unknown anchors are still rejected", () => {
  const r = validateElements({ "*~a:body~div.1": { color: "#000000" } });
  assert.equal(r.errors.length, 1);
});

test("list keys with a wildcard step (every item) are accepted", () => {
  const r = validateElements({
    "home~s:featured_products~div.1/div.*/a.1/div.1/img.1": { radius: 12 },
    "*~a:header~header.1/nav.1/ul.1/li.*": { color: "#111111" },
  });
  assert.deepEqual(r.errors, []);
  assert.equal(Object.keys(r.value).length, 2);
  const bad = validateElements({ "home~s:x~div.**": { radius: 1 }, "home~s:x~div.0": { radius: 1 } });
  assert.equal(bad.errors.length, 2);
});

test("named part keys (@part) are accepted, malformed ones rejected", () => {
  const r = validateElements({
    "*~a:header~@logo": { scale: 120, color: "#ff0000" },
    "home~s:featured_products~@heading": { fontSize: 28 },
    "*~a:footer~@storeName": { color: "#111111" },
    "*~a:filters~@option": { fontSize: 13 },
    "home~s:featured_products~@cardGrid": { gapX: 500, gapY: 16 },
  });
  assert.deepEqual(r.errors, []);
  assert.equal(Object.keys(r.value).length, 5);
  assert.deepEqual(r.value["home~s:featured_products~@cardGrid"], { gapX: 120, gapY: 16 });
  const bad = validateElements({ "*~a:header~@": { scale: 1 }, "*~a:header~@Logo": { scale: 1 }, "*~a:header~@logo/div.1": { scale: 1 }, "*~a:header~@lo-go": { scale: 1 } });
  assert.equal(bad.errors.length, 4);
});

test("position offsets are clamped", () => {
  assert.deepEqual(sanitizeElementStyle({ x: 25, y: -5000 }), { x: 25, y: -1000 });
});

test("percent move (mx) keeps one decimal and is clamped to ±100", () => {
  assert.deepEqual(sanitizeElementStyle({ mx: 12.345 }), { mx: 12.3 });
  assert.deepEqual(sanitizeElementStyle({ mx: -250 }), { mx: -100 });
  assert.equal(sanitizeElementStyle({ mx: "abc" }), null);
  assert.deepEqual(sanitizeElementStyle({ color: "#000000" }), { color: "#000000" });
});

test("cart and quick-buy drawer anchors are accepted", () => {
  const r = validateElements({ "*~a:cart~div.2/div.1/h2.1": { color: "#222222" }, "*~a:quickbuy~div.2": { radius: 16 } });
  assert.deepEqual(r.errors, []);
  assert.equal(Object.keys(r.value).length, 2);
});

test("profile menu, nav dropdown and sidebar anchors are accepted", () => {
  const r = validateElements({
    "*~a:profilemenu~@panel": { background: "#ffffff" },
    "*~a:navmenu~@item": { color: "#222222" },
    "*~a:sidebar~@itemName": { fontSize: 15 },
  });
  assert.deepEqual(r.errors, []);
  assert.equal(Object.keys(r.value).length, 3);
});
