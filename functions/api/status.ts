// GET /api/status → { [itemId]: how many can be bought right now }. Live, never cached.
import { json, type Env } from '../../server/env';
import { sanityQuery } from '../../server/sanity';
import { leftOf, type ShopItem } from '../../server/shop';

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  if (!env.PUBLIC_SANITY_PROJECT_ID) return json({});
  try {
    const items = await sanityQuery<Pick<ShopItem, '_id' | 'stock' | 'status' | 'holds'>[]>(
      env,
      `*[_type == "artwork"]{ _id, stock, status, holds }`,
    );
    const now = Date.now();
    return json(Object.fromEntries(items.map((i) => [i._id, leftOf(i, now)])));
  } catch (err) {
    console.error('status failed', err);
    return json({ error: 'unavailable' }, 503);
  }
};
