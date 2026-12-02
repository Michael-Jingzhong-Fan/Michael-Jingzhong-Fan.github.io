'use client';
import { useState } from 'react';
import { request, download } from '@/lib/api';
import { siteRecord } from '@/lib/site-builder';
import {
  contentPackageSchema as packSchema,
  rewriteContentPackage,
  type ContentPackage as Pack,
} from '@/lib/content-package';
import { uploadImage, uploadAudio, uploadVideo } from '@/lib/media-upload';
export function ContentTransfer({ site }: { site: string }) {
  const [entries, setEntries] = useState(false),
    [pack, setPack] = useState<Pack | null>(null),
    [id, setId] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [installed, setInstalled] = useState('');
  async function exportPack() {
    setBusy(true);
    setError('');
    try {
      const pack = packSchema.parse(
        await request(`admin/sites/${site}/content-package?entries=${entries}`),
      );
      download(site + '-content.json', pack);
      setNotice(
        'Content package downloaded. Keep it private; it can contain your writing and uploads.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setBusy(false);
    }
  }
  async function install() {
    if (!pack) return;
    setBusy(true);
    setError('');
    setNotice('Preparing private uploaded assets…');
    try {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 100)
        throw Error('Choose a website ID using lowercase words and hyphens.');
      const replacements: Record<string, string> = {};
      for (const r of pack.resources) {
        replacements[r.id] = crypto.randomUUID();
        for (const old of r.recordIds) replacements[old] = crypto.randomUUID();
      }
      let total = 0;
      for (const asset of pack.assets) {
        const binary = atob(asset.data);
        total += binary.length;
        if (total > 8 * 1024 * 1024) throw Error('Package contains more than 8 MiB of uploads');
        const file = new File(
          [Uint8Array.from(binary, (c) => c.charCodeAt(0))],
          'transferred-upload',
          { type: asset.mime },
        );
        replacements[asset.url] = asset.mime.startsWith('image/')
          ? await uploadImage(file)
          : asset.mime.startsWith('audio/')
            ? await uploadAudio(file)
            : await uploadVideo(file);
      }
      const payload = rewriteContentPackage(pack, id, replacements);
      const body = JSON.stringify(payload);
      if (new TextEncoder().encode(body).length > 4 * 1024 * 1024)
        throw Error('Structured content exceeds 4 MiB; transfer a smaller package');
      setNotice('Installing a new private website…');
      const saved = siteRecord.parse(
        await request('admin/content-packages/install', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body,
        }),
      );
      setInstalled(saved.id);
      setPack(null);
      setNotice(
        'Private website installed. Existing sites and live content are unchanged. Review its source access and publish deliberately.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed. Prepared uploads remain private.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h2>Move content between preview and live</h2>
      <p>
        Export from one environment, switch back to the other, then import a reviewed copy.
        Installation creates a new private website with fresh identities and preserves existing live
        content. It includes design, source definitions, selected entries, internal connections,
        palace layouts and uploaded media. Account settings, messages, game progress and private
        drafts are not transferred.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <label>
        <input
          type="checkbox"
          checked={entries}
          disabled={busy}
          onChange={(e) => setEntries(e.target.checked)}
        />
        Include live entries (your own entries for personal sources)
      </label>
      <button type="button" disabled={busy} onClick={() => void exportPack()}>
        Export this website’s content
      </button>
      <label>
        Review a content package
        <input
          type="file"
          accept="application/json,.json"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            if (f.size > 14 * 1024 * 1024) {
              setError('Package must be under 14 MiB');
              return;
            }
            void f
              .text()
              .then((text) => {
                setPack(packSchema.parse(JSON.parse(text)));
                setError('');
              })
              .catch(() => setError('Choose a valid content package'));
          }}
        />
      </label>
      {pack && (
        <div>
          <strong>{pack.site.name}</strong>
          <p>
            {pack.site.pages.length} pages · {pack.resources.length} sources ·{' '}
            {pack.resources.reduce((n, r) => n + r.records.length, 0)} entries ·{' '}
            {pack.assets.length} uploads
          </p>
          <label>
            New website ID
            <input
              value={id}
              onChange={(e) => setId(e.target.value)}
              maxLength={100}
              placeholder="my-reviewed-space"
            />
          </label>
          <button type="button" disabled={busy || !id} onClick={() => void install()}>
            Install as a new private website
          </button>
        </div>
      )}
      {installed && <a href={`/studio/sites/${installed}/preview`}>Review imported website ↗</a>}
    </section>
  );
}
