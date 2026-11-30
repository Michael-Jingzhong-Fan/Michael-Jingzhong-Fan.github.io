import { z } from 'zod';
import { text } from './contracts';
import { siteLink } from './site-paths';
export const dockEdges = ['top', 'left', 'right', 'bottom'] as const;
export type DockEdge = (typeof dockEdges)[number];
export const videoUrl = z
  .string()
  .regex(/^\/api\/assets\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/);
export const checkoutUrl = z
  .string()
  .max(2000)
  .refine((raw) => {
    try {
      const u = new URL(raw);
      return (
        u.protocol === 'https:' &&
        !u.username &&
        !u.password &&
        !/[\s\u0000-\u001f]/.test(raw) &&
        [
          'buy.stripe.com',
          'checkout.stripe.com',
          'paypal.me',
          'ko-fi.com',
          'payhip.com',
          'gumroad.com',
        ].some((host) => u.hostname === host || u.hostname.endsWith('.' + host))
      );
    } catch {
      return false;
    }
  }, 'Use a hosted Stripe, PayPal, Ko-fi, Payhip or Gumroad checkout URL');
export const navigationStyles = [
  'top',
  'sidebar',
  'sidebar-right',
  'bottom',
  'minimal',
  'none',
] as const;
export const moduleSettings = z
  .strictObject({
    navigationEdge: z.enum(['flow', ...dockEdges]).optional(),
    navigationMode: z.enum(['expanded', 'collapsible']).optional(),
    navigationSticky: z.boolean().optional(),
    navigationLinks: z
      .array(z.strictObject({ label: text(1, 80), path: siteLink }))
      .max(16)
      .optional(),
    ratio: z.enum(['even', 'sidebar-left', 'sidebar-right']).optional(),
    columns: z.number().int().min(2).max(3).optional(),
    gap: z.enum(['small', 'medium', 'large']).optional(),
    width: z.enum(['wide', 'reading']).optional(),
    videoUrl: videoUrl.optional(),
    callRoom: z
      .string()
      .min(8)
      .max(100)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .optional(),
    checkoutUrl: checkoutUrl.optional(),
    amount: z.number().finite().min(0).max(1000000000).optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    columnHeaders: z.array(text(1, 80)).min(1).max(12).optional(),
    cells: z
      .array(z.array(text(0, 1000)).max(12))
      .max(200)
      .optional(),
  })
  .default({});
export type ModuleSettings = z.infer<typeof moduleSettings>;
export const moduleCatalog = [
  {
    kind: 'navigation',
    name: 'Navigation menu',
    group: 'Layout',
    description: 'Place a real navigation menu anywhere in the page or a nested layout.',
  },
  {
    kind: 'hero',
    name: 'Introduction',
    group: 'Content',
    description: 'A headline, introductory text, artwork and action.',
  },
  {
    kind: 'markdown',
    name: 'Article',
    group: 'Content',
    description: 'Formatted writing and reusable template text.',
  },
  {
    kind: 'image',
    name: 'Photograph',
    group: 'Media',
    description: 'Processed, uploaded photographs with captions.',
  },
  {
    kind: 'video',
    name: 'Video player',
    group: 'Media',
    description: 'Private uploads, browser playback and seeking.',
  },
  {
    kind: 'links',
    name: 'Link card',
    group: 'Content',
    description: 'Connect to another page or resource.',
  },
  {
    kind: 'collection',
    name: 'Content library',
    group: 'Content',
    description: 'A searchable collection of your own content type.',
  },
  {
    kind: 'feature',
    name: 'Application feature',
    group: 'Applications',
    description: 'Journal, keepsakes, dashboards or the 3D palace.',
  },
  {
    kind: 'layout',
    name: 'Columns / section',
    group: 'Layout',
    description: 'Compose nested modules in responsive columns.',
  },
  {
    kind: 'spreadsheet',
    name: 'Spreadsheet',
    group: 'Applications',
    description: 'Persistent tables, safe formulas and CSV import/export.',
  },
  {
    kind: 'call',
    name: 'Meeting room',
    group: 'Connections',
    description: 'Start a Jitsi meeting only after choosing to join.',
  },
  {
    kind: 'product',
    name: 'Product / checkout',
    group: 'Connections',
    description: 'A product card connected to your hosted payment checkout.',
  },
] as const;
