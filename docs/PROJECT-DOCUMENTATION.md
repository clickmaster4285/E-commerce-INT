# E-commerce Platform — Project Documentation

_Last updated: 30 November 2026_

---

## 1. What this project is

This is a **multi-store e-commerce platform**. One installation runs many separate online shops, much like Shopify.

- Every shop has its **own web address** (`myshop.domain.com`), its own products, customers, staff, design and settings.
- A shop's data is **never visible to another shop**.
- The **platform owner (Super Admin)** decides which shops are allowed to open and which plan each shop uses.

The project has two apps in one repository:

| Folder | What it is |
| --- | --- |
| `backend/` | The API server. Stores all data and runs the business rules. |
| `frontend/` | The website. Contains the storefront, the store admin panel, the Super Admin panel and the landing page. |

There is no root `package.json`. Each folder is installed and run on its own.

---

## 2. Who uses the platform

| User | Where they log in | What they do |
| --- | --- | --- |
| **Super Admin** | Platform site → `/super-admin` | Approves or rejects new shops, creates, edits and suspends shops, manages plans, platform team and activity log. |
| **Store Handler** (shop owner) | Shop site → `/admin` | Full control of their own shop only. |
| **Admin** (shop staff) | Shop site → `/admin` | Full control, given by the owner. |
| **Manager / Staff** | Shop site → `/admin` | Only the modules the owner switches on for them. |
| **Customer** | Shop site storefront | Shops, pays, tracks orders, reviews products, earns reward points. |
| **Guest** | Shop site storefront | Browses and uses support chat without an account. |

Each group has its **own login and its own cookies**. A customer login cannot open the admin panel, and an admin login from one shop does not work on another shop.

---

## 3. The two kinds of web address

| Address | Example | What opens there |
| --- | --- | --- |
| **Platform site** | `domain.com` | Landing page, seller sign-up, store setup, Super Admin panel. |
| **Shop site** | `myshop.domain.com` or the shop's own domain | That shop's storefront and its `/admin` panel. |

Platform-only pages (such as `/super-admin`) show "not found" on a shop site, and shop pages do not open on the platform site.

---

## 4. How the system works

```mermaid
flowchart TD
    C[Customer] --> FE
    SA[Store Admin / Staff] --> FE
    SU[Super Admin] --> FE
    FE["Frontend (Next.js)<br/>reads the web address,<br/>checks the shop exists,<br/>shows the right pages"]
    FE -->|API calls with the shop's address| BE
    BE["Backend API (Express)<br/>finds the shop on every request,<br/>filters all data to that shop,<br/>sends live updates (Socket.IO)"]
    BE --> DB[(MongoDB<br/>all data)]
    BE --> R[(Redis<br/>rate limits, optional)]
    BE --> M[Email / SMTP]
    BE --> T[Translation server]
    BE --> F[File storage<br/>disk or Amazon S3]
```

**Step by step:**

1. A user opens a web address.
2. The frontend looks at the address and decides: platform site or shop site. For a shop site it asks the backend whether that shop exists.
3. Every API call carries the shop's address. The backend finds the shop and remembers it for the whole request.
4. Every database read is automatically limited to that shop, and every new record is automatically tagged with that shop. A developer cannot forget to add the filter.
5. Live changes (new order, stock change, chat message) are pushed to the right shop's screens through Socket.IO.

---

## 5. Opening a new shop (seller journey)

```mermaid
flowchart LR
    A[Seller applies<br/>name, subdomain, KYC] --> B[Super Admin<br/>reviews]
    B --> D{Decision}
    D -->|Reject| X[Rejection email<br/>flow ends]
    D -->|More info| I[Email with<br/>secure link]
    I -->|Seller sends info| B
    D -->|Approve| Y[Approval email]
    Y --> L[Seller logs in<br/>on platform site]
    L --> H[One-time hand-off<br/>to shop's /admin]
    H --> S[Adds products,<br/>stock, design]
    S --> G[Shop is live]
```

- The seller fills in the shop name, the subdomain they want, and uploads business documents (PDF or image).
- The Super Admin sees the request on the **Applications** page and can **approve**, **reject** or **ask for more information**. The seller gets an email each time.
- After approval the seller logs in on the platform site and is moved to their own shop with a **one-time link** (it cannot be used twice).
- Until approval, the shop is **read-only**.
- The Super Admin can also **create a shop directly** from the **Stores** page, skipping the application.

