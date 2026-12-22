// POST /api/checkout { items: [{ id, quantity }], expected, previous? } → { url, token }
// Holds everything in the basket for 31 minutes, then opens a Stripe-hosted Checkout page.
// If anything has changed since the page was built (sold, price, postage) → 409 with the
// current details, so the basket can show them before anyone pays.
import { json, siteOrigin, type Env } from '../../server/env';
import { sanityQuery } from '../../server/sanity';
import { stripeRequest } from '../../server/stripe';
import { changeItems, hashToken, releaseHold } from '../../server/stock';
import { cancelHold } from '../../server/hold';
import {
  HOLD_MINUTES, leftOf, linesToMetadata, liveHolds, parseBasket, postagePence, readPostage, toPence,
  type ShopItem,
} from '../../server/shop';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const body = (await request.json().catch(() => null)) as { items?: unknown; expected?: unknown; previous?: unknown } | null;
  const basket = parseBasket(body?.items);
  if (!basket) return json({ error: 'bad_request' }, 400);

  // They came back from Stripe without paying and are trying again: let go of the first attempt.
  if (typeof body?.previous === 'string') await cancelHold(env, body.previous).catch((e) => console.error('previous hold', e));

  const settings = await sanityQuery<{ postage: unknown; hasDelivery: boolean }>(
    env,
    `{ "postage": *[_id == "shopSettings"][0].postage, "hasDelivery": defined(*[_id == "page-delivery"][0]._id) }`,
  );
  const prices = readPostage(settings.postage);
  if (!prices) return json({ error: 'no_postage_prices' }, 503);

  // 1. Hold everything, or nothing.
  const token = crypto.randomUUID();
  const hold = await hashToken(token);
  const ids = basket.map((l) => l.id);
  const expiresAt = Math.floor(Date.now() / 1000) + HOLD_MINUTES * 60;
  let items: ShopItem[] = [];
  let postage = 0;
  const held = await changeItems(
    env,
    ids,
    (item) => ({
      holds: [
        ...liveHolds(item),
        {
          _key: hold,
          _type: 'hold',
          quantity: basket.find((l) => l.id === item._id.replace(/^drafts\./, ''))!.quantity,
          // a little longer than the checkout, so a last-second payment is still theirs
          until: new Date((expiresAt + 120) * 1000).toISOString(),
        },
      ],
    }),
    (published) => {
      items = published;
      const lines = basket.map((l) => ({ ...l, item: published.find((i) => i._id === l.id) }));
      if (lines.some(({ item, quantity }) => !item || !(item.price! > 0) || leftOf(item) < quantity)) return false;
      postage = postagePence(lines.map((l) => ({ postage: l.item!.postage, quantity: l.quantity })), prices);
      const total = lines.reduce((n, l) => n + toPence(l.item!.price!) * l.quantity, postage);
      return total === body!.expected ? [] : false;
    },
  );
  if (!held) {
    return json(
      { error: 'changed', postage: prices, items: Object.fromEntries(items.map((i) => [i._id, { left: leftOf(i), price: i.price ?? 0, size: i.postage }])) },
      409,
    );
  }

  // 2. Stripe takes it from here. Its page closes when the hold does.
  const site = siteOrigin(env, request);
  const countries = (env.SHIP_COUNTRIES || 'GB').split(',').map((c) => c.trim().toUpperCase()).filter(Boolean);
  const lines = basket.map((l) => ({ ...l, item: items.find((i) => i._id === l.id)! }));
  try {
    const session = await stripeRequest<{ id: string; url: string }>(env.STRIPE_SECRET_KEY, 'POST', 'checkout/sessions', {
      mode: 'payment',
      // Cards, Apple Pay and Google Pay: they pay there and then. Slower methods could finish after the hold has gone.
      payment_method_types: ['card'],
      line_items: lines.map(({ item, quantity }) => {
        const image = imageForStripe(env, item);
        return {
          quantity,
          price_data: {
            currency: 'gbp',
            unit_amount: toPence(item.price!),
            product_data: { name: item.title, ...(image ? { images: [image] } : {}) },
          },
        };
      }),
      shipping_options: [
        {
          shipping_rate_data: {
            type: 'fixed_amount',
            display_name: 'Postage',
            fixed_amount: { amount: postage, currency: 'gbp' },
          },
        },
      ],
      shipping_address_collection: { allowed_countries: countries },
      phone_number_collection: { enabled: true },
      ...(settings.hasDelivery
        ? { custom_text: { submit: { message: `See our [delivery and returns](${site}/delivery-and-returns/) information.` } } }
        : {}),
      expires_at: expiresAt,
      metadata: {
        hold,
        ...linesToMetadata(lines.map(({ item, quantity }) => ({ id: item._id, quantity, pence: toPence(item.price!), title: item.title }))),
      },
      success_url: `${site}/thank-you/?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}/checkout-cancelled/?t=${token}`,
    });

    // Remember the session, so cancelling can close Stripe's page too.
    await changeItems(env, ids, (item) => ({
      holds: (item.holds ?? []).map((h) => (h._key === hold ? { ...h, session: session.id } : h)),
    })).catch((e) => console.error('could not link hold to session', e));
    return json({ url: session.url, token });
  } catch (err) {
    console.error('checkout failed', err);
    await releaseHold(env, ids, hold).catch((e) => console.error('could not release hold', e)); // it lapses by itself anyway
    return json({ error: 'checkout_failed' }, 502);
  }
};

function imageForStripe(env: Env, item: ShopItem): string | null {
  const ref = item.image?.asset?._ref;
  if (!ref) return null;
  const [, assetId, dims, ext] = ref.split('-');
  const dataset = env.PUBLIC_SANITY_DATASET || 'production';
  return `https://cdn.sanity.io/images/${env.PUBLIC_SANITY_PROJECT_ID}/${dataset}/${assetId}-${dims}.${ext}?w=800&fm=jpg`;
}
