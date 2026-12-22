import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { toStripeForm, verifyStripeSignature } from '../server/stripe.ts';
import {
  isItemId, leftOf, linesFromMetadata, linesToMetadata, parseBasket, postagePence, readPostage, stockOf, toPence,
} from '../server/shop.ts';
import { portableTextToHtml, portableTextToText } from '../src/lib/portableText.ts';

const SECRET = 'whsec_test_secret';
const sign = (payload: string, t: number, secret = SECRET) =>
  `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex')}`;

test('accepts a valid Stripe signature', async () => {
  const now = 1_800_000_000;
  const body = '{"id":"evt_1"}';
  assert.equal(await verifyStripeSignature(body, sign(body, now), SECRET, 300, now), true);
});

test('accepts when one of several v1 signatures matches (secret rotation)', async () => {
  const now = 1_800_000_000;
  const body = '{"id":"evt_1"}';
  const header = `t=${now},v1=deadbeef,${sign(body, now).split(',')[1]}`;
  assert.equal(await verifyStripeSignature(body, header, SECRET, 300, now), true);
});

test('rejects a tampered body, wrong secret, old timestamp or missing header', async () => {
  const now = 1_800_000_000;
  const body = '{"id":"evt_1"}';
  assert.equal(await verifyStripeSignature('{"id":"evt_2"}', sign(body, now), SECRET, 300, now), false);
  assert.equal(await verifyStripeSignature(body, sign(body, now, 'whsec_other'), SECRET, 300, now), false);
  assert.equal(await verifyStripeSignature(body, sign(body, now - 301), SECRET, 300, now), false);
  assert.equal(await verifyStripeSignature(body, null, SECRET, 300, now), false);
  assert.equal(await verifyStripeSignature(body, 'garbage', SECRET, 300, now), false);
});

test('encodes nested params the way Stripe expects', () => {
  const form = toStripeForm({
    mode: 'payment',
    line_items: [{ quantity: 1, price_data: { currency: 'gbp', unit_amount: 12000, product_data: { name: 'A & B' } } }],
    shipping_address_collection: { allowed_countries: ['GB'] },
    metadata: { artworkId: 'abc' },
    skipped: undefined,
  });
  assert.equal(form.get('line_items[0][price_data][unit_amount]'), '12000');
  assert.equal(form.get('line_items[0][price_data][product_data][name]'), 'A & B');
  assert.equal(form.get('shipping_address_collection[allowed_countries][0]'), 'GB');
  assert.equal(form.get('metadata[artworkId]'), 'abc');
  assert.equal(form.has('skipped'), false);
});

test('stock: holds count until they lapse, and old "sold" items stay sold', () => {
  const now = Date.parse('2026-12-22T20:00:00Z');
  const hold = (quantity: number, until: string) => ({ _key: 'a', quantity, until });
  const future = '2026-12-22T20:20:00Z';
  const past = '2026-12-22T19:00:00Z';
  assert.equal(leftOf({}, now), 1); // nothing filled in: one of a kind
  assert.equal(leftOf({ status: 'sold' }, now), 0);
  assert.equal(leftOf({ status: 'sold', stock: 1 }, now), 1); // Sophie has put it back on sale
  assert.equal(leftOf({ stock: 5, holds: [hold(2, future), hold(2, past)] }, now), 3);
  assert.equal(leftOf({ stock: 1, holds: [hold(1, future)] }, now), 0);
  assert.equal(stockOf({ stock: -2 }), 0);
});

const PRICES = { small: { first: 2, extra: 0 }, medium: { first: 5, extra: 2 }, large: { first: 15, extra: 10 } };

test('postage: the dearest item pays in full, the rest pay their extra price', () => {
  const p = (...lines: [string | undefined, number][]) => postagePence(lines.map(([postage, quantity]) => ({ postage, quantity })), PRICES);
  assert.equal(p(['small', 1]), 200);
  assert.equal(p(['small', 3]), 200);
  assert.equal(p(['large', 1], ['small', 1]), 1500);
  assert.equal(p(['large', 2]), 2500);
  assert.equal(p(['small', 2], ['large', 1], ['medium', 1]), 1700);
  assert.equal(p([undefined, 1]), 1500); // no size chosen: charged as large
  assert.equal(p(), 0);
});

test('postage prices: not ready until every box is filled in; 0 is fine', () => {
  assert.deepEqual(readPostage(PRICES), PRICES);
  assert.equal(readPostage(null), null);
  assert.equal(readPostage({ ...PRICES, medium: { first: 5 } }), null);
  assert.equal(readPostage({ ...PRICES, medium: { first: -1, extra: 0 } }), null);
});

