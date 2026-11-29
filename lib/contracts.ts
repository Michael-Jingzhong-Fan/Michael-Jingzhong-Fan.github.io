import { z } from 'zod';
export const categories = ['Thoughts', 'Life & memory', 'Making things'] as const;
export const memoryCategories = ['Objects', 'Words', 'Places'] as const;
export const artworks = ['architecture', 'orbit', 'landscape', 'window'] as const;
export const address = z
  .string()
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const text = (min: number, max: number) =>
  z
    .string()
    .refine(
      (v) => !v.includes('\0') && Array.from(v.trim()).length >= min && Array.from(v).length <= max,
      `Use ${min}–${max} characters`,
    );
export const mediaUrl = z
  .string()
  .regex(/^\/api\/media\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/)
  .nullable();
const common = {
  title: text(1, 180),
  art: z.enum(artworks),
  sample: z.boolean().default(false),
  status: z.enum(['draft', 'published']),
  imageUrl: mediaUrl.default(null),
};
const metadata = {
  revision: z.number().int().positive(),
  updatedAt: z.iso.datetime({ offset: true }),
};
export const entryInput = z.object({
  ...common,
  slug: address,
  excerpt: text(1, 500),
  body: text(1, 100000),
  date: z.iso.date(),
  category: z.enum(categories),
  tags: z
    .array(text(1, 40))
    .max(12)
    .transform((tags) => [...new Set(tags.map((t) => t.trim()))]),
  featured: z.boolean().default(false),
  revision: z.number().int().positive().optional(),
});
export const entrySchema = entryInput
  .omit({ body: true, revision: true })
  .extend({ ...metadata, minutes: z.number().int().positive() });
export const fullEntrySchema = entrySchema.extend({ body: text(1, 100000) });
export const memoryInput = z.object({
  ...common,
  id: address,
  subtitle: text(1, 300),
  note: text(1, 20000),
  mark: text(1, 12),
  room: z.number().int().min(0).max(2),
  category: z.enum(memoryCategories),
  revision: z.number().int().positive().optional(),
});
export const memorySchema = memoryInput.omit({ revision: true }).extend(metadata);
export type Entry = z.infer<typeof entrySchema>;
export type FullEntry = z.infer<typeof fullEntrySchema>;
export type Memory = z.infer<typeof memorySchema>;
export const safeUrl = z
  .string()
  .max(2000)
  .refine((raw) => {
    try {
      const u = new URL(raw);
      return (
        /^https?:\/\//i.test(raw) &&
        ['http:', 'https:'].includes(u.protocol) &&
        !u.username &&
        !u.password &&
        u.href.length <= 2000 &&
        !/[\u0000-\u0020\u007f]/.test(raw)
      );
    } catch {
      return false;
    }
  }, 'Use a complete HTTP or HTTPS address without credentials')
  .transform((raw) => new URL(raw).href);
export function filterEntries(entries: Entry[], query = '', category = '') {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter(
    (e) =>
      (!category || e.category === category) &&
      words.every((w) => `${e.title} ${e.excerpt} ${e.tags.join(' ')}`.toLowerCase().includes(w)),
  );
}
export function formatDate(date: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
}
