// POST /api/stripe-webhook. Stripe calls this after checkout. Subscribe the endpoint to:
// checkout.session.completed, checkout.session.async_payment_succeeded,
// checkout.session.expired and charge.refunded
//
// Paid → the order is saved and the stock comes down (together, once), then Sophie and the
// buyer are emailed. If any of that fails we answer 500 and Stripe tries again later; what
// already worked isn't repeated.
import { json, type Env } from '../../server/env';
import { sanityMutate, sanityQuery } from '../../server/sanity';
import { verifyStripeSignature } from '../../server/stripe';
import { linesFromMetadata, stockOf } from '../../server/shop';
import { changeItems, releaseHold } from '../../server/stock';
import { ORDER_FIELDS, orderFromSession, sendOrderEmail, type Order, type Session } from '../../server/order';

type Charge = { payment_intent?: string | null; refunded?: boolean; amount_refunded?: number };

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const payload = await request.text();
  const ok = await verifyStripeSignature(payload, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET);
  if (!ok) return json({ error: 'bad_signature' }, 400);
  const event = JSON.parse(payload) as { type: string; data: { object: unknown } };

  try {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        await paid(env, request, event.data.object as Session);
        break;
      case 'checkout.session.expired': {
        const s = event.data.object as Session;
        const ids = linesFromMetadata(s.metadata).map((l) => l.id);
        if (ids.length && s.metadata?.hold) await releaseHold(env, ids, s.metadata.hold);
        break;
      }
      case 'charge.refunded':
        await refunded(env, event.data.object as Charge);
        break;
    }
  } catch (err) {
    console.error(`${event.type} failed`, err);
    return json({ error: 'try_again' }, 500);
  }
  return json({ received: true });
};

async function paid(env: Env, request: Request, session: Session) {
  if (session.payment_status !== 'paid') return; // finishes later
  const sold = linesFromMetadata(session.metadata);
  if (sold.length === 0) return; // not one of ours

  const order = await orderFromSession(session);
  const find = () => sanityQuery<Order | null>(env, `*[_id == $id][0]{${ORDER_FIELDS}}`, { id: order._id });
  await changeItems(
    env,
    sold.map((l) => l.id),
    (item) => ({
      stock: Math.max(0, stockOf(item) - (sold.find((l) => l.id === item._id.replace(/^drafts\./, ''))?.quantity ?? 0)),
      holds: (item.holds ?? []).filter((h) => h._key !== session.metadata?.hold),
    }),
    // Stripe can tell us twice; the second time the order is already here and nothing changes.
    async () => ((await find()) ? false : [{ create: order }]),
  );

  const saved = (await find()) ?? order;
  const results = await Promise.allSettled([
    sendOrderEmail(env, request, saved, 'sold'),
    sendOrderEmail(env, request, saved, 'confirmation'),
  ]);
  const failed = results.find((r) => r.status === 'rejected');
  if (failed) throw (failed as PromiseRejectedResult).reason;
}

/** Sophie refunds in Stripe; the order here follows. (Partly refunded: noted, but it stays as it is.) */
async function refunded(env: Env, charge: Charge) {
  if (!charge.payment_intent) return;
  const id = await sanityQuery<string | null>(env, `*[_type == "order" && stripePayment == $p][0]._id`, { p: charge.payment_intent });
  if (!id) return;
  const res = await sanityMutate(env, [
    { patch: { id, set: { refunded: (charge.amount_refunded ?? 0) / 100, ...(charge.refunded ? { status: 'refunded' } : {}) } } },
  ]);
  if (!res.ok) throw new Error(`refund not recorded: ${res.status}`);
}
