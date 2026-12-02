import { z } from 'zod';
export const mailingLists = z.object({
  lists: z.array(z.object({ id: z.uuid(), name: z.string() })),
  configured: z.boolean(),
  canManage: z.boolean(),
});
export const mailingInfo = z.object({
  name: z.string(),
  configured: z.boolean(),
  accepting: z.boolean(),
  canManage: z.boolean(),
});
export const mailingReport = z.object({
  configured: z.boolean(),
  deliveryEnabled: z.boolean(),
  total: z.number(),
  active: z.number(),
  pending: z.number(),
  subscribers: z.array(
    z.object({
      id: z.uuid(),
      email: z.string(),
      status: z.enum(['pending', 'active', 'unsubscribed']),
      confirmedAt: z.string().nullable(),
    }),
  ),
  campaigns: z.array(
    z.object({
      id: z.uuid(),
      subject: z.string(),
      recipients: z.number(),
      sent: z.number(),
      failed: z.number(),
      cancelled: z.number(),
      queued: z.number(),
      createdAt: z.string(),
    }),
  ),
});
export const emailCampaign = z.object({
  id: z.uuid(),
  subject: z
    .string()
    .trim()
    .min(1)
    .max(180)
    .refine((s) => !/[\r\n\0]/.test(s)),
  body: z.string().trim().min(1).max(10000),
  recipients: z.number().int().min(1).max(2000),
});
export function mailingManagerHref(siteId: string, id?: string) {
  const q = new URLSearchParams({ site: siteId });
  if (id) q.set('list', id);
  return '/studio/mailing?' + q;
}
