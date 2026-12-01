'use client';
import { useState } from 'react';
import { externalPageUrl } from '@/lib/page-presentation';
export function WebpageEmbed({
  url,
  title,
  editing = false,
  height = 600,
}: {
  url: string;
  title: string;
  editing?: boolean;
  height?: number;
}) {
  const [loaded, setLoaded] = useState(false);
  let valid = false,
    host = '';
  try {
    const u = new URL(url);
    valid = externalPageUrl(url);
    host = u.hostname;
  } catch {}
  return (
    <section className="container panel webpage-embed">
      <h2>{title || 'Webpage'}</h2>
      {valid ? (
        <>
          <p>
            Connect to {host} to display this webpage. Some websites block embedding or require
            opening in a new tab.
          </p>
          {loaded && !editing ? (
            <>
              <iframe
                title={title || 'Embedded webpage'}
                src={url}
                height={height}
                sandbox="allow-scripts allow-forms allow-popups allow-presentation"
                referrerPolicy="no-referrer"
                loading="lazy"
              />
              <button onClick={() => setLoaded(false)}>Unload webpage</button>
            </>
          ) : (
            <button disabled={editing} onClick={() => setLoaded(true)}>
              Load webpage
            </button>
          )}
          <a href={url} target="_blank" rel="noreferrer">
            Open webpage ↗
          </a>
        </>
      ) : (
        <p>Configure a complete HTTPS webpage address.</p>
      )}
    </section>
  );
}
