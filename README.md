# Sophie Bristow – website

Gallery and shop for Sophie Bristow's tattoo flash, mark making and original artwork.
Full specification: [Sophie Bristow Website – Specification](https://claude.ai/artifact/X36dXtCs22pJLP3pB7cYZs).

| Part | Tech | Cost |
| --- | --- | --- |
| Site | Astro, fully static (`src/`) | free |
| Server logic | Cloudflare Pages Functions (`functions/api/`, shared code in `server/`) | free tier |
| CMS | Sanity Studio (`studio/`) | free plan |
| Payments | Stripe Checkout (hosted) | 1.5% + 20p per UK card |
| Email | Resend | free (3,000/month, 100/day) |

The functions call Sanity, Stripe and Resend with plain `fetch`, so they need no npm packages.

## Run it now (no accounts needed)

```bash
npm install
npm run dev        # http://localhost:4321, uses placeholder content and images
```

With `PUBLIC_SANITY_PROJECT_ID` blank, every page renders with sample content, so you can work on layout and design straight away.

## Pages

| URL | What |
| --- | --- |
| `/` | Logo, then the menu in one line across the middle (stacked on phones), flowers in the corner. The grass intro plays once per visit |
| `/flash/`, `/mark-making/` | Shared gallery template (`src/components/Gallery.astro`), A4-shaped tiles, enlarged view and Enquire |
| `/shop/`, `/shop-options/` | Hidden while the shop is switched off in Site settings. Category chooser, then the same grid plus descriptions and "Add to basket"; live stock from `/api/status` |
| `/basket/` | Quantities, postage, then Stripe. Kept in the browser (`src/lib/basket.ts`); the rules are shared with the server (`server/shop.ts`) |
| `/delivery-and-returns/`, `/privacy/` | Written in the Studio. Linked in the footer once published (delivery only while the shop is on) |
| `/bio/` | Photo on top, rich text below |
| `/contact/` | Pick an enquiry type, then name, email, message (plus a honeypot). Can carry up to 12 Flash / Mark Making designs, kept in the browser until it's sent (`src/lib/enquiry.ts`) |
| `/thank-you/`, `/checkout-cancelled/` | Stripe return pages |

Breakpoints: small < 768px (2 columns, burger), medium 768–1024px (3 columns, burger), laptop ≥ 1025px (3 columns, menu across the top). Every page sits in one column: `--channel` wide with `--gutter` either side, set at the top of `src/styles/global.css` along with the tile shape. Change the site's margins there, not page by page.

Page names, button labels and other small wording come from the Studio's **Site text**; the starting values are in `studio/siteTextDefaults.ts`.

## API

| Endpoint | Does |
| --- | --- |
| `POST /api/checkout` | Checks the whole basket (stock, prices, postage), holds it for 31 min (all or nothing, via Sanity `ifRevisionID`), creates a Stripe Checkout session that expires at the same time. 409 with current details if anything changed |
| `POST /api/stripe-webhook` | Verifies the signature. Paid → saves the order, lowers stock, emails Sophie and the buyer. Expired → lets go of the hold. Refunded → updates the order. Answers 500 if an email fails, so Stripe retries; nothing is repeated |
| `POST /api/release` | Someone left checkout without paying: closes the Stripe session and frees everything immediately |
| `POST /api/posted` | The Studio's "Mark as posted" calls this to email the buyer. Only ever sends an email that's due, once |
| `GET /api/status` | `{ id: how many are left }`, uncached (held items don't count) |
| `POST /api/contact` | Validates (all fields + enquiry type required), rate-limits, emails Sophie with pictures of any designs they picked (reply-to = sender), then sends the auto-reply template mapped to the chosen enquiry type (or the away message) |

## Setting up the services

### 1. Sanity

You can practise on your own Sanity project and switch to Sophie's later. That's just the project ID env vars. Or keep the project and invite her as Administrator.

```bash
cd studio
npm install
npx sanity login
npx sanity init --env      # or create a project at sanity.io/manage and copy the ID into studio/.env
npm run dev                # Studio at http://localhost:3333
npm run deploy             # hosts it at https://sophie-bristow.sanity.studio
```

At sanity.io/manage:
- Dataset **production**, visibility **public**. The site reads published content at build time.
- **API → Tokens**: create an **Editor** token and set it as `SANITY_WRITE_TOKEN`. Only the server functions get it.
- **API → CORS origins**: add `http://localhost:3333` and the deployed studio URL.
- In the Studio, open each item in the sidebar once and publish it (Flash, Mark Making, Artwork page intro, Bio, Site settings).
- Under **Contact form**, create email templates first (e.g. "Tattoo reply", "General reply"), then enquiry types ("Tattoo" order 1, "Other" order 2), each pointing at a template. Two types can share one template. Enquiry types show on the form after the next site build.

### 2. Stripe (Sophie's account, Nic as Developer)

1. Test mode first. Under **Developers → API keys**, create a **restricted key** with write access to Checkout Sessions and Shipping Rates. Set it as `STRIPE_SECRET_KEY`.
2. Under **Developers → Webhooks**, add an endpoint at `https://<site>/api/stripe-webhook` with events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired` and `charge.refunded`. Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.
3. Locally: `stripe listen --forward-to localhost:8788/api/stripe-webhook`.
4. Test with card `4242 4242 4242 4242`. Repeat steps 1–2 in live mode when ready.

### 3. Resend

Verify Sophie's domain (DNS records in Cloudflare), create an API key and set it as `RESEND_API_KEY`. Set `EMAIL_FROM` to an address on that domain. The auto-reply goes to strangers, so the domain **must** be verified.

### 4. Cloudflare Pages

- Connect this repo. Build command `npm run build`, output `dist`.
- Add every variable from `.env.example` under Settings → Variables and Secrets.
- Optional: create a KV namespace, bind it as `RATE_LIMIT`, and the contact form limits to 5 per IP per hour.
- Add a **Deploy Hook** and paste it into a Sanity webhook (sanity.io/manage → API → Webhooks) so publishing in the Studio rebuilds the site. Sold status doesn't need this, because it's live.

### Studio auto-deploy (GitHub Actions)

`.github/workflows/deploy-studio.yml` redeploys the Studio whenever anything in `studio/` is pushed to `main`. You can also run it from the **Actions** tab with **Run workflow**. One-off setup under GitHub → Settings → Secrets and variables → Actions:

- **Secret** `SANITY_AUTH_TOKEN`: a Sanity token with the *Deploy Studio* permission.
- **Variable** `SANITY_STUDIO_PROJECT_ID`: the Sanity project ID.

### Coming-soon mode (launch switch)

Sanity → **Site settings → Coming soon**. When it's on, every page shows a holding page (name, message, Instagram link) and `/api/*` keeps working. `functions/_middleware.ts` checks the switch live, with a ~30s cache, so turning it off goes live **without a deploy**. If Sanity can't be reached, it fails open and shows the real site.

- Sophie previews the real site by opening `https://<site>/?preview=<preview key>` once per device (cookie, 30 days). `?preview=off` exits. Changing the key revokes old links.
- New docs default to **on**. Set `SANITY_STUDIO_SITE_URL` in `studio/.env` so the Studio shows the full preview link.
- Content edits still need a rebuild to appear, so set up the Sanity → Cloudflare deploy hook (above) before handover.
- `public/_routes.json` keeps static assets out of the middleware, to save free-tier function calls.

### Full local test with functions

```bash
cp .env.example .dev.vars   # fill in
npm run preview             # builds, then wrangler serves site + functions on :8788
```

## Orders and personal data

Orders are saved in Sanity so Sophie can tick them off. The dataset is public, but Sanity keeps any document with a dot in its ID private, so **order IDs must keep the `order.` prefix** (`server/order.ts`). That's also why orders can't be duplicated in the Studio. "Mark as posted" is `studio/orderActions.tsx`.

An item's `stock` is the only thing that decides whether it's sold. `holds` lists checkouts in progress.

## Tests

```bash
npm test   # webhook signatures, Stripe encoding, stock, postage, baskets, rich-text escaping
```
