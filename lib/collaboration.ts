import { z } from 'zod';
import { siteRecord, type SiteDefinition } from './site-builder';
export const accountProfile = z.object({
  id: z.string().uuid().nullable(),
  name: z.string(),
  role: z.enum(['owner', 'editor', 'viewer']),
});
export const collaborationState = z.object({
  revision: z.number().int().positive(),
  record: siteRecord.nullable(),
  peers: z.array(z.object({ name: z.string(), role: z.string(), label: z.string() })),
});
type Json = null | string | boolean | number | Json[] | { [key: string]: Json };
export type Segment = string | number;
export type Guard = { path: Segment[]; mode: 'value' | 'length'; value: Json };
export type PropertyEdit = {
  path: Segment[];
  before: Json;
  after: Json;
  existed: boolean;
  remove: boolean;
  guards: Guard[];
};
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Granular property patches; array IDs/lengths and row guards prevent edits landing on moved regions. */
export function draftEdits(before: SiteDefinition, after: SiteDefinition): PropertyEdit[] {
  const edits: PropertyEdit[] = [];
  function visit(a: Json | undefined, b: Json | undefined, path: Segment[], guards: Guard[]) {
    if (equal(a, b)) return;
    if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
      const length: Guard = { path, mode: 'length', value: a.length };
      a.forEach((value, index) => {
        const id =
          value &&
          typeof value === 'object' &&
          !Array.isArray(value) &&
          typeof value.id === 'string'
            ? value.id
            : null;
        const identity: Guard = id
          ? { path: [...path, index, 'id'], mode: 'value', value: id }
          : { path: [...path, index], mode: 'value', value };
        visit(value, b[index], [...path, index], [...guards, length, identity]);
      });
      return;
    }
    if (
      a &&
      b &&
      typeof a === 'object' &&
      typeof b === 'object' &&
      !Array.isArray(a) &&
      !Array.isArray(b)
    ) {
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)]))
        visit(
          Object.hasOwn(a, key) ? a[key] : undefined,
          Object.hasOwn(b, key) ? b[key] : undefined,
          [...path, key],
          guards,
        );
      return;
    }
    edits.push({
      path,
      before: a ?? null,
      after: b ?? null,
      existed: a !== undefined,
      remove: b === undefined,
      guards,
    });
  }
  visit(before as unknown as Json, after as unknown as Json, [], []);
  return edits;
}
