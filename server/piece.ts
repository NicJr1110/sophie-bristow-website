// The designs in an enquiry: Flash and Mark Making images someone pressed Enquire on.
// The browser only sends references ("<page id>:<image key>"); the contact function looks the
// images up in Sanity itself, so nobody can slip other pictures or links into Sophie's email.
import { escapeHtml } from './email.ts';

/** The most designs one enquiry can carry. Must match MAX_PIECES in src/lib/enquiry.ts. */
export const MAX_PIECES = 12;

export type PieceRef = { page: string; key: string };
type FoundImage = { _key?: string; title?: string; alt?: string; url?: string };
export type FoundPage = { _id: string; name?: string; images?: FoundImage[] | null };
export type Piece = { page: string; name: string; url: string };

const PIECE_REF_RE = /^(page-[a-z0-9-]{1,40}):([A-Za-z0-9_-]{1,64})$/;

/** The well-formed references in what the browser sent, without repeats. Anything else is ignored. */
export function parsePieceRefs(value: unknown): PieceRef[] {
  const refs = new Map<string, PieceRef>();
  for (const v of Array.isArray(value) ? value : [value]) {
    const m = typeof v === 'string' ? PIECE_REF_RE.exec(v) : null;
    if (m && refs.size < MAX_PIECES) refs.set(m[0], { page: m[1], key: m[2] });
  }
  return [...refs.values()];
}

/** The designs that still exist, in the order they were picked. */
export function findPieces(refs: PieceRef[], pages: FoundPage[] | null | undefined): Piece[] {
  const pieces: Piece[] = [];
  for (const ref of refs) {
    const page = pages?.find((p) => p._id === ref.page);
    const image = page?.images?.find((i) => i._key === ref.key);
    if (!page || !image?.url || !/^https:\/\/cdn\.sanity\.io\//.test(image.url)) continue;
    pieces.push({ page: page.name || 'Gallery', name: image.title || image.alt || 'Untitled', url: image.url });
  }
  return pieces;
}

/** How Sophie's notification describes the designs, or null if there are none. */
export function piecesForEmail(pieces: Piece[]): { summary: string; text: string; html: string } | null {
  if (pieces.length === 0) return null;
  const one = pieces.length === 1;
  const heading = one ? 'About this design' : `About these ${pieces.length} designs`;
  // Side by side where there's room, one under another on a phone.
  const card = (p: Piece, i: number) => {
    const label = `${one ? '' : `${i + 1}. `}${p.name}`;
    return `<div style="display:inline-block;vertical-align:top;width:200px;margin:0 16px 18px 0">
         <a href="${escapeHtml(p.url)}"><img src="${escapeHtml(`${p.url}?w=400&auto=format`)}" width="200" alt="${escapeHtml(p.name)}" style="display:block;width:200px;height:auto;border:0"></a>
         <p style="margin:6px 0 0;font-size:14px;line-height:1.35">${escapeHtml(label)}<br><span style="color:#6b6b6b">${escapeHtml(p.page)}</span></p>
       </div>`;
  };
  return {
    summary: one ? `${pieces[0].page}: ${pieces[0].name}` : `${pieces.length} designs`,
    text: `${heading}:\n${pieces.map((p, i) => `${one ? '' : `${i + 1}. `}${p.name} (${p.page})\n${p.url}`).join('\n')}`,
    html: `<p style="margin:0 0 10px"><strong>${heading}:</strong></p>\n       <div>${pieces.map(card).join('')}</div>`,
  };
}
