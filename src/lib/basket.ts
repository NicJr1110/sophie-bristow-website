// What's in the basket, kept in this browser: { item id: how many }. Prices and what's left
// always come from the page and the server, never from here.
// Browser-only: used by the scripts in Header.astro, shop.astro and basket.astro.
import { MAX_LINES, MAX_QUANTITY } from '../../server/shop';

const KEY = 'sophie-bristow:basket';
const TOKEN_KEY = 'sophie-bristow:checkout';

// If the browser blocks storage, everything still works within the page.
const memory = new Map<string, string>();
const read = (key: string) => {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
};
const write = (key: string, value: string | null) => {
  if (value === null) memory.delete(key);
  else memory.set(key, value);
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
};

export type Basket = Record<string, number>;

export function getBasket(): Basket {
  try {
    const raw = JSON.parse(read(KEY) ?? '{}') as Basket;
    return Object.fromEntries(Object.entries(raw).filter(([, n]) => Number.isInteger(n) && n > 0));
  } catch {
    return {};
  }
}

/** Set how many of something are in the basket (0 takes it out). False if the basket is full. */
export function setInBasket(id: string, quantity: number): boolean {
  const basket = getBasket();
  if (quantity > 0 && !(id in basket) && Object.keys(basket).length >= MAX_LINES) return false;
  if (quantity > 0) basket[id] = Math.min(quantity, MAX_QUANTITY);
  else delete basket[id];
  write(KEY, JSON.stringify(basket));
  dispatchEvent(new Event('basket:change'));
  return true;
}

export const basketCount = () => Object.values(getBasket()).reduce((n, q) => n + q, 0);

export function clearBasket() {
  write(KEY, null);
  write(TOKEN_KEY, null);
  dispatchEvent(new Event('basket:change'));
}

/** The checkout this browser opened last, so coming back without paying can let go of it. */
export const getCheckout = () => read(TOKEN_KEY);
export const setCheckout = (token: string | null) => write(TOKEN_KEY, token);
