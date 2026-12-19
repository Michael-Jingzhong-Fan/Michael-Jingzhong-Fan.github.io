import { z } from 'zod';
import studioKernel from './studio-kernel.json';
export const interfaceFrames = Object.keys(studioKernel.frames) as [
  keyof typeof studioKernel.frames,
  ...Array<keyof typeof studioKernel.frames>,
];
export const interfaceParts = Object.keys(studioKernel.parts) as [
  keyof typeof studioKernel.parts,
  ...Array<keyof typeof studioKernel.parts>,
];
import { telemetryViews, telemetryLayouts } from './telemetry';
import { editorSyntaxes } from './project-files';
import { gameParts } from './game';
import { embedModes } from './page-presentation';
import { text, address } from './contracts';
import { capabilities, capabilityKinds, actionKinds } from './capabilities';
import { siteLink, sitePath } from './site-paths';
import { recordDesignSchema } from './record-design';
import { recordViews } from './records';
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
    clickable: z.boolean().optional(),
    linkHref: z.union([siteLink, z.literal('')]).optional(),
    linkPageId: address.optional(),
    textStyle: z.enum(['body', 'heading', 'quote', 'highlight']).optional(),
    composedContent: z.boolean().optional(),
    magicBox: z.boolean().optional(),
    textFlow: z.boolean().optional(),
    textWrap: z.enum(['tight', 'left', 'right', 'above']).optional(),
    boxContent: z.boolean().optional(),
    plainText: z.boolean().optional(),
    siteHeader: z.boolean().optional(),
    wrapPosition: z
      .strictObject({ x: z.number().min(0).max(100), y: z.number().min(0).max(2400) })
      .optional(),
    headingLevel: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    linkPreview: z.enum(['auto', 'custom', 'none']).optional(),
    authoringLayer: z.enum(['layout', 'content']).optional(),
    personalSource: z.enum(['journal', 'keepsake']).optional(),
    personalId: z.union([address, z.literal('{{id}}')]).optional(),
    interfaceFrame: z.enum(interfaceFrames).optional(),
    interfacePart: z.enum(interfaceParts).optional(),
    interfaceLayout: z.enum(['standard', 'sidebar-right', 'compact']).optional(),
    contentLimit: z.number().int().min(1).max(60).optional(),
    contentFeatured: z.boolean().optional(),
    telemetryView: z.enum(telemetryViews).optional(),
    telemetryLayout: z.enum(telemetryLayouts).optional(),
    telemetryDemo: z.boolean().optional(),
    editorText: text(0, 20000).optional(),
    editorSyntax: z.enum(editorSyntaxes).optional(),
    editorReadOnly: z.boolean().optional(),
    editorWrap: z.boolean().optional(),
    keepMounted: z.boolean().optional(),
    paneDirection: z.enum(['horizontal', 'vertical']).optional(),
    paneRatio: z.number().int().min(15).max(85).optional(),
    gamePart: z.enum(gameParts).optional(),
    embedSite: address.optional(),
    embedMode: z.enum(embedModes).optional(),
    directoryMode: z.enum(['links', 'previews']).optional(),
    frameHeight: z.number().int().min(200).max(1600).optional(),
    recordDesign: recordDesignSchema.optional(),
    resourceId: z.uuid().optional(),
    resourcePreset: address.optional(),
    applicationGroup: z.enum(['shop', 'coding']).optional(),
    mailingListId: z.uuid().optional(),
    recordId: z.uuid().optional(),
    recordView: z.enum(recordViews).optional(),
    audioUrl: videoUrl.optional(),
    initiallyOpen: z.boolean().optional(),
    parentPath: sitePath.optional(),
    action: z.enum(actionKinds).optional(),
    targetId: address.optional(),
    pageId: address.optional(),
    snippetId: address.optional(),
    snippetVersion: z.number().int().min(1).max(20).optional(),
    overrides: z
      .record(address, text(0, 100000))
      .refine((v) => Object.keys(v).length <= 30)
      .optional(),
    sizing: z
      .strictObject({
        width: z.number().min(5).max(100),
        widthPx: z.number().min(16).max(12000).optional(),
        height: z.number().int().min(32).max(2400).optional(),
        offset: z.number().min(0).max(95).optional(),
        top: z.number().int().min(0).max(2400).optional(),
      })
      .refine((s) => s.width + (s.offset || 0) <= 100.01, 'Keep the object inside its section')
      .optional(),
    appearance: z
      .strictObject({
        surface: z.enum(['plain', 'panel', 'accent']).optional(),
        align: z.enum(['start', 'center', 'end']).optional(),
        space: z.enum(['compact', 'comfortable', 'spacious']).optional(),
        device: z.enum(['all', 'desktop', 'mobile']).optional(),
        mobileColumns: z.enum(['stack', 'keep']).optional(),
      })
      .optional(),
    navigationEdge: z.enum(['flow', ...dockEdges]).optional(),
    navigationMode: z.enum(['expanded', 'collapsible', 'responsive']).optional(),
    navigationSticky: z.boolean().optional(),
    navigationLinks: z
      .array(z.strictObject({ label: text(1, 80), path: siteLink }))
      .max(16)
      .optional(),
    ratio: z.enum(['even', 'sidebar-left', 'sidebar-right']).optional(),
    columns: z.number().int().min(1).max(3).optional(),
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
  .refine((v) => !v.recordId || !!v.resourceId, {
    message: 'An entry embed needs a data source',
    path: ['recordId'],
  })
  .default({});
export type ModuleSettings = z.infer<typeof moduleSettings>;
export const moduleCatalog = capabilityKinds.map((kind) => ({
  kind,
  ...capabilities[kind],
  group: capabilities[kind].category,
}));
