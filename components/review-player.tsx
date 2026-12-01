'use client';
import { useEffect, useRef } from 'react';
export function ReviewPlayer({
  url,
  seek,
  onTime,
  preload = 'metadata',
}: {
  url: string;
  seek: { ms: number; nonce: number } | null;
  onTime: (ms: number) => void;
  preload?: 'none' | 'metadata';
}) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const media = ref.current;
    if (!media || !seek) return;
    function jump() {
      if (!media) return;
      media.currentTime = Math.min(
        seek!.ms / 1000,
        Number.isFinite(media.duration) ? media.duration : seek!.ms / 1000,
      );
      void media.play().catch(() => {});
    }
    if (media.readyState > 0) jump();
    else {
      media.addEventListener('loadedmetadata', jump, { once: true });
      media.load();
    }
    return () => media.removeEventListener('loadedmetadata', jump);
  }, [seek, url]);
  return (
    <audio
      ref={ref}
      controls
      preload={preload}
      src={url}
      onPlay={(e) => {
        document.querySelectorAll<HTMLMediaElement>('audio,video').forEach((other) => {
          if (other !== e.currentTarget) other.pause();
        });
      }}
      onTimeUpdate={(e) => onTime(Math.round(e.currentTarget.currentTime * 1000))}
    />
  );
}
export function timestampLabel(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
