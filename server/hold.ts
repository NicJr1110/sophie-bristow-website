import type { Env } from './env';
import { sanityQuery } from './sanity';
import type { Hold } from './shop';
import { hashToken, releaseHold } from './stock';
import { stripeRequest } from './stripe';

/**
 * Someone left checkout without paying: put everything back on sale. The token proves it was
 * this browser's checkout. False if there was nothing to let go of, or they had already paid.
 */
export async function cancelHold(env: Env, token: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/.test(token)) return false;
  const hold = await hashToken(token);
  const items = await sanityQuery<{ _id: string; holds: Hold[] }[]>(
    env,
    `*[_type == "artwork" && $hold in holds[]._key]{ _id, holds }`,
    { hold },
  );
  if (items.length === 0) return false;
  const session = items.flatMap((i) => i.holds).find((h) => h._key === hold)?.session;
  // Without the session we can't close Stripe's page, so someone could still pay: leave the hold to lapse.
  if (!session) return false;
  try {
    await stripeRequest(env.STRIPE_SECRET_KEY, 'POST', `checkout/sessions/${session}/expire`, {});
  } catch (err) {
    // Already paid or already closed: the webhook decides what happens next.
    console.error('expire failed', err);
    return false;
  }
  await releaseHold(env, items.map((i) => i._id), hold);
  return true;
}
