// An order: the record Sophie sees in the Studio (Orders), and the emails about it.
//
// Orders hold people's names and addresses, and the dataset is public. Sanity keeps any
// document whose ID contains a dot private, so order IDs MUST keep the "order." prefix.
import { siteOrigin, type Env } from './env';
import { escapeHtml, formatUkDate, layout, sendEmail, textToHtml } from './email';
import { sanityMutate, sanityQuery } from './sanity';
import { linesFromMetadata } from './shop';
import { portableTextToHtml, portableTextToText } from '../src/lib/portableText';

export const ORDER_ID_RE = /^order\.[A-Za-z0-9_]{1,120}$/;
export const orderId = (sessionId: string) => `order.${sessionId.replace(/[^A-Za-z0-9_]/g, '')}`;

type Address = { line1?: string; line2?: string; city?: string; state?: string; postal_code?: string; country?: string };
export type Session = {
  id: string;
  livemode?: boolean;
  created?: number;
  payment_status: 'paid' | 'unpaid' | 'no_payment_required';
  payment_intent?: string | null;
  amount_total: number | null;
  total_details?: { amount_shipping?: number | null };
  metadata?: Record<string, string> | null;
  customer_details?: { name?: string; email?: string; phone?: string; address?: Address };
  shipping_details?: { name?: string; address?: Address };
  collected_information?: { shipping_details?: { name?: string; address?: Address } };
};

export type Order = {
  _id: string;
  _type: 'order';
  number: string;
  placedAt: string;
  status: 'new' | 'posted' | 'refunded';
  test?: boolean;
  items: { _key: string; _type: 'orderItem'; title: string; quantity: number; price: number; itemId: string }[];
  postage: number;
  total: number;
  customer: { name: string; email: string; phone: string; address: string };
  stripePayment?: string;
  carrier?: string;
  tracking?: string;
  postedAt?: string;
  emails?: { sold?: boolean; confirmation?: boolean; posted?: boolean };
};
export const ORDER_FIELDS = `_id, _type, number, placedAt, status, test, items, postage, total, customer, stripePayment, carrier, tracking, postedAt, emails`;

export type OrderWording = { confirmationMessage?: string; postedMessage?: string; delivery?: unknown[] } | null;
export const WORDING_QUERY = `{
  "confirmationMessage": *[_id == "shopSettings"][0].confirmationMessage,
  "postedMessage": *[_id == "shopSettings"][0].postedMessage,
  "delivery": *[_id == "page-delivery"][0].body
}`;

const DEFAULT_CONFIRMATION = "Thank you so much for your order. I'll pack it up and email you again as soon as it's in the post.";
const DEFAULT_POSTED = "Good news, your order is in the post. I hope you love it.";

/** A short number to quote in emails, e.g. SB-7KQ2MD. Always the same for the same payment. */
export async function orderNumber(sessionId: string): Promise<string> {
  const letters = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'; // none that look alike
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sessionId)));
  return `SB-${Array.from(bytes.slice(0, 6), (b) => letters[b % letters.length]).join('')}`;
}

export async function orderFromSession(s: Session): Promise<Order> {
  const shipping = s.collected_information?.shipping_details ?? s.shipping_details;
  const a = shipping?.address ?? s.customer_details?.address;
  const country = a?.country && a.country !== 'GB' ? a.country : undefined;
  const name = shipping?.name ?? s.customer_details?.name ?? '';
  return {
    _id: orderId(s.id),
    _type: 'order',
    number: await orderNumber(s.id),
    placedAt: new Date((s.created ?? Date.now() / 1000) * 1000).toISOString(),
    status: 'new',
    ...(s.livemode === false ? { test: true } : {}),
    items: linesFromMetadata(s.metadata).map((l, i) => ({
      _key: `item${i}`,
      _type: 'orderItem',
      title: l.title,
      quantity: l.quantity,
      price: l.pence / 100,
      itemId: l.id,
    })),
    emails: {},
    postage: (s.total_details?.amount_shipping ?? 0) / 100,
    total: (s.amount_total ?? 0) / 100,
    customer: {
      name,
      email: s.customer_details?.email ?? '',
      phone: s.customer_details?.phone ?? '',
      address: [name, a?.line1, a?.line2, a?.city, a?.state, a?.postal_code, country].filter(Boolean).join('\n'),
    },
    ...(s.payment_intent ? { stripePayment: s.payment_intent } : {}),
  };
}

