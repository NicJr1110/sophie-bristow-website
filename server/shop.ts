// The shop's rules: how many are left, what's in a basket, what postage costs.
// Used by the server functions and by the basket page, so both always agree.

export const POSTAGE_SIZES = ['small', 'medium', 'large'] as const;
export type PostageSize = (typeof POSTAGE_SIZES)[number];
/** Prices in pounds: the first item, and each extra one in the same order. */
export type PostagePrices = Record<PostageSize, { first: number; extra: number }>;

/** Someone is paying for these right now. `_key` is a hash, so it can't be used to cancel them. */
export type Hold = { _key: string; _type?: 'hold'; quantity: number; until: string; session?: string };

export type ShopItem = {
  _id: string;
  _rev: string;
  title: string;
  price?: number;
  stock?: number;
  postage?: string;
  holds?: Hold[] | null;
  /** From before items had a number in stock; only read when `stock` is empty. */
  status?: string;
  image?: { asset?: { _ref: string } };
};
export const ITEM_FIELDS = `_id, _rev, title, price, stock, postage, holds, status, image`;

export type BasketLine = { id: string; quantity: number };
export const MAX_LINES = 20;
export const MAX_QUANTITY = 50;

/** How long a checkout holds its items. Stripe's minimum is 30 minutes; 31 gives headroom. */
export const HOLD_MINUTES = 31;

/** Price is entered in pounds in the Studio; Stripe wants integer pence. */
export const toPence = (pounds: number) => Math.round(pounds * 100);

/** Sanity document IDs are safe characters only. A dot means a draft or something private. */
export const isItemId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);

/** How many Sophie has, whether or not someone is part-way through buying them. Empty counts as one. */
export function stockOf(item: Pick<ShopItem, 'stock' | 'status'>): number {
  if (typeof item.stock === 'number') return Math.max(0, Math.floor(item.stock));
  return item.status === 'sold' ? 0 : 1;
}

export const liveHolds = (item: Pick<ShopItem, 'holds'>, now = Date.now()) =>
  (item.holds ?? []).filter((h) => Date.parse(h.until) > now);

/** How many someone could buy right now. */
export function leftOf(item: Pick<ShopItem, 'stock' | 'status' | 'holds'>, now = Date.now()): number {
  return Math.max(0, stockOf(item) - liveHolds(item, now).reduce((n, h) => n + h.quantity, 0));
}

/** A size left empty is charged as large, so Sophie is never out of pocket. */
export const sizeOf = (postage: unknown): PostageSize =>
  POSTAGE_SIZES.includes(postage as PostageSize) ? (postage as PostageSize) : 'large';

/** The Studio's postage prices, or null until every one is filled in (0 is fine: free). */
export function readPostage(raw: unknown): PostagePrices | null {
  const out = {} as PostagePrices;
  for (const size of POSTAGE_SIZES) {
    const p = (raw as Record<string, { first?: unknown; extra?: unknown }> | null | undefined)?.[size];
    const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
    if (!ok(p?.first) || !ok(p?.extra)) return null;
    out[size] = { first: p.first, extra: p.extra };
  }
  return out;
}

/**
 * Postage for a whole order, in pence. The dearest thing to post pays its full price and
 * everything else pays its own "extra" price, so a card rides along with a large piece but
 * two large pieces cost more than one.
 */
export function postagePence(lines: { postage: unknown; quantity: number }[], prices: PostagePrices): number {
  let extras = 0;
  let dearest: PostageSize | null = null;
  for (const line of lines) {
    if (line.quantity < 1) continue;
    const size = sizeOf(line.postage);
    extras += toPence(prices[size].extra) * line.quantity;
    if (!dearest || prices[size].first > prices[dearest].first) dearest = size;
  }
  return dearest ? extras - toPence(prices[dearest].extra) + toPence(prices[dearest].first) : 0;
}

/** Read a basket sent by the browser. Null if any of it is malformed. */
export function parseBasket(value: unknown): BasketLine[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_LINES) return null;
  const lines = new Map<string, number>();
  for (const entry of value) {
    const { id, quantity } = (entry ?? {}) as { id?: unknown; quantity?: unknown };
    if (!isItemId(id) || !Number.isInteger(quantity) || (quantity as number) < 1) return null;
    lines.set(id, (lines.get(id) ?? 0) + (quantity as number));
  }
  if ([...lines.values()].some((q) => q > MAX_QUANTITY)) return null;
  return [...lines].map(([id, quantity]) => ({ id, quantity }));
}

/* ---------- What was bought, carried through Stripe ---------- */

export type SoldLine = { id: string; quantity: number; pence: number; title: string };

/** One metadata entry per line ("item_0": "2|350|<id>|<title>"), within Stripe's 500-character limit. */
export function linesToMetadata(lines: SoldLine[]): Record<string, string> {
  return Object.fromEntries(
    lines.map((l, i) => [`item_${i}`, `${l.quantity}|${l.pence}|${l.id}|${l.title.slice(0, 250)}`]),
  );
}

export function linesFromMetadata(metadata: Record<string, string> | null | undefined): SoldLine[] {
  const lines: SoldLine[] = [];
  for (let i = 0; i < MAX_LINES; i++) {
    const m = /^(\d+)\|(\d+)\|([A-Za-z0-9_-]+)\|([\s\S]*)$/.exec(metadata?.[`item_${i}`] ?? '');
    if (!m) break;
    lines.push({ quantity: Number(m[1]), pence: Number(m[2]), id: m[3], title: m[4] });
  }
  return lines;
}
