import { z } from 'zod';
import { resourceSchema } from './records';
export const publicationSection = z.object({
  resource: resourceSchema,
  liveEntries: z.number().int().nonnegative(),
  pendingDrafts: z.number().int().nonnegative(),
  inDraft: z.boolean(),
  inPublished: z.boolean(),
  publicEligible: z.boolean(),
  palace: z
    .object({
      revision: z.number().int().positive(),
      hasPublished: z.boolean(),
      changed: z.boolean(),
      canPublish: z.boolean(),
    })
    .nullable(),
});
export const publicationReview = z.object({
  revision: z.number().int().positive(),
  publishedRevision: z.number().int().positive().nullable(),
  sections: z.array(publicationSection),
});
export function sectionVisibility(
  section: Pick<z.infer<typeof publicationSection>, 'inDraft' | 'inPublished' | 'publicEligible'>,
) {
  if (!section.publicEligible)
    return 'Private section: website publication will not make its entries public.';
  if (section.inPublished)
    return section.inDraft
      ? 'Public section: saved entries are already available through the published website. Publishing an entry updates that public content immediately.'
      : 'Currently public: publishing this layout will disconnect this section from this website. Other published embeds may still reference it.';
  return section.inDraft
    ? 'Public section: saved entries will become reachable when this website layout is published.'
    : 'Not connected to the saved website: publishing this layout will not expose this section.';
}
