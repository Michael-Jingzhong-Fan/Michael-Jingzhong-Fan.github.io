'use client';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { providerFrame } from '@/lib/provider-embed';
type Widget = {
  bind: (event: string, fn: (event: { currentPosition?: number }) => void) => void;
  unbind: (event: string) => void;
  seekTo: (ms: number) => void;
  play: () => void;
  pause: () => void;
};
type SDK = {
  Widget: ((frame: HTMLIFrameElement) => Widget) & {
    Events: { READY: string; PLAY_PROGRESS: string };
  };
};
let sdk: Promise<SDK> | undefined;
function loadSDK() {
  if (!sdk)
    sdk = new Promise<SDK>((resolve, reject) => {
      const existing = (window as unknown as { SC?: SDK }).SC;
      if (existing) {
        resolve(existing);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://w.soundcloud.com/player/api.js';
      script.async = true;
      const timeout = window.setTimeout(() => {
        script.remove();
        sdk = undefined;
        reject(Error('Player timed out. Try loading again.'));
      }, 15000);
      script.onload = () => {
        clearTimeout(timeout);
        const api = (window as unknown as { SC?: SDK }).SC;
        if (api) resolve(api);
        else {
          sdk = undefined;
          reject(Error('Player is unavailable'));
        }
      };
      script.onerror = () => {
        clearTimeout(timeout);
        script.remove();
        sdk = undefined;
        reject(Error('Player could not be loaded'));
      };
      document.head.append(script);
    });
  return sdk;
}
export function SoundCloudPlayer({
  url,
  seek,
  onTime,
}: {
  url: string;
  seek: { ms: number; nonce: number } | null;
  onTime: (ms: number) => void;
}) {
  const [loaded, setLoaded] = useState(false),
    [ready, setReady] = useState(false),
    [error, setError] = useState('');
  const frame = useRef<HTMLIFrameElement>(null),
    widget = useRef<Widget | null>(null);
  const emit = useEffectEvent(onTime);
  useEffect(() => {
    if (!loaded) return;
    let alive = true;
    void loadSDK()
      .then((api) => {
        if (!alive || !frame.current) return;
        const w = api.Widget(frame.current);
        widget.current = w;
        w.bind(api.Widget.Events.READY, () => {
          if (alive) setReady(true);
        });
        w.bind(api.Widget.Events.PLAY_PROGRESS, (e) => {
          if (alive && Number.isFinite(e.currentPosition)) emit(Math.round(e.currentPosition!));
        });
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
      widget.current?.unbind('ready');
      widget.current?.unbind('playProgress');
      widget.current?.pause();
      widget.current = null;
    };
  }, [loaded, url]);
  useEffect(() => {
    if (ready && seek && widget.current) {
      widget.current.seekTo(seek.ms);
      widget.current.play();
    }
  }, [ready, seek]);
  const src = providerFrame(url);
  return (
    <div className="catalogue-player">
      {loaded && src ? (
        <>
          <iframe
            ref={frame}
            title="SoundCloud track"
            src={src}
            allow="autoplay"
            referrerPolicy="no-referrer"
          />
          <button
            type="button"
            onClick={() => {
              setLoaded(false);
              setReady(false);
            }}
          >
            Unload player
          </button>
        </>
      ) : (
        <>
          <p>
            Load SoundCloud to play this track and capture comment timestamps. Availability is
            controlled by the provider.
          </p>
          <button
            type="button"
            onClick={() => {
              setError('');
              setLoaded(true);
            }}
          >
            Load SoundCloud player
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <a href={url} target="_blank" rel="noreferrer">
        Open track ↗
      </a>
    </div>
  );
}
