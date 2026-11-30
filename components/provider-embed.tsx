'use client';
import { useState } from 'react';
import { providerFrame } from '@/lib/provider-embed';
export function ProviderEmbed({
  url,
  title,
  editing = false,
}: {
  url: string;
  title: string;
  editing?: boolean;
}) {
  const [loaded, setLoaded] = useState(false);
  const frame = providerFrame(url);
  return (
    <section className="container capability panel provider-embed">
      <h2>{title || 'Media player'}</h2>
      {frame ? (
        loaded && !editing ? (
          <>
            <iframe
              title={title || 'External media player'}
              src={frame}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              referrerPolicy="no-referrer"
            />
            <button onClick={() => setLoaded(false)}>Unload player</button>
          </>
        ) : (
          <>
            <p>
              Load this player to connect to {new URL(url).hostname}. The provider controls
              availability and playback.
            </p>
            <button disabled={editing} onClick={() => setLoaded(true)}>
              Load media player
            </button>
          </>
        )
      ) : (
        <p>Configure a SoundCloud, Spotify, YouTube or Vimeo link.</p>
      )}
    </section>
  );
}
