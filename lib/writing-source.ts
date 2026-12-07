import { z } from 'zod';
import { request } from './api';
import { siteRecord } from './site-builder';
import { resourcePresets, resourceSchema, type Resource, type recordViews } from './records';
import { placeAuthoringSource } from './authoring-page';
import { catalogueKind } from './catalogue-kind';
export const writingTasks = [
  ['journal-blog', 'Write a thought'],
  ['keepsake-cabinet', 'Save a memory'],
  ['film-ranked', 'Review a film'],
  ['music-review', 'Review music'],
  ['recipe-blog', 'Write a recipe'],
  ['coding-problems', 'Log a coding problem'],
  ['coding-conventions', 'Update coding conventions'],
  ['diary-blog', 'Write in my diary'],
] as const;
export const authoringTools = {
  write: 'Entries',
  search: 'Search',
  media: 'Media library',
  inbox: 'Notifications',
  transfer: 'Content transfer',
} as const;
export type AuthoringTool = keyof typeof authoringTools;
export function authoringTool(value: unknown): AuthoringTool {
  return typeof value === 'string' && Object.hasOwn(authoringTools, value)
    ? (value as AuthoringTool)
    : 'write';
}
export function isWritingResource(r: Resource) {
  return !r.project && !r.game && !r.telemetry && !r.people && !r.conversations;
}
/** Source setup is shared by first-time writing and private draft conversion. */
export async function prepareWritingSource(
  siteId: string,
  presetId: string,
  known?: Resource[],
  options: { placePage?: boolean } = {},
) {
  const preset = resourcePresets.find((p) => p.id === presetId);
  if (!preset || !writingTasks.some(([id]) => id === presetId))
    throw Error('Choose a writing format');
  const sources =
    known ||
    z
      .object({ resources: z.array(resourceSchema) })
      .parse(await request(`admin/sites/${siteId}/resources`)).resources;
  let resource = sources.find(
    (r) =>
      isWritingResource(r) &&
      r.name === preset.definition.name &&
      r.scope === preset.definition.scope &&
      catalogueKind(r) === catalogueKind(preset.definition) &&
      preset.definition.fields.every((f) =>
        r.fields.some((g) => g.id === f.id && g.type === f.type),
      ),
  );
  if (!resource)
    resource = resourceSchema.parse(
      await request(`admin/sites/${siteId}/resources`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(preset.definition),
      }),
    );
  const connection =
    options.placePage === false
      ? { pageAdded: false, pageError: '' }
      : await connectWritingSource(resource, preset.view);
  return { resource, ...connection };
}
export async function connectWritingSource(resource: Resource, view: (typeof recordViews)[number]) {
  const siteId = resource.siteId;
  let pageAdded = false,
    pageError = '';
  try {
    const current = siteRecord.parse(await request(`admin/sites/${siteId}`));
    const definition = placeAuthoringSource(current.draft, resource, view);
    if (definition !== current.draft) {
      await request(`admin/sites/${siteId}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ revision: current.revision, definition }),
      });
      pageAdded = true;
    }
  } catch (error) {
    pageError = error instanceof Error ? error.message : 'Could not add the section to the website';
  }
  return { pageAdded, pageError };
}
