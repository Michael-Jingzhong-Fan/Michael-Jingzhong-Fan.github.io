import { z } from 'zod';
import { address } from './contracts';
import type { ResourceDefinition } from './records';
export const recordRoles = ['image', 'audio', 'video', 'rating', 'group', 'date'] as const;
export const recordParts = [
  'media',
  'heading',
  'rating',
  'writing',
  'audio',
  'details',
  'source',
] as const;
export const recordDesignSchema = z.strictObject({
  composition: z.enum(['stack', 'split']).optional(),
  regions: z.partialRecord(z.enum(recordParts), z.enum(['lead', 'main', 'aside'])).optional(),
  automaticTiers: z.boolean().optional(),
  preset: z.enum(['standard', 'compact', 'media', 'message']).optional(),
  bindings: z
    .strictObject(
      Object.fromEntries(recordRoles.map((role) => [role, address.optional()])) as Record<
        (typeof recordRoles)[number],
        z.ZodOptional<typeof address>
      >,
    )
    .optional(),
  hidden: z
    .array(z.enum(['author', ...recordParts]))
    .max(8)
    .refine((v) => new Set(v).size === v.length)
    .optional(),
  order: z
    .array(z.enum(recordParts))
    .max(7)
    .refine((v) => new Set(v).size === v.length)
    .optional(),
});
export type RecordDesign = z.infer<typeof recordDesignSchema>;
export function entryRegion(part: (typeof recordParts)[number], design?: RecordDesign) {
  return (
    design?.regions?.[part] ||
    (part === 'media' ? 'lead' : ['rating', 'details', 'source'].includes(part) ? 'aside' : 'main')
  );
}
export function entryRegions(design?: RecordDesign) {
  const template = entryTemplate(design);
  const regions: Record<'lead' | 'main' | 'aside', (typeof recordParts)[number][]> = {
    lead: [],
    main: [],
    aside: [],
  };
  for (const part of template.order) {
    if (template.hidden.has(part)) continue;
    regions[entryRegion(part, design)].push(part);
  }
  return regions;
}
export const recordTemplates = {
  standard: { name: 'Classic', order: [...recordParts], hidden: [] },
  compact: { name: 'Compact', order: [...recordParts], hidden: ['writing', 'details', 'source'] },
  media: {
    name: 'Media first',
    order: ['media', 'heading', 'writing', 'audio', 'rating', 'details', 'source'],
    hidden: ['details'],
  },
  message: {
    name: 'Message',
    order: ['heading', 'writing', 'media', 'audio', 'rating', 'details', 'source'],
    hidden: ['details'],
  },
} satisfies Record<
  string,
  { name: string; order: (typeof recordParts)[number][]; hidden: string[] }
>;
export function entryTemplate(design?: RecordDesign) {
  const preset = recordTemplates[design?.preset || 'standard'];
  const requested = design?.order ?? preset.order;
  return {
    order: [...requested, ...preset.order.filter((p) => !requested.includes(p))],
    hidden: new Set(design?.hidden || preset.hidden),
  };
}
export function resolveRecordField(
  resource: ResourceDefinition,
  design: RecordDesign | undefined,
  role: (typeof recordRoles)[number],
  values?: Record<string, unknown>,
) {
  const type = role === 'group' ? 'select' : role === 'rating' ? 'number' : role;
  const selected = design?.bindings?.[role];
  return selected
    ? resource.fields.find((f) => f.id === selected && f.type === type)
    : role === 'rating'
      ? resource.fields.find((f) => f.id === 'rating' && f.type === 'number')
      : (resource.fields.find((f) => f.type === type && (!values || !!values[f.id])) ??
        resource.fields.find((f) => f.type === type));
}

export function tierForRating(score: number | null | undefined, choices: string[]) {
  if (score === null || score === undefined || !Number.isFinite(score) || !choices.length)
    return '';
  return choices[
    Math.max(
      0,
      Math.min(
        choices.length - 1,
        choices.length - 1 - Math.floor((Math.max(0, Math.min(5, score)) / 5) * choices.length),
      ),
    )
  ];
}