/* ---------- Emails ---------- */

const pounds = (n: number) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(n);
const itemName = (i: Order['items'][number]) => (i.quantity > 1 ? `${i.quantity} × ${i.title}` : i.title);
const firstName = (o: Order) => o.customer.name.trim().split(/\s+/)[0] || 'there';

function summary(o: Order) {
  const rows: [string, string][] = [
    ...o.items.map((i): [string, string] => [itemName(i), pounds(i.price * i.quantity)]),
    ['Postage', o.postage ? pounds(o.postage) : 'Free'],
    ['Total', pounds(o.total)],
  ];
  return {
    text: rows.map(([k, v]) => `${k}: ${v}`).join('\n'),
    html: `<table style="border-collapse:collapse;width:100%;margin:18px 0">${rows
      .map(([k, v], i) => {
        const last = i === rows.length - 1;
        const cell = `padding:7px 0;border-top:1px solid #e3e1dc;${last ? 'font-weight:bold;' : ''}vertical-align:top`;
        return `<tr><td style="${cell}">${escapeHtml(k)}</td><td style="${cell};text-align:right;white-space:nowrap">${escapeHtml(v)}</td></tr>`;
      })
      .join('')}</table>`,
  };
}
const lines = (s: string) => escapeHtml(s).replace(/\n/g, '<br>');

/** To Sophie: what sold, and where it's going. Replying writes to the buyer. */
export function soldEmail(o: Order, env: Env, origin: string) {
  const what = o.items.length === 1 ? itemName(o.items[0]) : `${o.items.reduce((n, i) => n + i.quantity, 0)} items`;
  const studio = `${(env.STUDIO_URL || 'https://sophie-bristow.sanity.studio').replace(/\/$/, '')}/intent/edit/id=${o._id};type=order/`;
  const sum = summary(o);
  const test = o.test ? 'TEST ' : '';
  const facts: [string, string][] = [
    ['Post to', o.customer.address],
    ['Email', o.customer.email],
    ['Phone', o.customer.phone],
    ['Ordered', formatUkDate(new Date(o.placedAt))],
  ];
  return {
    to: env.CONTACT_TO_EMAIL,
    replyTo: o.customer.email || undefined,
    subject: `${test}Sold: ${what} (${o.number})`,
    text: `${test}Order ${o.number}\n\n${sum.text}\n\n${facts.map(([k, v]) => `${k}:\n${v}`).join('\n\n')}\n\nOnce it's in the post, open the order and press "Mark as posted". That emails ${firstName(o)} for you:\n${studio}`,
    html: layout(
      `<h2 style="margin-top:0">${test}Sold: ${escapeHtml(what)}</h2>
       <p style="margin:0;color:#6b6b6b">Order ${o.number}</p>
       ${sum.html}
       <table style="border-collapse:collapse;width:100%">${facts
         .map(([k, v]) => `<tr><td style="padding:6px 14px 6px 0;color:#6b6b6b;vertical-align:top;white-space:nowrap">${k}</td><td style="padding:6px 0">${lines(v)}</td></tr>`)
         .join('')}</table>
       <p style="margin:24px 0 8px"><a href="${escapeHtml(studio)}" style="display:inline-block;background:#1a1a1a;color:#fff;padding:12px 20px;text-decoration:none">Open the order</a></p>
       <p style="color:#6b6b6b;font-size:13px">Once it's in the post, press "Mark as posted" there and ${escapeHtml(firstName(o))} gets an email. Reply to this email to write to them yourself.</p>`,
      origin,
    ),
    key: `${o._id}-sold`,
  };
}