---

## 6. Super Admin panel

Address: `domain.com/super-admin`

| Page | What it does |
| --- | --- |
| **Dashboard** | Totals for the whole platform, new sign-ups in the last 7 days, approved vs rejected requests. |
| **Applications** | List of seller requests. Open one to see details and documents, then approve, reject or request info. |
| **Stores** | All shops. Create a new shop, edit it, change its plan, or suspend it. |
| **Store Admins** | Owners and admins of every shop. |
| **Plans** | Create plans with a price, billing period, limits (max products, max staff) and features (order management, analytics, POS, custom domain, Store Editor). A shop cannot go past its plan's limits. |
| **Team** | Platform team members who help run the panel. |
| **Activity** | Log of every Super Admin action. |

---

## 7. Store Admin panel

Address: `myshop.domain.com/admin`

The sidebar has **32 modules in 10 groups**. The owner chooses which modules each staff member can use.

| Group | Module | What it does |
| --- | --- | --- |
| Overview | Dashboard | Sales, orders and customer numbers with charts (7 days up to 1 year). |
| Catalog | Products | Products with variants (size, colour), price, SKU, images and stock. |
| Catalog | Categories / Brands / Attributes | Organise products and define options. |
| Catalog | Featured Products | Pick featured products, many at once. |
| Catalog | Reviews | Reply to or hide customer reviews. |
| Sales | Discounts | Coupon codes with min order, dates and per-customer limits. |
| Sales | Deals | Automatic offers: % off, fixed off, buy X get Y, bundle price, free shipping. |
| Sales | Banners | Hero, promo and popup banners with start and end dates. |
| Operations | Manage Stock | Stock for every item plus a full change history. |
| Operations | Orders | Move orders through pending → confirmed → processing → shipped → delivered, or cancel. |
| Operations | Chats | Live support chat with customers and guests. |
| Operations | Shipping | Delivery fees, methods, delivery days, free-shipping rules. |
| Purchasing | Vendors | Suppliers. |
| Purchasing | Purchase Orders | Buy stock from vendors. Received stock is added automatically and payments are tracked. |
| POS | POS | Counter sales with cash, card, mobile wallet or bank transfer. Returns and edits supported. |
| POS | Customers / Messages / Subscribers | Offline customer list, contact-form messages, newsletter list (CSV export). |
| POS | Leads | Possible buyers, tracked until they become customers. |
| POS | Quotes / Invoices | Price quotes, invoices, part payments, returns and refunds. |
| Finance | Finance | Money in and out from online orders, POS, invoices and purchases for any period. |
| Store | Store Info / Terms | Shop name, logo, contact, payment methods, legal text. |
| Store | Store Editor | Design the shop without code (see 7.1). |
| Store | Pages | Extra pages such as About Us. |
| Team | Employees / Profile | Staff, roles and permissions; own profile. |
| Rewards | Rewards | Loyalty points rules (see 7.2). |
| Rewards | Referrals | Invite-a-friend rules (see 7.3). |

### 7.1 Store Editor

A full-screen editor with a **live preview** of the shop.

- **Theme:** colours (light and dark), fonts, buttons, product cards, badges, animations, one-click theme styles.
- **Layout:** header, navigation menu, footer, announcement bar, popup.
- **Homepage:** add, remove and reorder sections from a gallery.
- **Page templates:** product page and category page.
- **Saving:** draft → preview → publish now or schedule → go back to any earlier version. Preview links can be shared.
- Only available if the shop's plan includes the Store Editor.

### 7.2 Loyalty program

The admin sets:

- Points earned per amount spent.
- What points are worth at checkout, the minimum points to use, and the maximum share of an order points can pay.
- A sign-up bonus for new customers.

Rules built into the system:

- Points from an order are **pending** until the order is **delivered**, then they become usable.
- If an order is **cancelled**, earned points are removed and used points are given back.

### 7.3 Referral program

- Every customer gets a **personal share link** with their own code.
- The admin sets points for the **inviter**, points for the **new friend**, and a **bonus when the friend buys**.
- If the friend's order is cancelled, the bonus is reversed.

When the admin turns rewards **off**, every reward screen on the storefront (points badge, Rewards tab, Refer a Friend, reward popups) is hidden.

---

## 8. Storefront (customer side)

Address: `myshop.domain.com`

