# Elite Perfumery backend and dashboard

The staff dashboard (`/admin/`) and the small server behind it. **Not live yet:** the public site is built and deployed exactly as before until you follow "Going live" below.

## Run it on your computer

Each command runs in its own terminal tab.

```bash
pnpm api
```

```bash
pnpm dev
```

- Dashboard: http://localhost:5173/admin/
- Website: http://localhost:5173 (uses the backend only while `.env.development.local` contains `VITE_BACKEND=1`)

Create a login, or reset a password:

```bash
pnpm admin:user --name "Ama Mensah" --phone 0241234567 --role owner --password "choose-a-long-one"
```

Roles: `owner` (everything), `staff` (orders, products, customers), `rider` (their own deliveries only).

The first run copies every product from `src/shop/products.ts` into the database. After that, **the dashboard is where products are managed**: `products.ts` is only the fallback the site shows if the backend is unreachable.

## What's in it

| Area | Where |
|---|---|
| Order inbox, statuses, riders, cash collected, "not sent" follow-ups | `server/orders.ts`, `src/admin/pages/Orders.tsx` |
| Products, photos (auto-resized), stock, low-stock alerts, back-in-stock texts | `server/routes/admin.ts`, `src/admin/pages/Products.tsx` |
| Customers, offers opt-in, notes | `src/admin/pages/Customers.tsx` |
| Discount codes | `src/admin/pages/Promos.tsx` |
| Sales reports, rider cash check | `src/admin/pages/Reports.tsx` |
| SMS (Arkesel) and Meta Conversions API | `server/notify.ts` |
| Mobile Money and card (Paystack) | `server/paystack.ts` |
| Rider phone view | `src/admin/pages/Rider.tsx` |

Data lives in one SQLite file, `server/data/shop.db`, with uploaded photos in `server/data/uploads/`. Back up by copying `server/data/`. It's git-ignored.

## Settings (environment variables)

All optional. Without the keys, those features are recorded in the dashboard as "not sent" and everything else works.

| Variable | What it does |
|---|---|
| `PORT` | Server port (default 8790) |
| `DATA_DIR` | Where the database and photos live (default `server/data`). On a server, point this at a persistent volume. |
| `SITE_URL` | Public site address, e.g. `https://eliteperfumery.com` (used in texts and Paystack return links) |
| `ADMIN_URL` | Dashboard address used in new-order texts (defaults to `SITE_URL`) |
| `SITE_ORIGIN` | Only if the site and backend are on different domains: the site's origin, for CORS |
| `SERVE_SITE=1` | Also serve the built website from `dist/`, so one container runs everything |
| `ARKESEL_API_KEY`, `SMS_SENDER_ID` | SMS. The sender ID must be registered with Arkesel (11 characters max). |
| `PAYSTACK_SECRET_KEY` | `sk_test_…` for testing, `sk_live_…` for real money. Webhook URL: `https://<domain>/api/webhooks/paystack` |
| `PAYSTACK_EMAIL_DOMAIN` | Paystack needs an email; customers get `<phone>@<this domain>` (default `customers.eliteperfumery.com`) |
| `META_PIXEL_ID`, `META_ACCESS_TOKEN` | Sends a Purchase event to Meta when an order is delivered (event ID = order ref) |
| `META_TEST_EVENT_CODE` | Optional, for Meta's Test Events screen |

## Going live (when you're ready)

1. Host the server somewhere with a **persistent disk** for `DATA_DIR`: SQLite needs its file to survive redeploys.
2. Build the site with the backend switched on and the dashboard included: `VITE_BACKEND=1 BUILD_ADMIN=1 pnpm build`.
3. Run `SERVE_SITE=1 NODE_ENV=production pnpm api:start` (serves the site, dashboard and API from one port), or keep nginx for the site and proxy `/api/` and `/uploads/` to the server.
4. Create the owner login with `pnpm admin:user` on the server.
5. Add the SMS, Paystack and Meta keys once those accounts exist.

Until then, the current Dockerfile keeps deploying the plain WhatsApp-only site.
