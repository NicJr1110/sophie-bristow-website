// POST /api/release { token }. Called when someone comes back from Stripe without paying, so
// everything goes back on sale straight away instead of when the 31 minutes run out.
import { json, type Env } from '../../server/env';
import { cancelHold } from '../../server/hold';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const { token } = (await request.json().catch(() => ({}))) as { token?: unknown };
  if (typeof token !== 'string') return json({ error: 'bad_request' }, 400);
  return json({ released: await cancelHold(env, token) });
};
