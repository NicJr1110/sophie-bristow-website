import { defineArrayMember, defineField, defineType } from 'sanity';
import { DELIVERY_DRAFT, PRIVACY_DRAFT, type DraftBlock } from '../infoPageDrafts';

const starting = (id?: string) => (id?.endsWith('page-privacy') ? PRIVACY_DRAFT : DELIVERY_DRAFT);

/** "Delivery and returns" and "Privacy". Each appears on the website, with a link in the footer, once it's published. */
export const infoPage = defineType({
  name: 'infoPage',
  title: 'Information page',
  type: 'document',
  fields: [
    defineField({
      name: 'body',
      title: 'Page text',
      type: 'array',
      description:
        'A starting draft. Read it all, change anything that isn’t right, and replace every part in [square brackets]. It can’t be published while any are left.',
      of: [
        defineArrayMember({
          type: 'block',
          styles: [
            { title: 'Normal', value: 'normal' },
            { title: 'Heading', value: 'h2' },
            { title: 'Subheading', value: 'h3' },
          ],
        }),
      ],
      validation: (r) =>
        r.required().custom((blocks) => {
          const text = ((blocks ?? []) as DraftBlock[]).map((b) => (b.children ?? []).map((c) => c.text ?? '').join('')).join('\n');
          const gap = /\[[^\]]*\]/.exec(text);
          return gap ? `Still to fill in: ${gap[0]}` : true;
        }),
    }),
  ],
  preview: {
    select: { id: '_id' },
    prepare: ({ id }) => ({ title: starting(id) === PRIVACY_DRAFT ? 'Privacy' : 'Delivery and returns' }),
  },
});