test('baskets from the browser: checked strictly, repeats added together', () => {
  assert.deepEqual(parseBasket([{ id: 'a', quantity: 1 }, { id: 'b', quantity: 2 }, { id: 'a', quantity: 1 }]), [{ id: 'a', quantity: 2 }, { id: 'b', quantity: 2 }]);
  const bad: unknown[] = [undefined, [], {}, [{ id: 'a', quantity: 0 }], [{ id: 'a', quantity: 1.5 }], [{ id: 'a', quantity: -1 }], [{ id: 'a', quantity: '1' }], [{ id: 'a', quantity: 51 }], [{ id: 'drafts.a', quantity: 1 }], [null], Array.from({ length: 21 }, (_, i) => ({ id: `x${i}`, quantity: 1 }))];
  for (const b of bad) assert.equal(parseBasket(b), null, JSON.stringify(b));
});

test('what was bought survives the trip through Stripe', () => {
  const lines = [{ id: 'a1b2-c3', quantity: 2, pence: 350, title: 'Card | with a pipe' }, { id: 'd4', quantity: 1, pence: 8550, title: 'Roses\n2' }];
  assert.deepEqual(linesFromMetadata({ hold: 'x', ...linesToMetadata(lines) }), lines);
  for (const v of Object.values(linesToMetadata([{ ...lines[0], id: 'x'.repeat(128), title: 'y'.repeat(999) }]))) assert.ok(v.length <= 500);
  assert.deepEqual(linesFromMetadata(null), []);
});

test('item IDs and prices', () => {
  assert.equal(isItemId('a1b2-c3_e5'), true);
  assert.equal(isItemId('drafts.abc'), false);
  assert.equal(isItemId('order.cs_1'), false);
  assert.equal(isItemId('abc"]{ _id }'), false);
  assert.equal(isItemId(123), false);
  assert.equal(toPence(85.5), 8550);
  assert.equal(toPence(19.99), 1999);
});

test('bio rich text renders and escapes safely', () => {
  const html = portableTextToHtml([
    { _type: 'block', style: 'h2', children: [{ _type: 'span', text: 'About' }] },
    {
      _type: 'block',
      style: 'normal',
      markDefs: [{ _key: 'l1', _type: 'link', href: 'https://instagram.com' }, { _key: 'l2', _type: 'link', href: 'javascript:alert(1)' }],
      children: [
        { _type: 'span', text: '<b>Hi</b> ', marks: ['strong'] },
        { _type: 'span', text: 'insta', marks: ['l1'] },
        { _type: 'span', text: ' bad', marks: ['l2'] },
      ],
    },
    { _type: 'block', listItem: 'bullet', children: [{ _type: 'span', text: 'one' }] },
    { _type: 'block', listItem: 'bullet', children: [{ _type: 'span', text: 'two' }] },
  ]);
  assert.equal(
    html,
    '<h2>About</h2><p><strong>&lt;b&gt;Hi&lt;/b&gt; </strong><a href="https://instagram.com" target="_blank" rel="noopener">insta</a> bad</p><ul><li>one</li><li>two</li></ul>',
  );
});

import { DEFAULT_REPLY, pickAutoReply } from '../server/autoReply.ts';

test('auto-reply: template per enquiry type, away mode overrides, safe default', () => {
  const tattoo = { label: 'Tattoo', template: { subject: 'Tattoo enquiry', body: 'Tattoo reply' } };
  const other = { label: 'Other', template: { subject: 'Thanks', body: 'General reply' } };
  assert.deepEqual(pickAutoReply(null, tattoo), { subject: 'Tattoo enquiry', body: 'Tattoo reply' });
  assert.deepEqual(pickAutoReply({ awayMode: false }, other), { subject: 'Thanks', body: 'General reply' });
  assert.deepEqual(pickAutoReply({ awayMode: true, awayReplySubject: 'Away', awayReplyBody: 'Back on Monday' }, tattoo), {
    subject: 'Away',
    body: 'Back on Monday',
  });
  // Away mode on but no message written → fall back to the mapped template
  assert.deepEqual(pickAutoReply({ awayMode: true }, tattoo), { subject: 'Tattoo enquiry', body: 'Tattoo reply' });
  // Deleted type or missing template → default
  assert.deepEqual(pickAutoReply(null, null), DEFAULT_REPLY);
  assert.deepEqual(pickAutoReply(null, { label: 'X', template: null }), DEFAULT_REPLY);
});

import { pickRecipient } from '../server/autoReply.ts';

