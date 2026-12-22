// Changing how many are left, safely: everything in an order changes together or not at all,
// and never on top of someone else's change.
import type { Env } from './env';
import { sanityMutate, sanityQuery, type Mutation } from './sanity';
import { ITEM_FIELDS, type ShopItem } from './shop';

const TRIES = 6;

/** The browser keeps the token; the Studio only ever stores this, so nobody else can use it. */
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

/**
 * Change several shop items in one go. `change` gets each item as it is right now and returns
 * the fields to set. If anything moved in the meantime, it all starts again from fresh.
 *
 * Unpublished edits are changed too, so Sophie publishing an unrelated edit can't undo a sale.
 *
 * `before` runs first on every try: it can stop everything by returning false, or add more
 * changes to go through together with these (e.g. the order itself).
 */
export async function changeItems(
  env: Env,
  ids: string[],
  change: (item: ShopItem) => Partial<ShopItem>,
  before?: (published: ShopItem[]) => Promise<Mutation[] | false> | Mutation[] | false,
): Promise<boolean> {
  for (let attempt = 0; attempt < TRIES; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 60 * attempt + Math.random() * 80));
    const docs = await sanityQuery<ShopItem[]>(
      env,
      `*[_type == "artwork" && _id in $ids]{${ITEM_FIELDS}}`,
      { ids: ids.flatMap((id) => [id, `drafts.${id}`]) },
      'raw',
    );
    const extra = before ? await before(docs.filter((d) => !d._id.startsWith('drafts.'))) : [];
    if (extra === false) return false;
    const mutations: Mutation[] = [
      ...extra,
      ...docs.map((d) => ({ patch: { id: d._id, ifRevisionID: d._rev, set: change(d) } })),
    ];
    if (mutations.length === 0) return true;
    const res = await sanityMutate(env, mutations);
    if (res.ok) return true;
    const detail = await res.text();
    // 409: something changed since we looked (404: an edit was just published). Anything else is a fault.
    if (res.status !== 409 && res.status !== 404) throw new Error(`Sanity mutation ${res.status}: ${detail}`);
  }
  throw new Error('Sanity kept changing; gave up');
}

/** Let go of everything a checkout was holding. */
export const releaseHold = (env: Env, ids: string[], hold: string) =>
  changeItems(env, ids, (item) => ({ holds: (item.holds ?? []).filter((h) => h._key !== hold) }));
