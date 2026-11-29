import { z } from 'zod';
import { request } from './api';
import { mediaUrl } from './contracts';
import { videoUrl } from './site-modules';

async function upload(file: File, endpoint: string, limit: number, siteId?: string) {
  if (file.size > limit * 1024 * 1024) throw Error(`Uploads must be under ${limit} MiB`);
  const body = new FormData();
  body.set('file', file);
  return request(endpoint + (siteId ? '?site=' + encodeURIComponent(siteId) : ''), {
    method: 'POST',
    body,
  });
}
export async function uploadImage(file: File, siteId?: string): Promise<string> {
  const result = z
    .object({ imageUrl: mediaUrl })
    .parse(await upload(file, 'admin/media', 12, siteId));
  if (!result.imageUrl) throw Error('The upload did not return a photograph');
  return result.imageUrl;
}
export async function uploadVideo(file: File, siteId?: string): Promise<string> {
  return z.object({ videoUrl }).parse(await upload(file, 'admin/assets', 64, siteId)).videoUrl;
}