| Page | What the customer can do |
| --- | --- |
| Home | Banners, featured products, deals and the sections set in the Store Editor. |
| Shop / Search / Filter | Browse, search, filter by category, brand, price and options. |
| Product | Photos, choose a variant, reviews, add to cart or wishlist. |
| Brands / Deals / Bundles | Shop by brand, current offers, product bundles. |
| Cart / Checkout | Change quantities, apply a coupon, use points, choose delivery, place the order. |
| Orders | Track current orders and view past ones. |
| Wishlist | Saved products. |
| Account | Profile, addresses, Rewards, Refer a Friend. |
| Chats | Support chat (guests too). |
| Login / Register | Email with OTP check, or Google login. Referral links fill in the code. |
| Pages | Custom pages made by the admin. |

**Languages:** English, Urdu and Arabic. Urdu and Arabic display right-to-left. Product, category, brand, deal, banner and review text is **translated automatically**; English is shown until a translation is ready.

---

## 9. Background jobs

These run on the server automatically.

| Job | What it does |
| --- | --- |
| Banner scheduler | Turns banners on and off on their start and end dates. |
| Theme publish | Publishes Store Editor changes at their scheduled time and cleans up unused theme images at night. |
| Stock reservation sweeper | Releases stock held by checkouts that were never finished. |
| Nightly reconcile | Checks money and stock totals every night and raises an alert if they don't match. |
| Email / audit / stats queue | Sends emails, writes audit logs and updates daily shop statistics in the background. |

---

## 10. Technology

| Area | Technology |
| --- | --- |
| Website | Next.js 16, React 19 |
| Styling | Tailwind CSS 4, shadcn / Radix UI |
| Website data | TanStack Query, Redux Toolkit, Zustand |
| API | Node.js, Express 5 |
| Database | MongoDB, Mongoose 9 |
| Cache | Redis (optional) |
| Live updates | Socket.IO |
| Email | Nodemailer (SMTP) |
| Images | sharp (resize and convert to WebP) |
| File storage | Local disk or Amazon S3 |
| Translation | LibreTranslate / Argos (self-hosted) |
| Logs | pino |
| Tests | Node's built-in test runner + supertest |

**Size of the code:** 75 data models, 43 controllers, 37 API route groups, about 68 files in `backend/test`.

### API route groups

All routes start with the `API_PREFIX` value.

| Area | Routes |
| --- | --- |
| Catalog | `/products`, `/variants`, `/categories`, `/brands`, `/attributes`, `/tags`, `/reviews`, `/stock` |
| Selling | `/orders`, `/cart`, `/discounts`, `/deals`, `/bundles`, `/shipping`, `/loyalty` |
| Back office | `/pos`, `/invoices`, `/quotes`, `/finance`, `/customers`, `/leads`, `/vendors`, `/purchase-orders`, `/employees`, `/dashboard` |
| Shop and users | `/store`, `/users`, `/addresses`, `/banners`, `/chats`, `/translations`, `/theme`, `/pages`, `/newsletter`, `/contact` |
| Platform | `/super-admin`, `/seller` |

---

## 11. Installing and running

**You need:** Node.js and MongoDB. Redis and SMTP are optional for development.

1. Copy `backend/.env.example` to `backend/.env` and fill in the values.
2. Create `frontend/.env` (see the settings table below).
3. Install packages:
   ```bash
   cd backend && npm install
   cd ../frontend && npm install
   ```
4. Start the backend: `cd backend && npm run dev`
   On first start it creates the Super Admin account from `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD`.
5. Start the frontend: `cd frontend && npm run dev`
6. Open the platform site at your `ROOT_DOMAIN` (for example `192.168.88.35.nip.io`). Shops open at `<subdomain>.<ROOT_DOMAIN>`.

### Useful commands

| Command | Folder | What it does |
| --- | --- | --- |
| `npm run dev` | backend | Start API with auto-restart |
| `npm start` | backend | Start API |
| `npm test` | backend | Run all tests |
| `node scripts/migrateTenantIndexes.js --apply` | backend | Update database indexes (without `--apply` = dry run) |
| `npm run backfill:translations` | backend | Translate existing content |
| `npm run argos:serve` | backend | Local translation server (needs `uv`) |
| `npm run dev` | frontend | Start website (development) |
| `npm run build` + `npm start` | frontend | Build and start website (production) |
| `npm run lint` | frontend | Check code style |

