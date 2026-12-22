import { DOC_IDS, NAV, SANITY } from './config';
import { picFromSanity, picPlaceholder, sanityImageUrl, type Pic, type SanityImage } from './images';
import { portableTextToHtml } from './portableText';
import { leftOf, readPostage, type Hold, type PostagePrices } from '../../server/shop';
import { SITE_TEXT_DEFAULTS, type SiteText } from '../../studio/siteTextDefaults';

export type GalleryItem = {
  id: string;
  title?: string;
  pic: Pic;
  /** Flash / Mark Making: this design's reference and its link to the contact form. */
  ref?: string;
  enquireHref?: string;
  // Shop only
  price?: number;
  tags?: string[];
  /** How many can be bought (0: sold). The page checks again live. */
  left?: number;
  postage?: string;
  description?: string;
};

export type Gallery = { title: string; intro: string; items: GalleryItem[] };

/** True when a Sanity project is configured; otherwise placeholder content is used. */
export const hasSanity = Boolean(SANITY.projectId);

async function query<T>(groq: string, params: Record<string, unknown> = {}): Promise<T> {
  const url = new URL(
    `https://${SANITY.projectId}.api.sanity.io/v${SANITY.apiVersion}/data/query/${SANITY.dataset}`,
  );
  url.searchParams.set('query', groq);
  url.searchParams.set('perspective', 'published');
  for (const [k, v] of Object.entries(params)) url.searchParams.set(`$${k}`, JSON.stringify(v));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Sanity query failed (${res.status}): ${await res.text()}`);
  return ((await res.json()) as { result: T }).result;
}

/* ---------- Site settings ---------- */

export type Settings = { backgroundUrl: string; showShop: boolean };
let settingsPromise: Promise<Settings> | null = null;

export function getSettings(): Promise<Settings> {
  settingsPromise ??= (async () => {
    // Without Sanity (fresh clone) show everything, so the whole site can be worked on.
    if (!hasSanity) return { backgroundUrl: '/splash-flower.png', showShop: true };
    const s = await query<{ background?: SanityImage; showShop?: boolean } | null>(
      `*[_id == $id][0]{ background, showShop }`,
      { id: DOC_IDS.settings },
    );
    return {
      backgroundUrl: sanityImageUrl(s?.background, { w: 1600 }) || '/splash-flower.png',
      // Shop is off unless Sophie has switched it on ("Show shop" in Site settings).
      showShop: s?.showShop === true,
    };
  })();
  return settingsPromise;
}

/* ---------- Site text (Studio → Site text) ---------- */

export type { SiteText };
let textPromise: Promise<SiteText> | null = null;

/** The site's wording: Sophie's version from the Studio, with the starting wording for anything left empty. */
export function getSiteText(): Promise<SiteText> {
  textPromise ??= (async () => {
    const doc = hasSanity
      ? await query<Partial<Record<keyof SiteText, unknown>> | null>(`*[_id == $id][0]`, { id: DOC_IDS.siteText })
      : null;
    const text = { ...SITE_TEXT_DEFAULTS };
    for (const key of Object.keys(text) as (keyof SiteText)[]) {
      const value = doc?.[key];
      if (typeof value === 'string' && value.trim()) text[key] = value.trim();
    }
    return text;
  })();
  return textPromise;
}

export type NavItem = { href: string; label: string };

/** The page name for a menu link, e.g. pageName(text, '/flash/') → "Flash". */
export const pageName = (text: SiteText, href: string) => text[NAV.find((n) => n.href === href)?.text ?? 'navFlash'];

/** Menu items with Sophie's page names, without Shop while the shop is switched off. */
export async function getNav(): Promise<NavItem[]> {
  const [{ showShop }, text] = await Promise.all([getSettings(), getSiteText()]);
  return NAV.filter((item) => showShop || item.href !== '/shop/').map((item) => ({ href: item.href, label: text[item.text] }));
}

/* ---------- Galleries (Flash, Mark Making) ---------- */

type GalleryDoc = {
  title?: string;
  introText?: string;
  enquiryType?: string;
  images?: (SanityImage & { _key: string; title?: string })[];
};

/** A gallery image as the contact form refers to it: "<page id>:<image key>", e.g. "page-flash:3f9a1c". */
export const pieceRef = (pageId: string, key: string) => `${pageId}:${key}`;

/** The contact link for a piece, with the page's enquiry type (Studio → page → "Enquiry type") chosen. */
export function enquireHref(pageId: string, key: string, enquiryType?: string): string {
  const p = new URLSearchParams();
  if (enquiryType) p.set('about', enquiryType);
  p.set('piece', pieceRef(pageId, key));
  return `/contact/?${p}`;
}

/** A gallery page's images and intro. `title` is the page's name (from Site text). */
export async function getGallery(docId: string, title: string): Promise<Gallery> {
  if (!hasSanity) return sampleGallery(docId, title);
  const [doc, types] = await Promise.all([
    query<GalleryDoc | null>(`*[_id == $id][0]{ introText, "enquiryType": enquiryType._ref, images }`, { id: docId }),
    getEnquiryTypes(),
  ]);
  // Until Sophie picks an enquiry type on the page itself, go by the types' names: Flash is
  // "Tattoo"; Mark Making is "Mark making" if there is one, otherwise "Other". So Enquire
  // always goes straight to the form. (Also covers a type she has since deleted.)
  const named = (re: RegExp) => types.find((t) => re.test(t.label))?.id;
  const chosen = types.find((t) => t.id === doc?.enquiryType)?.id;
  const enquiryType = chosen ?? (docId === DOC_IDS.flash ? named(/tattoo|flash/i) : (named(/mark/i) ?? named(/other/i)));
  const items: GalleryItem[] = [];
  for (const img of doc?.images ?? []) {
    const pic = picFromSanity(img, img.title ?? '');
    if (!pic) continue;
    items.push({
      id: img._key,
      title: img.title,
      pic,
      ref: pieceRef(docId, img._key),
      enquireHref: enquireHref(docId, img._key, enquiryType),
    });
  }
  return { title, intro: doc?.introText ?? '', items };
}

export type Piece = { ref: string; page: string; title: string; thumb: string; type?: string };

/** Every Flash and Mark Making image, for the contact form's list of chosen designs. */
export async function getEnquirePieces(): Promise<Piece[]> {
  const text = await getSiteText();
  const pages = [
    { id: DOC_IDS.flash, title: pageName(text, '/flash/') },
    { id: DOC_IDS.markMaking, title: pageName(text, '/mark-making/') },
  ];
  const pieces: Piece[] = [];
  for (const page of pages) {
    const gallery = await getGallery(page.id, page.title);
    for (const item of gallery.items) {
      pieces.push({
        ref: pieceRef(page.id, item.id),
        page: page.title,
        title: item.title || item.pic.alt || 'Untitled',
        thumb: item.pic.thumb(240),
        type: new URLSearchParams(item.enquireHref?.split('?')[1]).get('about') ?? undefined,
      });
    }
  }
  return pieces;
}

/* ---------- Artwork (shop) ---------- */

type ArtworkDoc = {
  _id: string;
  title: string;
  description?: string;
  price?: number;
  stock?: number;
  status?: string;
  holds?: Hold[] | null;
  postage?: string;
  image?: SanityImage;
  tags?: (string | null)[];
};

export async function getArtworkGallery(): Promise<Gallery> {
  if (!hasSanity) return sampleArtwork();
  const [page, docs] = await Promise.all([
    query<GalleryDoc | null>(`*[_id == $id][0]{ title, introText }`, { id: DOC_IDS.artwork }),
    query<ArtworkDoc[]>(
      `*[_type == "artwork" && !(_id in path("drafts.**"))] | order(order asc, _createdAt desc){
        _id, title, description, price, stock, status, holds, postage, image, "tags": tags[]->slug.current
      }`,
    ),
  ]);
  const items: GalleryItem[] = [];
  for (const d of docs) {
    const pic = picFromSanity(d.image, d.title);
    if (!pic) continue;
    items.push({
      id: d._id,
      title: d.title,
      description: d.description,
      price: d.price,
      left: leftOf(d),
      postage: d.postage,
      tags: (d.tags ?? []).filter((t): t is string => Boolean(t)),
      pic,
    });
  }
  return { title: page?.title || 'Shop', intro: page?.introText ?? '', items };
}

/** What postage costs, or null until Sophie has filled in every price. */
export async function getPostage(): Promise<PostagePrices | null> {
  if (!hasSanity) return { small: { first: 2, extra: 0 }, medium: { first: 5, extra: 2 }, large: { first: 15, extra: 10 } };
  return readPostage(await query<unknown>(`*[_id == $id][0].postage`, { id: DOC_IDS.shopSettings }));
}

/* ---------- Delivery and returns, and Privacy ---------- */

export type InfoPages = { delivery: string; privacy: string };
let infoPromise: Promise<InfoPages> | null = null;

/** Each page's text as HTML, or '' until it's published. Delivery only counts while the shop is on. */
export function getInfoPages(): Promise<InfoPages> {
  infoPromise ??= (async () => {
    if (!hasSanity) return { delivery: '<p>Placeholder delivery and returns page.</p>', privacy: '<p>Placeholder privacy page.</p>' };
    const [docs, { showShop }] = await Promise.all([
      query<{ delivery?: unknown[]; privacy?: unknown[] }>(
        `{ "delivery": *[_id == $delivery][0].body, "privacy": *[_id == $privacy][0].body }`,
        { delivery: DOC_IDS.delivery, privacy: DOC_IDS.privacy },
      ),
      getSettings(),
    ]);
    return {
      delivery: showShop ? portableTextToHtml((docs?.delivery ?? []) as never) : '',
      privacy: portableTextToHtml((docs?.privacy ?? []) as never),
    };
  })();
  return infoPromise;
}

/* ---------- Shop tags ---------- */

export type ShopTag = { title: string; slug: string; subtitle?: string };

/** Shop tags in display order, only those used by at least one published shop item. */
export async function getShopTags(): Promise<ShopTag[]> {
  if (!hasSanity) {
    return [
      { title: 'artwork', slug: 'artwork', subtitle: 'Original artworks.' },
      { title: 'gift cards', slug: 'gift-cards', subtitle: 'Give the gift of art.' },
    ];
  }
  return query<ShopTag[]>(
    `*[_type == "shopTag" && !(_id in path("drafts.**")) && defined(slug.current)
       && count(*[_type == "artwork" && !(_id in path("drafts.**")) && references(^._id)]) > 0
     ] | order(order asc, title asc){ title, "slug": slug.current, subtitle }`,
  );
}

/* ---------- Bio ---------- */

export type Bio = { photo: Pic | null; html: string };

export async function getBio(): Promise<Bio> {
  if (!hasSanity) {
    return {
      photo: picPlaceholder('sophie-portrait', 'Sophie Bristow'),
      html: '<p>Placeholder bio. Sophie will write this in the CMS.</p><p>Tattoo artist and illustrator based in the UK, working across flash, original artwork and mark making.</p>',
    };
  }
  const doc = await query<{ photo?: SanityImage; body?: unknown[] } | null>(`*[_id == $id][0]{ photo, body }`, {
    id: DOC_IDS.bio,
  });
  return { photo: picFromSanity(doc?.photo, 'Sophie Bristow'), html: portableTextToHtml(doc?.body as never) };
}

/* ---------- Contact form enquiry types ---------- */

export type EnquiryType = { id: string; label: string };

/** Buttons on the contact form, managed by Sophie in Sanity (Contact form → Enquiry types). */
export async function getEnquiryTypes(): Promise<EnquiryType[]> {
  if (!hasSanity) {
    return [
      { id: 'sample-tattoo', label: 'Tattoo' },
      { id: 'sample-mark-making', label: 'Mark making' },
      { id: 'sample-other', label: 'Other' },
    ];
  }
  return query<EnquiryType[]>(
    `*[_type == "enquiryType" && !(_id in path("drafts.**")) && defined(label)] | order(order asc, label asc){
      "id": _id, label
    }`,
  );
}

/* ---------- Placeholder content ----------
 * Generic stock images, only used when no Sanity project is configured (e.g. a fresh clone).
 */

function sampleGallery(docId: string, title: string): Gallery {
  const slug = title.toLowerCase().replace(/\s+/g, '-');
  return {
    title,
    intro: `Placeholder intro text for ${title}. Connect Sanity to show real content.`,
    items: Array.from({ length: 9 }, (_, i) => ({
      id: `${slug}-${i}`,
      title: '',
      pic: picPlaceholder(`${slug}-${i}`, `${title} placeholder ${i + 1}`),
      ref: pieceRef(docId, `${slug}-${i}`),
      enquireHref: enquireHref(docId, `${slug}-${i}`, docId === DOC_IDS.flash ? 'sample-tattoo' : 'sample-mark-making'),
    })),
  };
}

function sampleArtwork(): Gallery {
  return {
    title: 'Shop',
    intro: 'Placeholder intro text. Connect Sanity to show real pieces.',
    items: Array.from({ length: 6 }, (_, i) => ({
      id: `sample-${i}`,
      title: i < 2 ? `Gift card ${i + 1}` : `Original ${i + 1}`,
      tags: [i < 2 ? 'gift-cards' : 'artwork'],
      price: 80 + i * 25,
      left: i === 2 ? 0 : i < 2 ? 5 : 1,
      postage: i < 2 ? 'small' : 'large',
      description: i < 2 ? 'A6 card, blank inside, with an envelope.' : 'Ink on paper, A4, unframed.',
      pic: picPlaceholder(`artwork-${i}`, `Placeholder artwork ${i + 1}`),
    })),
  };
}
