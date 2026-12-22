import { defineField, defineType } from 'sanity';

const size = (name: string, title: string, description: string) =>
  defineField({
    name,
    title,
    description,
    type: 'object',
    options: { columns: 2 },
    fields: [
      defineField({
        name: 'first',
        title: 'First item (£)',
        type: 'number',
        validation: (r) => r.min(0).precision(2).custom((v) => (typeof v === 'number' ? true : 'Needed before anyone can buy. Put 0 for free.')),
      }),
      defineField({
        name: 'extra',
        title: 'Each extra one (£)',
        type: 'number',
        validation: (r) => r.min(0).precision(2).custom((v) => (typeof v === 'number' ? true : 'Needed before anyone can buy. Put 0 for free.')),
      }),
    ],
  });

export const shopSettings = defineType({
  name: 'shopSettings',
  title: 'Postage and order emails',
  type: 'document',
  groups: [
    { name: 'postage', title: 'Postage prices', default: true },
    { name: 'emails', title: 'Order emails' },
  ],
  fields: [
    defineField({
      name: 'postage',
      title: 'Postage prices',
      type: 'object',
      group: 'postage',
      description:
        'The dearest thing in an order pays its "first item" price. Everything else pays its own "each extra one" price. For example, with Large at £15 and £10, two large pieces cost £25 to post. Nobody can check out until all six boxes are filled in.',
      fields: [
        size('small', 'Small', 'For example, a card.'),
        size('medium', 'Medium', 'For example, an unframed print.'),
        size('large', 'Large', 'For example, a framed piece.'),
      ],
    }),
    defineField({
      name: 'confirmationMessage',
      title: 'When someone has ordered',
      type: 'text',
      rows: 4,
      group: 'emails',
      description: 'Starts the email they get straight after paying. "Hi [their name]" goes before it. Their order, address and your delivery and returns information go after it.',
      initialValue: 'Thank you so much for your order. I’ll pack it up and email you again as soon as it’s in the post.',
    }),
    defineField({
      name: 'postedMessage',
      title: 'When you mark an order as posted',
      type: 'text',
      rows: 4,
      group: 'emails',
      description: 'Starts the email they get when you press "Mark as posted". The tracking number, if you add one, goes after it.',
      initialValue: 'Good news, your order is in the post. I hope you love it.',
    }),
  ],
  preview: { prepare: () => ({ title: 'Postage and order emails' }) },
});
