import { z } from 'zod';
import { text } from './contracts';
import { parseCsv } from './spreadsheet';
import { siteLink } from './site-paths';
import { validateRecord, type ResourceDefinition, type RecordInput } from './records';
export const sourceCandidate = z.strictObject({
  title: text(1, 180),
  summary: text(0, 500),
  url: siteLink.refine((v) => v.startsWith('https://')),
  imageSource: z.string().nullable(),
  author: z.string().nullable(),
  rating: z.number().min(0).max(5).nullable(),
  year: z.number().int().nullable(),
  date: z.string().nullable(),
});
export type SourceCandidate = z.infer<typeof sourceCandidate>;
const normalized = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '');
export function csvRecords(csv: string, resource: ResourceDefinition): RecordInput[] {
  if (new TextEncoder().encode(csv).length > 900000)
    throw Error('CSV imports must be under 900 KB');
  const [head, ...rows] = parseCsv(csv, {
    maxBytes: 900000,
    maxRows: 101,
    maxColumns: 24,
    maxCellLength: 40000,
  });
  if (!head || !rows.length) throw Error('Choose a CSV with a header row and entries');
  if (rows.length > 100) throw Error('Import up to 100 entries at a time');
  const get = (row: string[], ...aliases: string[]) => {
    const i = head.findIndex((h) => aliases.map(normalized).includes(normalized(h)));
    return i < 0 ? '' : row[i] || '';
  };
  return rows
    .filter((r) => r.some((v) => v.trim()))
    .map((row) => {
      const values: RecordInput['values'] = {};
      for (const f of resource.fields) {
        const raw = get(
          row,
          f.id,
          f.label,
          ...(f.id === 'watched'
            ? ['Watched Date', 'Date']
            : f.id === 'year'
              ? ['Year']
              : f.id === 'rating'
                ? ['Rating']
                : []),
        );
        if (raw === '') continue;
        values[f.id] = ['ingredients', 'steps', 'gallery'].includes(f.type)
          ? JSON.parse(raw)
          : f.type === 'number'
            ? Number(raw)
            : f.type === 'boolean'
              ? ['true', 'yes', '1'].includes(raw.toLowerCase())
              : raw;
      }
      const sourceUrl = get(row, 'Letterboxd URI', 'URL', 'Source URL');
      return validateRecord(resource, {
        title: get(row, 'Name', 'Title', 'Film'),
        body: get(row, 'Review', 'Body', 'Writing', 'Description'),
        values,
        ...(sourceUrl ? { sourceUrl } : {}),
      });
    });
}
export function candidateRecords(
  items: SourceCandidate[],
  resource: ResourceDefinition,
): RecordInput[] {
  return items.map((c) => {
    const values: RecordInput['values'] = {};
    const candidates: { [key: string]: string | number | null } = {
      rating: c.rating,
      year: c.year,
      watched: c.date,
      date: c.date,
      artist: c.author,
      author: c.author,
      'image-source': c.imageSource,
    };
    for (const f of resource.fields)
      if (candidates[f.id] !== null && candidates[f.id] !== undefined)
        values[f.id] = candidates[f.id]!;
    return validateRecord(resource, { title: c.title, body: c.summary, sourceUrl: c.url, values });
  });
}
