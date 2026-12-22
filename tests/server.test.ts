import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { toStripeForm, verifyStripeSignature } from '../server/stripe.ts';
import { isAvailable, isValidArtworkId, publicStatus, toPence } from '../server/artwork.ts';
import { portableTextToHtml } from '../src/lib/portableText.ts';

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

test('reservation logic: reserved shows as sold until it lapses', () => {
  const now = Date.parse('2026-11-05T20:00:00Z');
  const future = '2026-11-05T20:20:00Z';
  const past = '2026-11-05T19:00:00Z';
  assert.equal(isAvailable({ status: 'available' }, now), true);
  assert.equal(isAvailable({ status: 'sold' }, now), false);
  assert.equal(isAvailable({ status: 'reserved', reservedUntil: future }, now), false);
  assert.equal(isAvailable({ status: 'reserved', reservedUntil: past }, now), true);
  assert.equal(publicStatus({ status: 'reserved', reservedUntil: future }, now), 'sold');
  assert.equal(publicStatus({ status: 'reserved', reservedUntil: past }, now), 'available');
});

test('artwork IDs and prices', () => {
  assert.equal(isValidArtworkId('a1b2-c3.d4_e5'), true);
  assert.equal(isValidArtworkId('drafts.abc'), false);
  assert.equal(isValidArtworkId('abc"]{ _id }'), false);
  assert.equal(isValidArtworkId(123), false);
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
