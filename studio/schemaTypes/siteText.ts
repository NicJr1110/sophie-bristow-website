import { defineField, defineType } from 'sanity';
import { SITE_TEXT_DEFAULTS, type SiteText } from '../siteTextDefaults';

// The website's wording, in one place. Every field starts with the current wording; if one is
// ever cleared, the website quietly uses that starting wording instead of showing nothing.

type Field = { name: keyof SiteText; title: string; group: string; description?: string; long?: boolean };

const FIELDS: Field[] = [
  // Menu and page names
  { name: 'navFlash', title: 'Flash', group: 'pages' },
  { name: 'navMarkMaking', title: 'Mark Making', group: 'pages' },
  { name: 'navShop', title: 'Shop', group: 'pages' },
  { name: 'navAbout', title: 'About (the bio page)', group: 'pages' },
  { name: 'navContact', title: 'Contact', group: 'pages' },

  // Shop chooser
  { name: 'tagline', title: 'Line under your name', group: 'landing', description: 'Shown under "Sophie Bristow" on the shop chooser page.' },
  { name: 'browseLabel', title: '"Browse" on the cards', group: 'landing' },
  { name: 'shopAllLabel', title: 'Link to the whole shop', group: 'landing', description: 'Bottom-left of the shop chooser page.' },

  // Galleries
  { name: 'enquireLabel', title: 'Enquire button', group: 'galleries', description: 'On each Flash and Mark Making image.' },
  { name: 'addLabel', title: 'Enquire button once an enquiry is started', group: 'galleries', description: 'When someone comes back to add more designs.' },
  { name: 'addedLabel', title: 'On a design that\u2019s been added', group: 'galleries' },
  { name: 'continueLabel', title: 'Link back to the enquiry', group: 'galleries', description: 'The number of designs is added after it, e.g. "Continue enquiry (3)".' },
  { name: 'enquiryFull', title: 'When no more designs can be added', group: 'galleries', description: 'One enquiry can hold 12 designs.' },
  { name: 'swipeHint', title: 'Swipe hint', group: 'galleries', description: 'Shown once on phones and tablets when a picture is first opened large.' },
  { name: 'emptyGallery', title: 'When a page has no images yet', group: 'galleries' },

  // Shop
  { name: 'basketAdd', title: 'Add to basket button', group: 'shop' },
  { name: 'basketAdded', title: 'Once it’s in the basket', group: 'shop' },
  { name: 'soldLabel', title: 'Sold label', group: 'shop' },
  { name: 'allLabel', title: '"All" in the category filters', group: 'shop' },
  { name: 'basketTitle', title: 'Basket page and menu link', group: 'shop' },
  { name: 'basketEmpty', title: 'Basket: when it’s empty', group: 'shop' },
  { name: 'postageLabel', title: 'Basket: postage', group: 'shop' },
  { name: 'freeLabel', title: 'Basket: when postage is free', group: 'shop' },
  { name: 'totalLabel', title: 'Basket: total', group: 'shop' },
  { name: 'checkoutLabel', title: 'Checkout button', group: 'shop' },
  { name: 'buyingLabel', title: 'Checkout button while Stripe opens', group: 'shop' },
  { name: 'basketChangedMessage', title: 'If something sold or changed price', group: 'shop' },
  { name: 'shopErrorMessage', title: 'If checkout can’t start', group: 'shop', long: true },

  // Contact form
  { name: 'aboutLabel', title: 'Before the chosen enquiry type', group: 'contact', description: 'e.g. "About: tattoo"' },
  { name: 'changeLabel', title: 'Change enquiry type link', group: 'contact' },
  { name: 'removeLabel', title: 'Remove a design', group: 'contact', description: 'Read out by screen readers for the × on each design.' },
  { name: 'addMoreLabel', title: 'Add more designs', group: 'contact', description: 'Followed by links to Flash and Mark Making.' },
  { name: 'nameLabel', title: 'Name label', group: 'contact' },
  { name: 'emailLabel', title: 'Email label', group: 'contact' },
  { name: 'messagePlaceholder', title: 'Message box hint', group: 'contact' },
  { name: 'sendLabel', title: 'Send button', group: 'contact' },
  { name: 'sendingLabel', title: 'Send button while sending', group: 'contact' },
  { name: 'sentTitle', title: 'Heading once sent', group: 'contact' },
  { name: 'sentMessage', title: 'Message once sent', group: 'contact', long: true },
  { name: 'contactErrorMessage', title: 'If sending fails', group: 'contact', long: true },

  // Other pages
  { name: 'notFoundTitle', title: 'Page not found: heading', group: 'other' },
  { name: 'homeLink', title: 'Page not found: link home', group: 'other' },
  { name: 'thankYouTitle', title: 'After paying: heading', group: 'other' },
  { name: 'thankYouMessage', title: 'After paying: message', group: 'other', long: true },
  { name: 'cancelledTitle', title: 'Payment cancelled: heading', group: 'other' },
  { name: 'cancelledMessage', title: 'Payment cancelled: message', group: 'other', long: true },
  { name: 'shopLink', title: 'Link back to the shop', group: 'other', description: 'On the payment pages and an empty basket.' },
  { name: 'deliveryTitle', title: 'Delivery and returns: page name', group: 'other' },
  { name: 'privacyTitle', title: 'Privacy: page name', group: 'other' },

  // Footer and search
  { name: 'footerNote', title: 'Footer', group: 'footer', description: 'After "© 2026 Sophie Bristow." (the year updates itself).' },
  { name: 'siteDescription', title: 'Description for search engines', group: 'footer', description: 'The short summary Google shows under the site’s name.', long: true },
];

export const siteText = defineType({
  name: 'siteText',
  title: 'Site text',
  type: 'document',
  groups: [
    { name: 'pages', title: 'Page names', default: true },
    { name: 'landing', title: 'Shop chooser' },
    { name: 'galleries', title: 'Galleries' },
    { name: 'shop', title: 'Shop' },
    { name: 'contact', title: 'Contact form' },
    { name: 'other', title: 'Other pages' },
    { name: 'footer', title: 'Footer & search' },
  ],
  fields: [...FIELDS.map((f) =>
    defineField({
      name: f.name,
      title: f.title,
      type: f.long ? 'text' : 'string',
      ...(f.long ? { rows: 3 } : {}),
      group: f.group,
      description:
        f.group === 'pages'
          ? 'Used in the menus, the browser tab and on the landing page.'
          : f.description,
      initialValue: SITE_TEXT_DEFAULTS[f.name],
      validation: (r) => r.required().warning(`Empty: the site will show "${SITE_TEXT_DEFAULTS[f.name]}".`),
    }),
  ),
  // No longer used (the basket replaced the Buy button); hidden rather than lost.
  ...['buyLabel', 'justSoldMessage'].map((name) => defineField({ name, type: 'string', hidden: true })),
  ],
  preview: { prepare: () => ({ title: 'Site text' }) },
});
