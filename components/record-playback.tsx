'use client';
import type { AppRecord, Resource } from '@/lib/records';
import { ReviewPlayer } from './review-player';
import { SoundCloudPlayer } from './soundcloud-player';
import { selectRecordPlayback } from '@/lib/record-playback';
import type { RecordDesign } from '@/lib/record-design';
export function RecordPlayback({
  resource,
  record,
  design,
  seek = null,
  onTime = () => {},
  preload = 'none',
}: {
  resource: Resource;
  record: AppRecord;
  design?: RecordDesign;
  seek?: { ms: number; nonce: number } | null;
  onTime?: (ms: number) => void;
  preload?: 'none' | 'metadata';
}) {
  const playback = selectRecordPlayback(resource, record, design);
  if (!playback) return null;
  const { url, kind } = playback;
  return kind === 'soundcloud' ? (
    <SoundCloudPlayer key={url} url={url} seek={seek} onTime={onTime} />
  ) : (
    <div>
      {kind === 'preview' && <small>Apple audio preview · limited excerpt</small>}
      <ReviewPlayer preload={preload} key={url} url={url} seek={seek} onTime={onTime} />
    </div>
  );
}
