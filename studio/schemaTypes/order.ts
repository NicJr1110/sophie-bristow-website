import { defineArrayMember, defineField, defineType } from 'sanity';

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });

/** Made by the website when someone pays. Read-only: the only thing to do is "Mark as posted" (orderActions.tsx). */
export const order = defineType({
  name: 'order',
  title: 'Order',
  type: 'document',
  readOnly: true,
  fields: [
    defineField({ name: 'number', title: 'Order number', type: 'string' }),
    defineField({
      name: 'status',
      type: 'string',
      options: {
        list: [
          { title: 'To post', value: 'new' },
          { title: 'Posted', value: 'posted' },
          { title: 'Refunded', value: 'refunded' },
        ],
      },
    }),
    defineField({ name: 'test', title: 'Test order (no real money)', type: 'boolean', hidden: ({ value }) => !value }),
    defineField({
      name: 'customer',
      title: 'Post to',
      type: 'object',
      fields: [
        defineField({ name: 'address', type: 'text', rows: 7 }),
        defineField({ name: 'name', type: 'string' }),
        defineField({ name: 'email', type: 'string' }),
        defineField({ name: 'phone', type: 'string' }),
      ],
    }),
    defineField({
      name: 'items',
      type: 'array',
      of: [
        defineArrayMember({
          name: 'orderItem',
          type: 'object',
          fields: [
            defineField({ name: 'title', type: 'string' }),
            defineField({ name: 'quantity', type: 'number' }),
            defineField({ name: 'price', title: 'Price each (£)', type: 'number' }),
            defineField({ name: 'itemId', type: 'string', hidden: true }),
          ],
          preview: {
            select: { title: 'title', quantity: 'quantity', price: 'price' },
            prepare: ({ title, quantity, price }) => ({
              title: `${quantity} × ${title}`,
              subtitle: typeof price === 'number' ? `${gbp.format(price)} each` : '',
            }),
          },
        }),
      ],
    }),
    defineField({ name: 'postage', title: 'Postage (£)', type: 'number' }),
    defineField({ name: 'total', title: 'Total paid (£)', type: 'number' }),
    defineField({ name: 'refunded', title: 'Refunded (£)', type: 'number', hidden: ({ value }) => !value }),
    defineField({ name: 'placedAt', title: 'Ordered', type: 'datetime' }),
    defineField({ name: 'postedAt', title: 'Posted', type: 'datetime', hidden: ({ value }) => !value }),
    defineField({ name: 'carrier', title: 'Sent with', type: 'string', hidden: ({ value }) => !value }),
    defineField({ name: 'tracking', title: 'Tracking number', type: 'string', hidden: ({ value }) => !value }),
    defineField({
      name: 'stripePayment',
      title: 'Stripe payment',
      type: 'string',
      description: 'Search for this in Stripe to find the payment, for example to refund it.',
    }),
    defineField({
      name: 'emails',
      title: 'Emails sent',
      type: 'object',
      options: { columns: 3 },
      fields: [
        defineField({ name: 'sold', title: 'Sold (to you)', type: 'boolean' }),
        defineField({ name: 'confirmation', title: 'Confirmation', type: 'boolean' }),
        defineField({ name: 'posted', title: 'Posted', type: 'boolean' }),
      ],
    }),
  ],
  orderings: [{ title: 'Newest first', name: 'newest', by: [{ field: 'placedAt', direction: 'desc' }] }],
  preview: {
    select: { number: 'number', name: 'customer.name', total: 'total', status: 'status', test: 'test', placedAt: 'placedAt' },
    prepare: ({ number, name, total, status, test, placedAt }) => ({
      title: `${test ? 'TEST ' : ''}${name || number}`,
      subtitle: [
        { new: 'TO POST', posted: 'Posted', refunded: 'Refunded' }[status as string],
        typeof total === 'number' ? gbp.format(total) : '',
        placedAt ? new Date(placedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '',
        number,
      ]
        .filter(Boolean)
        .join(' · '),
    }),
  },
});
