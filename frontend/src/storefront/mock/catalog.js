/* ==========================================================
   MOCK CATALOG — store editor "Load mock data" ka sample store
   ----------------------------------------------------------
   6 categories × 4 products, 6 brands, banners, deals, reviews.
   Images: public/mock/* (product-NN-a/b.webp, brand-N.webp, banner-N.webp)
   — order yahan aur image generator me same hona chahiye.

   Prices "base" units me hain (USD jaise); server.js store ki currency ke
   hisaab se scale karta hai (PKR store me 79 nahi, ~22,000 dikhe).
   IDs 24-hex (asli ObjectId jaise) — "6d0c" prefix = mock, kabhi DB me nahi.
   ========================================================== */

export const mockId = (kind, n) => `6d0c${kind}${String(n).padStart(18, "0")}`.slice(0, 24);

const DAY = 24 * 60 * 60 * 1000;
// Fixed "aaj" nahi — har load par relative dates (deals active rahein)
export const daysFromNow = (d) => new Date(Date.now() + d * DAY).toISOString();

export const MOCK_CATEGORIES = [
  { n: 1, name: "Electronics", description: "Headphones, speakers, cameras and smart gadgets" },
  { n: 2, name: "Fashion", description: "Clothing, shoes and everyday accessories" },
  { n: 3, name: "Home & Living", description: "Furniture, lighting and kitchen essentials" },
  { n: 4, name: "Beauty & Care", description: "Skincare, fragrance and self-care" },
  { n: 5, name: "Sports & Outdoors", description: "Fitness gear, bikes and camping" },
  { n: 6, name: "Computers & Gaming", description: "Laptops, phones, keyboards and consoles" },
].map((c) => ({ ...c, _id: mockId("ca", c.n), category_code: `CAT_M${c.n}` }));

export const MOCK_BRANDS = [
  { n: 1, name: "Voltix", country: "United States", description: "Smart electronics built to last." },
  { n: 2, name: "Greenleaf", country: "Netherlands", description: "Natural, sustainable everyday products." },
  { n: 3, name: "Summit", country: "Switzerland", description: "Gear for the outdoors and active life." },
  { n: 4, name: "Nova", country: "Japan", description: "Modern design for home and style." },
  { n: 5, name: "Wave & Co", country: "Australia", description: "Fresh essentials for beauty and care." },
  { n: 6, name: "Ember", country: "Germany", description: "Performance tech for work and play." },
].map((b) => ({ ...b, _id: mockId("b0", b.n), brand_code: `BRD-M${b.n}`, image: `brand-${b.n}.webp` }));

// [name, category n, brand n, base price, stock, featured, variants?, description]
// variants: [title, price delta, stock]
const P = [
  ["Wireless Noise-Cancelling Headphones", 1, 1, 129, 34, true, [["Midnight Black", 0, 20], ["Arctic White", 0, 14]], "Immersive sound with 30-hour battery life and active noise cancelling."],
  ["Smart Fitness Watch", 1, 6, 89, 52, true, null, "Track heart rate, sleep and workouts with a bright always-on display."],
  ["Portable Bluetooth Speaker", 1, 1, 59, 3, false, null, "Big 360° sound in a waterproof body that fits in your bag."],
  ["Mirrorless Travel Camera", 1, 4, 649, 8, true, [["Body only", 0, 5], ["With 18-45mm lens", 120, 3]], "24MP sensor, 4K video and a compact body made for travel."],
  ["Organic Cotton T-Shirt", 2, 2, 24, 120, false, [["Small", 0, 40], ["Medium", 0, 50], ["Large", 0, 30]], "Soft, breathable organic cotton in a relaxed everyday fit."],
  ["Everyday Running Sneakers", 2, 3, 79, 41, true, [["UK 8", 0, 15], ["UK 9", 0, 16], ["UK 10", 0, 10]], "Lightweight cushioning and a grippy sole for daily miles."],
  ["Polarized Sunglasses", 2, 4, 45, 0, false, null, "Classic frames with UV400 polarized lenses."],
  ["Urban Laptop Backpack", 2, 6, 69, 27, false, null, "Water-resistant backpack with a padded 15.6-inch laptop sleeve."],
  ["LED Desk Lamp", 3, 4, 39, 63, false, null, "Adjustable brightness and colour temperature with USB charging."],
  ["Mid-Century Armchair", 3, 4, 299, 6, true, [["Lavender", 0, 3], ["Charcoal", 0, 3]], "Solid wood legs and a deep cushioned seat."],
  ["Ceramic Coffee Mug Set", 3, 2, 29, 88, false, null, "Set of four hand-glazed 350ml mugs, dishwasher safe."],
  ["Indoor Plant Pot", 3, 2, 19, 4, false, null, "Self-watering pot for herbs and small house plants."],
  ["Hydrating Face Serum", 4, 5, 34, 75, true, null, "Hyaluronic acid serum for all-day hydration."],
  ["Signature Eau de Parfum", 4, 5, 89, 22, false, [["50 ml", 0, 12], ["100 ml", 40, 10]], "Warm amber and citrus notes that last all day."],
  ["Sterling Silver Pendant", 4, 4, 119, 9, false, null, "Hand-polished sterling silver on an adjustable chain."],
  ["Nourishing Hand Cream", 4, 5, 15, 140, false, null, "Shea butter formula that absorbs quickly."],
  ["City Commuter Bicycle", 5, 3, 459, 5, true, [["Medium frame", 0, 3], ["Large frame", 0, 2]], "Lightweight aluminium frame with 7 gears."],
  ["Adjustable Dumbbell Pair", 5, 3, 149, 18, false, null, "Quick-change weights from 2 to 24 kg each."],
  ["Pro Beach Volleyball", 5, 3, 29, 64, false, null, "Soft-touch cover built for sand and sun."],
  ["2-Person Camping Tent", 5, 3, 179, 11, false, null, "Sets up in five minutes and stays dry in the rain."],
  ["Ultrabook 14\" Laptop", 6, 6, 999, 7, true, [["16GB / 512GB", 0, 4], ["32GB / 1TB", 300, 3]], "All-day battery and a crisp 2.8K display in a 1.2 kg body."],
  ["5G Smartphone", 6, 1, 549, 25, true, [["128GB", 0, 15], ["256GB", 80, 10]], "Triple camera, 120Hz display and fast charging."],
  ["Wireless Game Controller", 6, 6, 59, 2, false, null, "Low-latency wireless with rumble and a 40-hour battery."],
  ["Mechanical Keyboard", 6, 6, 99, 30, false, null, "Hot-swappable switches with per-key RGB lighting."],
];

