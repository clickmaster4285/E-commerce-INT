// Store editor mock images (frontend/public/mock) — Lucide icons + gradients, sharp (backend/node_modules).
// Run from repo root: node frontend/scripts/genMockImages.mjs .
// Product order must match frontend/src/storefront/mock/catalog.js.
// Generates storefront mock images (store editor "Load mock data") from Lucide icons.
// node genMockImages.mjs <repoRoot>
import { createRequire } from "node:module";

import fs from "node:fs";
import path from "node:path";

const root = process.argv[2];
const require = createRequire(path.join(root, "backend", "package.json"));
const sharp = require("sharp");
const iconsDir = path.join(root, "frontend", "node_modules", "lucide-react", "dist", "esm", "icons");
const out = path.join(root, "frontend", "public", "mock");
fs.mkdirSync(out, { recursive: true });

const iconCache = {};
async function iconNode(name) {
  if (!iconCache[name]) {
    let file = path.join(iconsDir, `${name}.mjs`);
    for (let hop = 0; hop < 3; hop += 1) {
      const src = fs.readFileSync(file, "utf8");
      const m = src.match(/const __iconData = (\{[\s\S]*?\n\});/);
      if (m) {
        iconCache[name] = new Function(`return ${m[1]}`)().node;
        break;
      }
      // Alias file → jis icon ko re-export karta hai
      const alias = src.match(/from ['"]\.\/([\w-]+\.mjs)['"]/);
      if (!alias) throw new Error(`icon data not found: ${name}`);
      file = path.join(iconsDir, alias[1]);
    }
    if (!iconCache[name]) throw new Error(`icon alias loop: ${name}`);
  }
  return iconCache[name];
}
const attrs = (o) =>
  Object.entries(o)
    .filter(([k]) => k !== "key")
    .map(([k, v]) => `${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}="${v}"`)
    .join(" ");
async function iconSvg(name, { x, y, size, color, stroke = 1.4, rotate = 0, opacity = 1 }) {
  const node = await iconNode(name);
  const s = size / 24;
  const inner = node.map(([tag, a]) => `<${tag} ${attrs(a)}/>`).join("");
  return `<g opacity="${opacity}" transform="translate(${x} ${y}) rotate(${rotate} ${size / 2} ${size / 2}) scale(${s})" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;
}

// 6 categories × 4 products — must match frontend/src/storefront/mock/catalog.js
const PRODUCTS = [
  ["headphones", ["#1e3a8a", "#3b82f6"]], ["watch", ["#0f172a", "#475569"]], ["speaker", ["#4c1d95", "#8b5cf6"]], ["camera", ["#7c2d12", "#f97316"]],
  ["shirt", ["#9d174d", "#f472b6"]], ["footprints", ["#065f46", "#34d399"]], ["glasses", ["#78350f", "#fbbf24"]], ["backpack", ["#1e293b", "#64748b"]],
  ["lamp-desk", ["#854d0e", "#facc15"]], ["armchair", ["#5b21b6", "#c4b5fd"]], ["coffee", ["#451a03", "#b45309"]], ["sprout", ["#14532d", "#4ade80"]],
  ["droplets", ["#0e7490", "#67e8f9"]], ["spray-can", ["#831843", "#fb7185"]], ["gem", ["#312e81", "#a5b4fc"]], ["hand-heart", ["#9f1239", "#fda4af"]],
  ["bike", ["#166534", "#86efac"]], ["dumbbell", ["#18181b", "#71717a"]], ["volleyball", ["#c2410c", "#fdba74"]], ["tent", ["#3f6212", "#bef264"]],
  ["laptop", ["#1f2937", "#9ca3af"]], ["smartphone", ["#0c4a6e", "#38bdf8"]], ["gamepad-2", ["#581c87", "#e879f9"]], ["keyboard", ["#134e4a", "#5eead4"]],
];
const BRANDS = [["zap", "#2563eb"], ["leaf", "#16a34a"], ["mountain", "#475569"], ["star", "#d97706"], ["waves", "#0891b2"], ["flame", "#dc2626"]];
const BANNERS = [
  [["#1e1b4b", "#7c3aed"], ["shopping-bag", "sparkles", "gift"]],
  [["#7c2d12", "#f59e0b"], ["tag", "flame", "star"]],
  [["#064e3b", "#10b981"], ["leaf", "sprout", "sparkles"]],
];

const grad = (id, [a, b], angle = 135) =>
  `<linearGradient id="${id}" gradientTransform="rotate(${angle - 90} .5 .5)"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;

async function write(name, svg) {
  await sharp(Buffer.from(svg)).webp({ quality: 82 }).toFile(path.join(out, name));
}

for (let i = 0; i < PRODUCTS.length; i += 1) {
  const [icon, colors] = PRODUCTS[i];
  const n = String(i + 1).padStart(2, "0");
  // Image 1: front, Image 2: alt angle (lighter background, rotated)
  for (const [v, opts] of [["a", { angle: 135, rot: 0, light: false }], ["b", { angle: 45, rot: -14, light: true }]]) {
    const bg = opts.light ? [colors[1], "#ffffff"] : colors;
    const fg = opts.light ? colors[0] : "#ffffff";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800"><defs>${grad("g", bg, opts.angle)}<radialGradient id="r"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="800" height="800" fill="url(#g)"/><circle cx="400" cy="400" r="300" fill="url(#r)"/><ellipse cx="400" cy="640" rx="190" ry="22" fill="#000" opacity=".16"/>${await iconSvg(icon, { x: 190, y: 170, size: 420, color: fg, rotate: opts.rot })}</svg>`;
    await write(`product-${n}-${v}.webp`, svg);
  }
}

for (let i = 0; i < BRANDS.length; i += 1) {
  const [icon, color] = BRANDS[i];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300"><rect width="300" height="300" fill="#ffffff"/><circle cx="150" cy="150" r="118" fill="${color}"/>${await iconSvg(icon, { x: 80, y: 80, size: 140, color: "#ffffff", stroke: 2 })}</svg>`;
  await write(`brand-${i + 1}.webp`, svg);
}

for (let i = 0; i < BANNERS.length; i += 1) {
  const [colors, icons] = BANNERS[i];
  // Text banner data me hai (BannerSlider overlay) — image sirf background art, right side
  const art = [
    await iconSvg(icons[0], { x: 1040, y: 110, size: 380, color: "#ffffff", stroke: 1.2, opacity: 0.9 }),
    await iconSvg(icons[1], { x: 1380, y: 60, size: 160, color: "#ffffff", stroke: 1.4, rotate: 12, opacity: 0.55 }),
    await iconSvg(icons[2], { x: 900, y: 400, size: 150, color: "#ffffff", stroke: 1.4, rotate: -10, opacity: 0.45 }),
  ].join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="600" viewBox="0 0 1600 600"><defs>${grad("g", colors, 120)}</defs><rect width="1600" height="600" fill="url(#g)"/><circle cx="1230" cy="300" r="330" fill="#fff" opacity=".08"/><circle cx="1230" cy="300" r="220" fill="#fff" opacity=".07"/>${art}</svg>`;
  await write(`banner-${i + 1}.webp`, svg);
}

const files = fs.readdirSync(out);
const bytes = files.reduce((s, f) => s + fs.statSync(path.join(out, f)).size, 0);
console.log(`${files.length} files, ${(bytes / 1024).toFixed(0)} KB in ${out}`);
