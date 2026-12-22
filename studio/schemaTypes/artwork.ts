import { defineArrayMember, defineField, defineType } from 'sanity';

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });

export const artwork = defineType({
  name: 'artwork',
  title: 'Artwork for sale',
  type: 'document',
  fields: [
    defineField({ name: 'title', type: 'string', validation: (r) => r.required() }),
    defineField({
      name: 'image',
      type: 'image',
      options: { hotspot: true },
      description: 'Upload a big original. Drag the hotspot to choose what stays in view on the upright (A4-shaped) thumbnail.',
      fields: [
        defineField({
          name: 'alt',
          title: 'Alt text',
          type: 'string',
          validation: (r) => r.required().warning('Please add a short description.'),
        }),
      ],
      validation: (r) => r.required(),
    }),
    defineField({ name: 'description', type: 'text', rows: 3, description: 'Shown in the shop. Say the size, what it’s made with, and whether it’s framed, so people know what they’re buying.' }),
    defineField({
      name: 'tags',
      type: 'array',
      description: 'Which shop sections this appears in, e.g. artwork or gift cards. Manage the list under Shop → Shop tags.',
      of: [{ type: 'reference', to: [{ type: 'shopTag' }] }],
    }),
    defineField({
      name: 'price',
      title: 'Price (£)',
      type: 'number',
      description: 'In pounds, e.g. 120 or 85.50.',
      validation: (r) => r.required().positive().precision(2),
    }),
    defineField({
      name: 'stock',
      title: 'How many do you have?',
      type: 'number',
      initialValue: 1,
      description:
        '1 for an original. More for cards and prints. Goes down by itself when someone buys, and shows as Sold at 0. To sell a refunded piece again, put it back up.',
      validation: (r) => r.integer().min(0),
    }),
    defineField({
      name: 'postage',
      title: 'Postage size',
      type: 'string',
      description: 'What each size costs is under Shop → Postage and order emails.',
      options: {
        layout: 'radio',
        direction: 'horizontal',
        list: [
          { title: 'Small', value: 'small' },
          { title: 'Medium', value: 'medium' },
          { title: 'Large', value: 'large' },
        ],
      },
      validation: (r) => r.required().warning('Choose a size. Until you do, it’s charged as large.'),
    }),
    defineField({
      name: 'order',
      title: 'Display order',
      type: 'number',
      description: 'Lower numbers show first. Leave blank to show newest first.',
    }),

    // Kept by the website: who's paying for this right now, so it can't be sold twice
    defineField({
      name: 'holds',
      type: 'array',
      hidden: true,
      readOnly: true,
      of: [
        defineArrayMember({
          name: 'hold',
          type: 'object',
          fields: [
            defineField({ name: 'quantity', type: 'number' }),
            defineField({ name: 'until', type: 'datetime' }),
            defineField({ name: 'session', type: 'string' }),
          ],
        }),
      ],
    }),
    // Replaced by "How many do you have?". Kept so items marked sold before then stay sold.
    ...['status', 'reservedUntil', 'soldAt', 'reservedSession', 'reservationToken', 'soldSession'].map((name) =>
      defineField({ name, type: 'string', hidden: true, readOnly: true }),
    ),
  ],
  orderings: [{ title: 'Display order', name: 'order', by: [{ field: 'order', direction: 'asc' }] }],
  preview: {
    select: { title: 'title', price: 'price', stock: 'stock', status: 'status', media: 'image' },
    prepare: ({ title, price, stock, status, media }) => {
      const left = typeof stock === 'number' ? stock : status === 'sold' ? 0 : 1;
      return {
        title,
        subtitle: [typeof price === 'number' ? gbp.format(price) : '', left > 0 ? `${left} left` : 'SOLD'].filter(Boolean).join(' · '),
        media,
      };
    },
  },
});
