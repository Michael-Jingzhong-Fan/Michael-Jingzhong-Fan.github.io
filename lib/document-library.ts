import { z } from 'zod';
import { address } from './contracts';
export const documentMode = z.enum(['content', 'layout', 'pages', 'review', 'advanced']);
export type DocumentMode = z.infer<typeof documentMode>;
export const libraryDocument = z.object({
  access: z.enum(['owner', 'editor', 'viewer']).optional(),
  visibility: z.enum(['restricted', 'public']).nullable().optional(),
  id: address,
  name: z.string(),
  description: z.string(),
  pageCount: z.number().int().positive(),
  sourceCount: z.number().int().nonnegative(),
  revision: z.number().int().positive(),
  publishedRevision: z.number().int().positive().nullable(),
  updatedAt: z.string().datetime({ offset: true }),
  openedAt: z.string().datetime({ offset: true }).nullable(),
  starred: z.boolean(),
  folder: z.string(),
  archived: z.boolean(),
  palacePosition: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  resume: z.object({ pageId: z.string().optional(), pagePath: z.string(), mode: documentMode }),
});
export const documentLibrary = z.object({ documents: z.array(libraryDocument) });
export type LibraryDocument = z.infer<typeof libraryDocument>;
export function documentStatus(
  doc: Pick<LibraryDocument, 'revision' | 'publishedRevision' | 'visibility'>,
) {
  if (doc.visibility) return doc.visibility === 'restricted' ? 'Restricted' : 'Public link';
  return doc.publishedRevision === null
    ? 'Private draft'
    : doc.revision === doc.publishedRevision
      ? 'Published'
      : 'Unpublished changes';
}
export function canEditDocument(doc: Pick<LibraryDocument, 'access'>) {
  return doc.access === 'editor' || doc.access === 'owner';
}
export function documentHref(
  doc: Pick<LibraryDocument, 'id' | 'resume'>,
  mode: DocumentMode = doc.resume.mode,
) {
  const q = new URLSearchParams({
    site: doc.id,
    page: doc.resume.pagePath,
    tool: mode === 'layout' || mode === 'advanced' ? 'design' : mode,
  });
  if (['content', 'layout', 'advanced'].includes(mode)) q.set('editor', mode);
  return '/studio/sites?' + q;
}
export function libraryDocuments(
  items: LibraryDocument[],
  {
    view = 'all',
    folder = '',
    query = '',
    sort = 'modified',
  }: { view?: string; folder?: string; query?: string; sort?: string },
) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return items
    .filter(
      (doc) =>
        (view === 'archived' ? doc.archived : !doc.archived) &&
        (view !== 'starred' || doc.starred) &&
        (view !== 'recent' || doc.openedAt !== null) &&
        (!folder || doc.folder === folder) &&
        words.every((word) =>
          (doc.name + ' ' + doc.description + ' ' + doc.folder).toLocaleLowerCase().includes(word),
        ),
    )
    .sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
      const time = (doc: LibraryDocument) =>
        Date.parse(sort === 'opened' ? doc.openedAt || doc.updatedAt : doc.updatedAt);
      return time(b) - time(a) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
    });
}