export const MOCK_PRODUCTS = P.map(([name, cat, brand, price, stock, featured, variants, description], i) => {
  const n = i + 1;
  const nn = String(n).padStart(2, "0");
  const list = variants || [["Default", 0, stock]];
  return {
    n,
    _id: mockId("90", n),
    name,
    description,
    categoryN: cat,
    brandN: brand,
    featured,
    hasVariants: Boolean(variants),
    images: [`product-${nn}-a.webp`, `product-${nn}-b.webp`],
    // Newest pehle → created_at index se
    createdDaysAgo: n,
    variants: list.map(([title, delta, qty], vi) => ({
      _id: mockId("9a", n * 10 + vi),
      sku: `MOCK-${nn}-${vi + 1}`,
      title,
      basePrice: price + delta,
      quantity: qty,
    })),
  };
});

export const MOCK_BANNERS = [
  { n: 1, eyebrow: "New season", heading: "Fresh styles are here", description: "Discover this season's new arrivals across every category.", button: "Shop now", link: "/filtering-product" },
  { n: 2, eyebrow: "Limited time", heading: "Up to 40% off", description: "Big savings on electronics, gaming and more.", button: "View deals", link: "/deals" },
  { n: 3, eyebrow: "Eco collection", heading: "Good for you, good for the planet", description: "Natural and sustainable picks for home and beauty.", button: "Explore", link: "/filtering-product" },
].map((b) => ({ ...b, _id: mockId("bb", b.n), image: `banner-${b.n}.webp` }));

// Deals: percentage on a category, fixed amount on products, free shipping
export const MOCK_DEALS = [
  { n: 1, name: "Tech Week", description: "20% off all electronics.", type: "percentage", discountValue: 20, applyTo: "category", categoryNs: [1], productNs: [], endsInDays: 5 },
  { n: 2, name: "Gaming Flash Sale", description: "Save big on laptops and gaming gear.", type: "percentage", discountValue: 15, applyTo: "product", categoryNs: [], productNs: [21, 23, 24], endsInDays: 2 },
  { n: 3, name: "Home Refresh", description: "Flat discount on selected home picks.", type: "fixed_amount", discountValue: 10, applyTo: "product", categoryNs: [], productNs: [9, 11, 12], endsInDays: 9 },
].map((d) => ({ ...d, _id: mockId("de", d.n) }));

export const MOCK_REVIEWERS = ["Ayesha K.", "Daniel M.", "Sara A.", "Omar R.", "Lena P.", "Bilal H."];
export const MOCK_REVIEW_TEXTS = [
  [5, "Absolutely love it", "Great quality and arrived quickly. Exactly as described."],
  [4, "Very good value", "Does everything I need. Packaging could be better."],
  [5, "Would buy again", "Second one I've bought — still impressed."],
  [3, "Decent", "Works fine, but a little smaller than I expected."],
];

export const MOCK_CUSTOMER = {
  _id: mockId("cc", 1),
  name: "Test Customer",
  email: "test.customer@example.com",
  phone: "03001234567",
};
