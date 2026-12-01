import { z } from 'zod';
import { text } from './contracts';
import { providerFrame } from './provider-embed';
export const catalogueKinds = ['film', 'music', 'image', 'problem'] as const;
export type CatalogueKind = (typeof catalogueKinds)[number];
export function publicHttps(raw: string) {
  try {
    const u = new URL(raw);
    return (
      raw.length <= 2000 &&
      u.protocol === 'https:' &&
      !!u.hostname &&
      !u.username &&
      !u.password &&
      !u.port &&
      !/[\s\u0000-\u001f\u007f-\u009f]/.test(raw)
    );
  } catch {
    return false;
  }
}
export function previewAudio(raw: string) {
  try {
    const u = new URL(raw);
    return (
      publicHttps(raw) &&
      ['audio-ssl.itunes.apple.com', 'audio.itunes.apple.com'].includes(u.hostname) &&
      /\.(m4a|mp3|aac)$/i.test(u.pathname)
    );
  } catch {
    return false;
  }
}
export function soundcloudTrack(raw: string) {
  return (
    publicHttps(raw) &&
    /^https:\/\/(?:www\.)?soundcloud\.com\/[^/?#]+\/[^/?#]+\/?$/.test(raw) &&
    !!providerFrame(raw)
  );
}
export const catalogueAttachment = z.strictObject({
  kind: z.enum(catalogueKinds),
  provider: z.enum(['apple', 'tmdb', 'commons', 'leetcode', 'web']),
  externalId: text(1, 200),
  url: z.string().refine(publicHttps),
  credit: text(0, 500),
  lyricsSource: z.string().refine(publicHttps).optional(),
  artworkUrl: z.string().refine(publicHttps).optional(),
  playback: z
    .strictObject({
      kind: z.enum(['preview', 'soundcloud']),
      url: z.string(),
      durationMs: z.number().int().min(0).max(86400000).optional(),
    })
    .superRefine((p, c) => {
      if (!(p.kind === 'preview' ? previewAudio(p.url) : soundcloudTrack(p.url)))
        c.addIssue({
          code: 'custom',
          message: 'Choose an approved audio preview or SoundCloud track',
        });
    })
    .optional(),
  statement: text(0, 20000).optional(),
  snippets: z
    .strictObject({ python: text(0, 20000).optional(), cpp: text(0, 20000).optional() })
    .optional(),
  difficulty: z.enum(['Easy', 'Medium', 'Hard']).optional(),
  topics: z.array(text(1, 80)).max(20).optional(),
});
export type CatalogueAttachment = z.infer<typeof catalogueAttachment>;
export const catalogueResult = z.strictObject({
  id: z.uuid(),
  title: text(1, 180),
  summary: text(0, 2000),
  author: text(0, 200),
  year: z.number().int().min(1800).max(2200).optional(),
  catalog: catalogueAttachment,
});
export type CatalogueResult = z.infer<typeof catalogueResult>;
export const catalogueSearch = z.object({
  results: z.array(catalogueResult),
  cached: z.boolean(),
  notice: z.string(),
});