### Main settings

The server has **no default values** for most settings. A missing setting stops startup or breaks requests.

| Setting | File | Purpose |
| --- | --- | --- |
| `MONGO_URI` | backend | Database connection |
| `PORT`, `HOST`, `API_PREFIX`, `UPLOAD_DIR` | backend | Server address, API path, upload folder |
| `ROOT_DOMAIN` / `NEXT_PUBLIC_ROOT_DOMAIN` | both | Platform's main domain |
| `INTERNAL_PROXY_SECRET` | both | Shared secret; **must match** in both files |
| `JWT_USER_*`, `JWT_ADMIN_*`, `JWT_SA_*` | backend | Six login token secrets |
| `JWT_SECRET` | backend | Short-lived links (hand-off, password reset, seller setup) |
| `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD`, `SUPER_ADMIN_NAME` | backend | First Super Admin |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | backend | Email |
| `REDIS_URL` | backend | Shared limits across servers |
| `STORAGE_DRIVER`, `S3_*` | backend | Use Amazon S3 for files |
| `GOOGLE_CLIENT_ID` / `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | both | Google login (same value) |
| `LIBRETRANSLATE_URL` | backend | Translation server |
| `NEXT_PUBLIC_SERVERURL` | frontend | API address (no fallback) |

### Before going live

- [ ] `NODE_ENV=production`
- [ ] `PUBLIC_STORE_PROTOCOL=https`
- [ ] `REDIS_URL` set if running more than one server
- [ ] Six **different, random** JWT secrets
- [ ] Same `INTERNAL_PROXY_SECRET` in both `.env` files
- [ ] Shop domains added as allowed origins in the Google console
- [ ] `.env` files not committed to git

---

## 12. Security

| Protection | How it works |
| --- | --- |
| Shop isolation | Every query is filtered to the current shop automatically; new records are tagged with the shop. |
| Separate logins | Customer, staff and Super Admin each have their own tokens and cookies. |
| Safe cookies | HttpOnly, secure in production, refresh tokens rotate, reuse of an old token is detected. |
| One-time hand-off | Login link from platform site to shop works once only. |
| Permissions | Checked on every request and again on live (socket) connections. |
| Unapproved shops | Read-only until approved. |
| Rate limits | Login, OTP, chat and general traffic are limited. |
| File safety | Each shop's files live in its own folder; KYC files only visible to Super Admin. |
| Live update privacy | Full order and product details go to shop staff only; customers get a small "changed" signal and updates for their own orders. |
| Trusted proxy | Backend accepts the frontend's shop header only with the shared secret. |

---

## 13. Feature status

### Done

Multi-store platform · seller sign-up and approval · store and plan management · Super Admin dashboard, team and activity log · secure logins (email OTP, Google, hand-off) · products, variants, attributes · categories, brands, tags · inventory and stock history · vendors and purchase orders · orders · cart, wishlist, checkout · shipping · deals, coupons, bundles · banners · reviews with photos and video · POS · invoices · quotes · finance · leads and customers · staff permissions · live chat · live updates · English, Urdu, Arabic with auto-translation · emails · newsletter · dashboards · custom pages · image optimisation · security protections.

### In progress

| Feature | What is left |
| --- | --- |
| Store Editor | More section types, separate mobile/desktop settings, edit text directly on the preview, media library. |
| Loyalty program | Final testing and polish. |
| Referral program | Final testing and polish. |
| Email sending update | Changes in `mailer.js`, `sendEmail.js`, `server.js`, `StoreSettings.js` are not committed yet. |

### Not started

| Feature | Note |
| --- | --- |
| Full end-to-end testing | Backend has automatic tests; full manual testing of all panels is still needed. |
| Ready-made store templates | Only colour/font style presets exist today. |
| Bulk inventory editing | Only bulk "featured" marking exists today. |
| Product SEO | No per-product search title/description yet. |
| Online payment gateway | Only manual methods (cash, COD, card at counter, bank, wallet) are recorded. Confirm if needed. |

### Known issue

- The **Customers** box on the Super Admin dashboard links to `/super-admin/users`, which does not exist (404).

---

## 14. Roadmap

1. Finish the Store Editor.
2. Finish and test the Loyalty and Referral programs.
3. Full end-to-end testing.
4. Ready-made store templates.
5. Bulk inventory editing.
6. Product SEO.
7. Online payment gateway (if needed).
