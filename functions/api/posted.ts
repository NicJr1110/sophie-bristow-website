// POST /api/posted { order }. The Studio calls this after "Mark as posted", to email the buyer.
//
// It needs no password: it only ever sends an email that is already due, once, to the address
// on an order that Sophie has marked as posted in the Studio. Order IDs aren't public.
import { json, type Env } from '../../server/env';
import { sanityQuery } from '../../server/sanity';
import { ORDER_FIELDS, ORDER_ID_RE, sendOrderEmail, type Order } from '../../server/order';

const CORS = { 'Access-Control-Allow-Origin': '*' };

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const { order: id } = ((await request.json().catch(() => null)) ?? {}) as { order?: unknown };
  if (typeof id !== 'string' || !ORDER_ID_RE.test(id)) return json({ error: 'bad_request' }, 400, CORS);
  try {
    const order = await sanityQuery<Order | null>(env, `*[_type == "order" && _id == $id][0]{${ORDER_FIELDS}}`, { id });
    if (!order) return json({ error: 'not_found' }, 404, CORS);
    if (order.status !== 'posted') return json({ error: 'not_posted' }, 409, CORS);
    if (!order.customer?.email) return json({ error: 'no_email' }, 409, CORS);
    await sendOrderEmail(env, request, order, 'posted');
    return json({ ok: true }, 200, CORS);
  } catch (err) {
    console.error('posted email failed', err);
    return json({ error: 'send_failed' }, 502, CORS);
  }
};
