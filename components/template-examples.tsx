'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import { request } from '@/lib/api';
import { uploadImage, uploadAudio } from '@/lib/media-upload';
import { siteRecord, siteBase } from '@/lib/site-builder';
import {
  exampleMarker,
  examplePages,
  exampleGroups,
  buildExampleSite,
} from '@/lib/template-examples';
export function TemplateExamples() {
  const [site, setSite] = useState(''),
    [paths, setPaths] = useState<string[]>([]),
    [role, setRole] = useState(''),
    [profileKey, setProfileKey] = useState(''),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    void Promise.all([
      request('accounts/me', { signal: c.signal }),
      request('admin/sites', { signal: c.signal }),
    ])
      .then(([me, list]) => {
        if (c.signal.aborted) return;
        const who = z.object({ id: z.uuid().nullable(), role: z.string() }).parse(me),
          key = 'in-between:examples:' + (who.id || 'legacy-owner');
        setRole(who.role);
        setProfileKey(key);
        const sites = z.object({ sites: z.array(siteRecord) }).parse(list).sites;
        let preferred = '';
        try {
          preferred = localStorage.getItem(key) || '';
        } catch {}
        const existing =
          sites.find((s) => s.id === preferred) ||
          sites.find((s) => s.draft.description === exampleMarker);
        if (existing) {
          setSite(existing.id);
          setPaths(existing.draft.pages.map((p) => p.path));
        }
        setReady(true);
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setError(e.message);
          setReady(true);
        }
      });
    return () => c.abort();
  }, []);
  async function create() {
    setBusy(true);
    setError('');
    try {
      setMessage('Drawing original sample artwork…');
      const images: string[] = [];
      for (let stage = 0; stage < 3; stage++) {
        const canvas = document.createElement('canvas');
        canvas.width = 720;
        canvas.height = 480;
        const g = canvas.getContext('2d')!;
        const gradient = g.createLinearGradient(0, 0, 720, 480);
        gradient.addColorStop(0, ['#30242e', '#143032', '#34223b'][stage]);
        gradient.addColorStop(1, '#111113');
        g.fillStyle = gradient;
        g.fillRect(0, 0, 720, 480);
        g.fillStyle = ['#775568', '#bb927c', '#deb9a1'][stage];
        g.beginPath();
        g.arc(490, 145, 70 + stage * 8, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#62525d';
        g.beginPath();
        g.moveTo(0, 350);
        g.lineTo(150, 180);
        g.lineTo(380, 390);
        g.lineTo(550, 240);
        g.lineTo(720, 410);
        g.lineTo(720, 480);
        g.lineTo(0, 480);
        g.fill();
        if (stage > 0) {
          g.strokeStyle = '#e5c4b1';
          g.lineWidth = 3;
          for (let i = 0; i < 5; i++) {
            g.beginPath();
            g.moveTo(0, 410 + i * 12);
            g.lineTo(720, 400 + i * 14);
            g.stroke();
          }
        }
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(Error('Could not draw sample image'))),
            'image/png',
          ),
        );
        images.push(
          await uploadImage(
            new File([blob], `sample-stage-${stage + 1}.png`, { type: 'image/png' }),
          ),
        );
      }
      setMessage('Preparing original sample audio…');
      const rate = 8000,
        length = rate * 5,
        buffer = new ArrayBuffer(44 + length * 2),
        v = new DataView(buffer);
      const str = (at: number, s: string) => {
        for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i));
      };
      str(0, 'RIFF');
      v.setUint32(4, 36 + length * 2, true);
      str(8, 'WAVEfmt ');
      v.setUint32(16, 16, true);
      v.setUint16(20, 1, true);
      v.setUint16(22, 1, true);
      v.setUint32(24, rate, true);
      v.setUint32(28, rate * 2, true);
      v.setUint16(32, 2, true);
      v.setUint16(34, 16, true);
      str(36, 'data');
      v.setUint32(40, length * 2, true);
      for (let i = 0; i < length; i++)
        v.setInt16(
          44 + i * 2,
          Math.sin((i / rate) * Math.PI * 2 * 220) * Math.sin((Math.PI * i) / length) * 3500,
          true,
        );
      const audio = await uploadAudio(
        new File([buffer], 'original-test-tone.wav', { type: 'audio/wav' }),
      );
      setMessage('Creating the private example website and sample entries…');
      const id = 'examples-' + crypto.randomUUID().slice(0, 8),
        kit = buildExampleSite(id, { images, audio });
      const saved = siteRecord.parse(
        await request('admin/site-kits', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(kit),
        }),
      );
      setSite(saved.id);
      setPaths(saved.draft.pages.map((p) => p.path));
      try {
        localStorage.setItem(profileKey, saved.id);
      } catch {}
      try {
        const music = kit.resources.find(
          (r) => r.definition.name === 'Music review with timeline',
        )!;
        const list = z
          .object({ records: z.array(z.object({ id: z.uuid() })) })
          .parse(await request(`sites/${id}/resources/${music.id}`));
        await request(
          `admin/sites/${id}/resources/${music.id}/records/${list.records[0].id}/comments`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              body: '[Sample] A note attached to the first second of this original test tone.',
              timestampMs: 1000,
              quote: 'Keep a little light for the way back home.',
              parentId: null,
            }),
          },
        );
        setMessage('Filled examples are ready. Your live website is unchanged.');
      } catch {
        setMessage(
          'Examples are ready. The initial music comment could not be added; you can post one through Details & activity.',
        );
      }
    } catch (e) {
      setError((e as Error).message);
      setMessage('');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="container inner-page template-examples">
      <div className="eyebrow">YOUR PRIVATE PLAYGROUND</div>
      <h1>Try a space before making it yours.</h1>
      <p>
        Filled examples built from the same templates and components as your website. Sample
        writing, artwork and audio stay in their own private website and data sources.
      </p>
      <div className="actions">
        <Link href="/studio">Studio</Link>
        <Link href="/studio/sites">Website builder</Link>
        {site && (
          <Link className="button gold" href={siteBase(site, true) + '/'}>
            Open complete example website ↗
          </Link>
        )}
      </div>
      {error && (
        <p role="alert">
          {error} {!role && <Link href="/studio">Sign in to Studio</Link>}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {!ready && <p>Finding your example workspace…</p>}
      {ready && site && role === 'owner' && (
        <details>
          <summary>Make a fresh test copy</summary>
          <button disabled={busy} onClick={() => void create()}>
            Create filled examples
          </button>
        </details>
      )}
      {ready && !site && (
        <button
          className="button gold"
          disabled={busy || role !== 'owner'}
          onClick={() => void create()}
        >
          Create filled examples
        </button>
      )}
      {role && role !== 'owner' && !site && (
        <p>
          An owner can create the example website. It is then available through the private preview.
        </p>
      )}
      {exampleGroups.map((group) => (
        <section key={group.name}>
          <h2>{group.name}</h2>
          <div className="example-catalog">
            {examplePages
              .filter(([path]) => group.paths.includes(path))
              .map(([path, title, description]) => (
                <article className="panel" key={path}>
                  <h2>{title}</h2>
                  <p>{description}</p>
                  {site && paths.includes('/' + path) ? (
                    <Link className="button outline" href={siteBase(site, true) + '/' + path}>
                      Try {title} ↗
                    </Link>
                  ) : (
                    <small>
                      {site
                        ? 'Make a fresh test copy to include this new example.'
                        : 'Included in the filled example website'}
                    </small>
                  )}
                </article>
              ))}
          </div>
        </section>
      ))}
      <p>
        Creation adds one private site. Further visits reopen it and preserve your edits. Nothing is
        published automatically. You can inspect and adapt its pages in the normal builder.
      </p>
    </div>
  );
}
