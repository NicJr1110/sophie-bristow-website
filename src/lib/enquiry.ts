// The enquiry someone is putting together: which Flash and Mark Making designs they've picked,
// and what they've typed so far. Kept in the browser for this visit only (sessionStorage), so
// they can go back and add more without losing anything, and cleared once it's sent.
// Browser-only: used by the scripts in Gallery.astro and contact.astro.

/** The most designs one enquiry can carry. Must match MAX_PIECES in server/piece.ts. */
export const MAX_PIECES = 12;

export type Draft = { type?: string; name?: string; email?: string; message?: string };

const PIECES_KEY = 'sophie-bristow:enquiry-pieces';
const DRAFT_KEY = 'sophie-bristow:enquiry-draft';

// If the browser blocks storage, everything still works within the page.
const memory = new Map<string, string>();
const read = (key: string) => {
  try {
    return sessionStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
};
const write = (key: string, value: string) => {
  memory.set(key, value);
  try {
    sessionStorage.setItem(key, value);
  } catch {}
};
const parse = <T>(key: string, fallback: T): T => {
  try {
    return (JSON.parse(read(key) ?? 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
};

/** The chosen designs, in the order they were added ("<page id>:<image key>"). */
export const getPieces = (): string[] => {
  const list = parse<unknown>(PIECES_KEY, []);
  return Array.isArray(list) ? list.filter((r): r is string => typeof r === 'string') : [];
};
export const setPieces = (refs: string[]) => write(PIECES_KEY, JSON.stringify([...new Set(refs)].slice(0, MAX_PIECES)));
export const addPiece = (ref: string) => setPieces([...getPieces(), ref]);
export const removePiece = (ref: string) => setPieces(getPieces().filter((r) => r !== ref));

export const getDraft = (): Draft => parse<Draft>(DRAFT_KEY, {});
export const saveDraft = (changes: Draft) => write(DRAFT_KEY, JSON.stringify({ ...getDraft(), ...changes }));

/** Sent: start afresh. */
export const clearEnquiry = () => {
  for (const key of [PIECES_KEY, DRAFT_KEY]) {
    memory.delete(key);
    try {
      sessionStorage.removeItem(key);
    } catch {}
  }
};
