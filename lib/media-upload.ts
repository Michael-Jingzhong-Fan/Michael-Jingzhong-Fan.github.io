import { z } from 'zod';
import { request } from './api';
import { mediaUrl } from './contracts';
import { videoUrl } from './site-modules';

export type MediaKind = 'image' | 'video' | 'audio';
export const mediaAccept = {
  image: 'image/jpeg,image/png,image/webp',
  video: 'video/mp4,video/webm',
  audio: 'audio/mpeg,audio/mp4,audio/ogg,audio/wav,audio/webm,audio/x-wav',
} as const;
export function mediaFileKind(file: Pick<File, 'type' | 'size'>): MediaKind {
  const kind = (Object.keys(mediaAccept) as MediaKind[]).find((kind) =>
    mediaAccept[kind].split(',').includes(file.type),
  );
  if (!kind) throw Error('Choose a JPEG, PNG, WebP, MP4, WebM or supported audio file.');
  const limit = kind === 'image' ? 12 : 64;
  if (!file.size || file.size > limit * 1024 * 1024)
    throw Error(
      `${kind === 'image' ? 'Images' : 'Audio and video'} must be under ${limit} MiB and cannot be empty.`,
    );
  return kind;
}
export async function uploadMedia(file: File, siteId?: string) {
  const kind = mediaFileKind(file);
  const url = await (kind === 'image' ? uploadImage : kind === 'video' ? uploadVideo : uploadAudio)(
    file,
    siteId,
  );
  return { kind, url, name: file.name };
}

async function upload(
  file: File,
  endpoint: string,
  limit: number,
  siteId?: string,
  resourceId?: string,
) {
  if (file.size > limit * 1024 * 1024) throw Error(`Uploads must be under ${limit} MiB`);
  const body = new FormData();
  body.set('file', file);
  const params = new URLSearchParams();
  if (siteId) params.set('site', siteId);
  if (resourceId) params.set('resource', resourceId);
  return request(endpoint + (params.size ? '?' + params.toString() : ''), {
    method: 'POST',
    body,
  });
}
export async function uploadImage(
  file: File,
  siteId?: string,
  resourceId?: string,
): Promise<string> {
  const result = z
    .object({ imageUrl: mediaUrl })
    .parse(await upload(file, 'admin/media', 12, siteId, resourceId));
  if (!result.imageUrl) throw Error('The upload did not return a photograph');
  return result.imageUrl;
}
export async function uploadVideo(
  file: File,
  siteId?: string,
  resourceId?: string,
): Promise<string> {
  return z
    .object({ videoUrl, mime: z.string().startsWith('video/') })
    .parse(await upload(file, 'admin/assets', 64, siteId, resourceId)).videoUrl;
}
export async function uploadAudio(
  file: File,
  siteId?: string,
  resourceId?: string,
): Promise<string> {
  const result = z
    .object({ audioUrl: videoUrl, mime: z.string().startsWith('audio/') })
    .parse(await upload(file, 'admin/assets', 64, siteId, resourceId));
  return result.audioUrl;
}
