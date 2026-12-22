import { defineConfig } from 'sanity';
import { structureTool } from 'sanity/structure';
import { visionTool } from '@sanity/vision';
import { schemaTypes } from './schemaTypes';
import { DELIVERY_DRAFT, PRIVACY_DRAFT } from './infoPageDrafts';
import { structure, SINGLETON_TYPES } from './structure';
import { MarkAsPosted } from './orderActions';

export default defineConfig({
  name: 'default',
  title: 'Sophie Bristow',
  projectId: process.env.SANITY_STUDIO_PROJECT_ID!,
  dataset: process.env.SANITY_STUDIO_DATASET || 'production',

  plugins: [structureTool({ structure }), visionTool()],

  schema: {
    types: schemaTypes,
    // Information pages each start with their own draft text (see structure.ts)
    templates: (templates) => [
      ...templates.filter(({ schemaType }) => schemaType !== 'infoPage'),
      { id: 'delivery', title: 'Delivery and returns', schemaType: 'infoPage', value: { body: DELIVERY_DRAFT } },
      { id: 'privacy', title: 'Privacy', schemaType: 'infoPage', value: { body: PRIVACY_DRAFT } },
    ],
  },

  document: {
    // One-off pages and orders can't be created from the "new document" menu. (Their templates
    // stay, above: without them the Studio doesn't fill in any starting text.)
    newDocumentOptions: (options) =>
      options.filter(({ templateId }) => !SINGLETON_TYPES.has(templateId) && !['order', 'delivery', 'privacy'].includes(templateId)),
    // Orders only have "Mark as posted". In particular no Duplicate: a copy would lose the private ID.
    // Singletons can only be edited and published, not duplicated or deleted
    actions: (actions, { schemaType }) =>
      schemaType === 'order'
        ? [MarkAsPosted]
        : SINGLETON_TYPES.has(schemaType)
        ? actions.filter(({ action }) => action && ['publish', 'discardChanges', 'restore'].includes(action))
        : actions,
  },
});
