import { request } from './api';
import {
  contentPackageSchema,
  rewriteContentPackage,
  type ContentPackage,
} from './content-package';
import { siteRecord, type SiteDefinition } from './site-builder';
import { mergeDocument } from './document-operations';
import { uploadImage, uploadAudio, uploadVideo } from './media-upload';
export async function documentPackage(id: string) {
  return contentPackageSchema.parse(
    await request(`admin/sites/${id}/content-package?entries=true`),
  );
}
export async function preparePackage(pack: ContentPackage) {
  const replacements: Record<string, string> = {};
  for (const r of pack.resources) {
    replacements[r.id] = crypto.randomUUID();
    for (const old of r.recordIds) replacements[old] = crypto.randomUUID();
  }
  let total = 0;
  for (const asset of pack.assets) {
    const bytes = Uint8Array.from(atob(asset.data), (c) => c.charCodeAt(0));
    total += bytes.length;
    if (total > 8 * 1024 * 1024)
      throw Error(
        'This document contains more than 8 MiB of media. Use a smaller document or a server backup for a full copy.',
      );
    const file = new File([bytes], 'document-upload', { type: asset.mime });
    replacements[asset.url] = asset.mime.startsWith('image/')
      ? await uploadImage(file)
      : asset.mime.startsWith('audio/')
        ? await uploadAudio(file)
        : await uploadVideo(file);
  }
  return replacements;
}
export async function duplicateDocument(pack: ContentPackage, id: string, name: string) {
  const replacements = await preparePackage(pack),
    payload = rewriteContentPackage(pack, id, replacements) as { site: SiteDefinition };
  payload.site.name = name;
  return siteRecord.parse(
    await request('admin/content-packages/install', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  );
}
export async function combineDocument(
  pack: ContentPackage,
  target: { id: string; revision: number; draft: SiteDefinition },
  folder: string,
) {
  const replacements = await preparePackage(pack),
    kit = mergeDocument(pack, target.draft, folder, replacements);
  return siteRecord.parse(
    await request(`admin/sites/${target.id}/merge`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ revision: target.revision, kit }),
    }),
  );
}
