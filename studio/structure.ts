import type { StructureResolver } from 'sanity/structure';

// Must match DOC_IDS in src/lib/config.ts
export const SINGLETON_TYPES = new Set(['siteSettings', 'bio', 'galleryPage', 'siteText', 'shopSettings', 'infoPage']);

const single = (S: Parameters<StructureResolver>[0], title: string, type: string, id: string) =>
  S.listItem().title(title).id(id).child(S.document().schemaType(type).documentId(id).title(title));

const infoPage = (S: Parameters<StructureResolver>[0], title: string, id: string, template: string) =>
  S.listItem()
    .title(title)
    .id(id)
    .child(S.document().schemaType('infoPage').documentId(id).title(title).initialValueTemplate(template));

const orders = (S: Parameters<StructureResolver>[0], title: string, id: string, filter = '') =>
  S.listItem()
    .title(title)
    .id(id)
    .child(
      S.documentList()
        .title(title)
        .id(id)
        .apiVersion('2025-02-19')
        .schemaType('order')
        .filter(`_type == "order"${filter}`)
        .defaultOrdering([{ field: 'placedAt', direction: 'desc' }])
        .initialValueTemplates([]),
    );

export const structure: StructureResolver = (S) =>
  S.list()
    .title('Website')
    .items([
      single(S, 'Flash', 'galleryPage', 'page-flash'),
      single(S, 'Mark Making', 'galleryPage', 'page-mark-making'),
      S.divider(),
      S.listItem()
        .title('Orders')
        .id('orders')
        .child(
          S.list()
            .title('Orders')
            .items([
              orders(S, 'To post', 'orders-new', ' && status == "new"'),
              orders(S, 'Posted', 'orders-posted', ' && status == "posted"'),
              orders(S, 'All orders', 'orders-all'),
            ]),
        ),
      single(S, 'Shop page intro', 'galleryPage', 'page-artwork'),
      S.documentTypeListItem('artwork').title('Shop items'),
      S.documentTypeListItem('shopTag').title('Shop tags'),
      single(S, 'Postage and order emails', 'shopSettings', 'shopSettings'),
      infoPage(S, 'Delivery and returns page', 'page-delivery', 'delivery'),
      S.divider(),
      S.listItem()
        .title('Contact form')
        .id('contact-form')
        .child(
          S.list()
            .title('Contact form')
            .items([
              S.documentTypeListItem('enquiryType').title('Enquiry types (form buttons)'),
              S.documentTypeListItem('emailTemplate').title('Auto-reply email templates'),
              single(S, 'Away mode', 'siteSettings', 'siteSettings'),
            ]),
        ),
      S.divider(),
      single(S, 'Bio', 'bio', 'bio'),
      infoPage(S, 'Privacy page', 'page-privacy', 'privacy'),
      single(S, 'Site text (page names, buttons, messages)', 'siteText', 'siteText'),
      single(S, 'Site settings', 'siteSettings', 'siteSettings'),
    ]);
