import { z } from 'zod';
import { siteSchema, siteRecord } from './site-builder';
export const documentVersion = z.object({
  revision: z.number().int().positive(),
  savedRevision: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
  author: z.string(),
  label: z.string(),
  current: z.boolean(),
  restored: z.boolean(),
});
export const documentVersions = z.object({ versions: z.array(documentVersion) });
export const versionPreview = z.object({
  site: siteSchema,
  revision: z.number(),
  savedRevision: z.number(),
});
export type DocumentVersion = z.infer<typeof documentVersion>;
export type DocumentRecord = z.infer<typeof siteRecord>;