test('enquiries go to the type\'s own inbox, else the main one', () => {
  const main = 'sophiebristow95@gmail.co.uk';
  assert.equal(pickRecipient({ label: 'Tattoo', sendTo: 'sophiebristowtattoo@gmail.com' }, main), 'sophiebristowtattoo@gmail.com');
  assert.equal(pickRecipient({ label: 'Tattoo', sendTo: '  sophiebristowtattoo@gmail.com ' }, main), 'sophiebristowtattoo@gmail.com');
  assert.equal(pickRecipient({ label: 'Other' }, main), main);
  assert.equal(pickRecipient({ label: 'Other', sendTo: '' }, main), main);
  assert.equal(pickRecipient({ label: 'Typo', sendTo: 'not-an-email' }, main), main);
  assert.equal(pickRecipient(null, main), main);
});

import { findPieces, MAX_PIECES, parsePieceRefs, piecesForEmail } from '../server/piece.ts';
import { MAX_PIECES as BROWSER_MAX } from '../src/lib/enquiry.ts';

test('designs: only well-formed references are accepted, without repeats, up to the limit', () => {
  assert.deepEqual(parsePieceRefs(['page-flash:3f9a1c', 'page-mark-making:a_B-9', 'page-flash:3f9a1c']), [
    { page: 'page-flash', key: '3f9a1c' },
    { page: 'page-mark-making', key: 'a_B-9' },
  ]);
  const bad = ['', 'flash:abc', 'page-flash:', 'page-flash:a b', 'drafts.page-flash:abc', 'page-flash:abc"<x>', 42, null, {}];
  assert.deepEqual(parsePieceRefs(bad), []);
  assert.deepEqual(parsePieceRefs(undefined), []);
  assert.equal(parsePieceRefs(Array.from({ length: 50 }, (_, i) => `page-flash:k${i}`)).length, MAX_PIECES);
  assert.equal(BROWSER_MAX, MAX_PIECES);
});

const url = (n: string) => `https://cdn.sanity.io/images/p/production/${n}-800x600.jpg`;
const pages = [
  { _id: 'page-flash', name: 'Flash', images: [{ _key: 'a', title: 'Wolf <& flowers>', url: url('wolf') }, { _key: 'b', alt: 'Snake', url: url('snake') }, { _key: 'x', title: 'Bad', url: 'https://evil.example/x.jpg' }] },
  { _id: 'page-mark-making', name: 'Mark Making', images: [{ _key: 'a', title: 'Mark 1', url: url('mark') }] },
];

test('designs: found in the order picked, from the right page; missing or foreign images dropped', () => {
  const refs = parsePieceRefs(['page-mark-making:a', 'page-flash:b', 'page-flash:x', 'page-flash:gone', 'page-other:a', 'page-flash:a']);
  assert.deepEqual(findPieces(refs, pages).map((p) => `${p.page}: ${p.name}`), ['Mark Making: Mark 1', 'Flash: Snake', 'Flash: Wolf <& flowers>']);
  assert.deepEqual(findPieces(refs, null), []);
});

test("designs in Sophie's email: every one listed with its page and picture, escaped", () => {
  const several = piecesForEmail(findPieces(parsePieceRefs(['page-flash:a', 'page-mark-making:a']), pages))!;
  assert.equal(several.summary, '2 designs');
  assert.match(several.text, /About these 2 designs:\n1\. Wolf <& flowers> \(Flash\)\nhttps:.*wolf.*\n2\. Mark 1 \(Mark Making\)\nhttps:.*mark/);
  assert.match(several.html, /1\. Wolf &lt;&amp; flowers&gt;/);
  assert.equal(several.html.match(/<img /g)!.length, 2);
  const one = piecesForEmail(findPieces(parsePieceRefs('page-flash:b'), pages))!;
  assert.equal(one.summary, 'Flash: Snake');
  assert.match(one.text, /^About this design:\nSnake \(Flash\)/);
  assert.equal(piecesForEmail([]), null);
});

import { DELIVERY_DRAFT, PRIVACY_DRAFT } from '../studio/infoPageDrafts.ts';

test('policy drafts: render, keep their blanks, and read well as plain text', () => {
  for (const draft of [DELIVERY_DRAFT, PRIVACY_DRAFT]) assert.match(portableTextToText(draft), /\[[^\]]+\]/);
  assert.match(portableTextToHtml(DELIVERY_DRAFT), /<h2>Delivery<\/h2><p>.*<ul><li>Order number:<\/li>/s);
  assert.match(portableTextToText(DELIVERY_DRAFT), /^Delivery\n\nI post to/);
});