/** To the buyer, straight after paying. Carries the delivery and returns terms in full, so they have a copy to keep. */
export function confirmationEmail(o: Order, env: Env, origin: string, wording: OrderWording) {
  const message = wording?.confirmationMessage?.trim() || DEFAULT_CONFIRMATION;
  const sum = summary(o);
  const terms = wording?.delivery?.length ? (wording.delivery as never) : null;
  return {
    to: o.customer.email,
    replyTo: env.CONTACT_TO_EMAIL,
    subject: `Your order from Sophie Bristow (${o.number})`,
    text: `Hi ${firstName(o)},\n\n${message}\n\nSophie\n\nOrder ${o.number}\n${sum.text}\n\nPosting to:\n${o.customer.address}\n\nIf anything looks wrong, just reply to this email.${terms ? `\n\n----\nDelivery and returns\n\n${portableTextToText(terms)}` : ''}`,
    html: layout(
      `<p style="margin-top:0">Hi ${escapeHtml(firstName(o))},</p>${textToHtml(message)}<p>Sophie</p>
       <h3 style="margin:28px 0 0">Order ${o.number}</h3>
       ${sum.html}
       <p><span style="color:#6b6b6b">Posting to</span><br>${lines(o.customer.address)}</p>
       <p style="color:#6b6b6b;font-size:13px">If anything looks wrong, just reply to this email.</p>
       ${terms ? `<div style="border-top:1px solid #e3e1dc;margin-top:26px;padding-top:6px;font-size:13px;color:#4a4a4a"><h3>Delivery and returns</h3>${portableTextToHtml(terms)}</div>` : ''}`,
      origin,
    ),
    key: `${o._id}-confirmation`,
  };
}

/** To the buyer, when Sophie presses "Mark as posted". */
export function postedEmail(o: Order, env: Env, origin: string, wording: OrderWording) {
  const message = wording?.postedMessage?.trim() || DEFAULT_POSTED;
  const tracking = [o.carrier ? `Sent with ${o.carrier}` : '', o.tracking ? `Tracking number: ${o.tracking}` : ''].filter(Boolean);
  const list = o.items.map(itemName);
  return {
    to: o.customer.email,
    replyTo: env.CONTACT_TO_EMAIL,
    subject: `Your order is in the post (${o.number})`,
    text: `Hi ${firstName(o)},\n\n${message}\n\nSophie\n\n${tracking.length ? `${tracking.join('\n')}\n\n` : ''}Order ${o.number}\n${list.map((l) => `- ${l}`).join('\n')}\n\nAny questions, just reply to this email.`,
    html: layout(
      `<p style="margin-top:0">Hi ${escapeHtml(firstName(o))},</p>${textToHtml(message)}<p>Sophie</p>
       ${tracking.length ? `<p style="background:#f5f4f1;padding:12px 16px">${tracking.map(escapeHtml).join('<br>')}</p>` : ''}
       <h3 style="margin:26px 0 6px">Order ${o.number}</h3>
       <ul style="margin:0;padding-left:20px">${list.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>
       <p style="color:#6b6b6b;font-size:13px;margin-top:22px">Any questions, just reply to this email.</p>`,
      origin,
    ),
    key: `${o._id}-posted`,
  };
}

/** Send one of the order's emails, once. Records that it went, so a retry doesn't repeat it. */
export async function sendOrderEmail(env: Env, request: Request, o: Order, kind: keyof NonNullable<Order['emails']>) {
  if (o.emails?.[kind]) return;
  if (kind !== 'sold' && !o.customer.email) return;
  const origin = siteOrigin(env, request);
  const wording = kind === 'sold' ? null : await sanityQuery<OrderWording>(env, WORDING_QUERY);
  await sendEmail(
    env,
    kind === 'sold'
      ? soldEmail(o, env, origin)
      : kind === 'confirmation'
        ? confirmationEmail(o, env, origin, wording)
        : postedEmail(o, env, origin, wording),
  );
  const res = await sanityMutate(env, [{ patch: { id: o._id, set: { [`emails.${kind}`]: true } } }]);
  if (!res.ok) console.error(`could not record ${kind} email for ${o._id}`, res.status);
}
