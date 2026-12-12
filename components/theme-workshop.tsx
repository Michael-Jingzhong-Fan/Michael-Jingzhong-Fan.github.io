'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import { savedTheme, savedThemes, themePresets } from '@/lib/theme-library';
import { ApiError, request } from '@/lib/api';
import { accountProfile } from '@/lib/collaboration';
import { sameEditedValue } from '@/lib/edit-history';
import {
  themeParts as slots,
  blankSite,
  siteThemeSchema,
  type SiteDefinition,
} from '@/lib/site-builder';
import { themeTreatments, themeVariables } from '@/lib/site-presentation';
import { uploadImage } from '@/lib/media-upload';
import { useUnsavedChanges } from './workspace-context';
type Theme = SiteDefinition['theme'];
const base = () => blankSite('theme-sample', 'Your website').theme;

type Slot = (typeof slots)[number];
export function ThemeChooser({
  onApply,
  disabled = false,
  canManage,
}: {
  onApply: (theme: Theme) => void;
  disabled?: boolean;
  canManage: boolean;
}) {
  const [themes, setThemes] = useState<z.infer<typeof savedTheme>[]>([]),
    [error, setError] = useState('');
  useEffect(() => {
    if (!canManage) return;
    let abort: AbortController | undefined;
    const load = () => {
      abort?.abort();
      const c = new AbortController();
      abort = c;
      request('themes', { signal: c.signal })
        .then((v) => {
          if (!c.signal.aborted) {
            setThemes(savedThemes.parse(v).themes);
            setError('');
          }
        })
        .catch((e) => {
          if (!c.signal.aborted) setError(e.message);
        });
    };
    load();
    window.addEventListener('focus', load);
    return () => {
      abort?.abort();
      window.removeEventListener('focus', load);
    };
  }, [canManage]);
  return (
    <section className="panel">
      <h2>Website theme</h2>
      <p>Change the appearance without changing your layout or content.</p>
      <select
        aria-label="Apply saved theme"
        defaultValue=""
        disabled={disabled}
        onChange={(e) => {
          const t = [...themes, ...themePresets.map((t) => ({ ...t, id: 'preset:' + t.id }))].find(
            (t) => t.id === e.target.value,
          );
          if (t) onApply(structuredClone(t.theme));
          e.target.value = '';
        }}
      >
        <option value="">Choose a theme…</option>
        <optgroup label="Built-in themes">
          {themePresets.map((t) => (
            <option key={t.id} value={'preset:' + t.id}>
              {t.name}
            </option>
          ))}
        </optgroup>

        {themes.map((t) => (
          <option value={t.id} key={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      {canManage && !themes.length && <p>Use a built-in theme, or create your own below.</p>}
      {error && <p role="alert">{error}</p>}
      {canManage && (
        <Link href="/studio/themes" target="_blank">
          Open theme workshop ↗
        </Link>
      )}
    </section>
  );
}
export function ThemeWorkshop() {
  const [library, setLibrary] = useState<z.infer<typeof savedTheme>[]>();
  const [problem, setProblem] = useState('');
  useEffect(() => {
    const c = new AbortController();
    const options = { signal: c.signal };
    void Promise.all([request('accounts/me', options), request('themes', options)])
      .then(([account, result]) => {
        if (c.signal.aborted) return;
        if (accountProfile.parse(account).role !== 'owner') {
          setProblem(
            'Workspace owners can create reusable themes. Editors can apply a built-in theme or change colours in a document’s appearance settings.',
          );
        } else setLibrary(savedThemes.parse(result).themes);
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setProblem(
            e instanceof ApiError && e.status === 401
              ? 'Sign in to Documents to open your themes.'
              : 'Could not load the theme library. Please reload to try again.',
          );
      });
    return () => c.abort();
  }, []);
  if (!library)
    return (
      <main id="main" className="theme-workshop">
        <h1>Theme workshop</h1>
        <p role="status">{problem || 'Loading your themes…'}</p>
        <Link className="button outline" href="/">
          Back to Documents
        </Link>
      </main>
    );
  return <ThemeEditor library={library} />;
}
function ThemeEditor({ library }: { library: z.infer<typeof savedTheme>[] }) {
  const [themes, setThemes] = useState(library),
    [theme, setTheme] = useState<Theme>(base),
    [name, setName] = useState('Untitled theme'),
    [id, setId] = useState(''),
    [revision, setRevision] = useState(0),
    [slot, setSlot] = useState<Slot>('page'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [status, setStatus] = useState(''),
    [baseline, setBaseline] = useState(() =>
      JSON.stringify({ name: 'Untitled theme', theme: base() }),
    );
  const file = useRef<HTMLInputElement>(null),
    current = JSON.stringify({ name, theme });
  useUnsavedChanges(!!baseline && current !== baseline, busy);
  function fresh() {
    if (current !== baseline && !window.confirm('Discard unsaved theme changes?')) return;
    const t = base();
    setError('');
    setId('');
    setRevision(0);
    setTheme(t);
    setName('Untitled theme');
    setBaseline(JSON.stringify({ name: 'Untitled theme', theme: t }));
    setStatus('');
  }
  async function save() {
    setBusy(true);
    setStatus('');
    setError('');
    try {
      const parsed = siteThemeSchema.parse(theme),
        key = id || crypto.randomUUID();
      const result = z.object({ revision: z.number() }).parse(
        await request('admin/themes', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: key, name, theme: parsed, revision }),
        }),
      );
      setId(key);
      setRevision(result.revision);
      const saved = { id: key, name: name.trim(), theme: parsed, revision: result.revision };
      setName(saved.name);
      setTheme(saved.theme);
      setBaseline(JSON.stringify({ name: saved.name, theme: saved.theme }));
      setThemes((items) => [saved, ...items.filter((item) => item.id !== key)]);
      setStatus('Theme saved. Apply it from Themes in your document.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save theme');
    } finally {
      setBusy(false);
    }
  }
  function surface(key: 'background' | 'foreground' | 'imageUrl', value: string | undefined) {
    setTheme((t) => ({
      ...t,
      surfaces: { ...t.surfaces, [slot]: { ...t.surfaces?.[slot], [key]: value } },
    }));
  }
  const treatment = theme.surfaces?.[slot] || {};
  const preview = useRef<HTMLElement>(null);
  useEffect(() => {
    const area = preview.current;
    if (!area) return;
    const part = area.querySelector<HTMLElement>('[data-preview-selected="true"]');
    if (!part) {
      area.scrollTop = 0;
      return;
    }
    const box = part.getBoundingClientRect(),
      bounds = area.getBoundingClientRect();
    if (box.top < bounds.top || box.bottom > bounds.bottom)
      area.scrollTop += box.top - bounds.top - Math.max(0, (bounds.height - box.height) / 2);
  }, [slot]);
  return (
    <main id="main" className="theme-workshop">
      <header>
        <Link href="/" aria-label="Back to Documents">
          ← <span>Documents</span>
        </Link>
        <h1>Theme workshop</h1>
        <button className="button outline" onClick={fresh} disabled={busy}>
          New theme
        </button>
        <button className="button gold" onClick={() => void save()} disabled={busy || !name.trim()}>
          {busy ? 'Saving…' : 'Save theme'}
        </button>
      </header>
      <p>
        Choose a palette, then select a part in the preview or the Part menu. Other parts keep their
        defaults. Apply the saved theme in each document you want to update.
      </p>
      {error && <p role="alert">{error}</p>}
      {status && current === baseline && <p role="status">{status}</p>}
      <div className="theme-workshop-grid">
        <section>
          <label>
            Saved themes
            <select
              value={id}
              disabled={busy}
              onChange={(e) => {
                const found = themes.find((t) => t.id === e.target.value);
                if (!found) {
                  fresh();
                  return;
                }
                if (current !== baseline && !window.confirm('Discard unsaved theme changes?'))
                  return;
                setId(found.id);
                setRevision(found.revision);
                setName(found.name);
                setTheme(structuredClone(found.theme));
                setBaseline(JSON.stringify({ name: found.name, theme: found.theme }));
                setError('');
                setStatus('');
              }}
            >
              <option value="">New theme</option>
              {themes.map((t) => (
                <option value={t.id} key={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Theme name
            <input
              value={name}
              maxLength={100}
              disabled={busy}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Start from a preset
            <select
              disabled={busy}
              value=""
              onChange={(e) => {
                const choice = themePresets.find((t) => t.id === e.target.value);
                if (
                  !choice ||
                  (!sameEditedValue(theme, JSON.parse(baseline).theme) &&
                    !window.confirm('Replace the current palette and component settings?'))
                )
                  return;
                setTheme(structuredClone(choice.theme));
                setStatus('');
              }}
            >
              <option value="">Choose a starting design…</option>
              {themePresets.map((t) => (
                <option value={t.id} key={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <fieldset disabled={busy}>
            <legend>Global palette</legend>
            {(['background', 'foreground', 'accent', 'surface'] as const).map((k) => (
              <label key={k}>
                {k}
                <input
                  type="color"
                  value={theme[k]}
                  onChange={(e) => setTheme((t) => ({ ...t, [k]: e.target.value }))}
                />
              </label>
            ))}
            <label>
              Font
              <select
                value={theme.font}
                onChange={(e) => setTheme((t) => ({ ...t, font: e.target.value as Theme['font'] }))}
              >
                <option value="serif">Serif</option>
                <option value="sans">Sans serif</option>
              </select>
            </label>
          </fieldset>
          <fieldset disabled={busy}>
            <legend>Component treatment</legend>
            <label>
              Part
              <select value={slot} onChange={(e) => setSlot(e.target.value as Slot)}>
                {slots.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            {(['background', 'foreground'] as const).map((k) => (
              <div className="theme-part-colour" key={k}>
                <label>
                  {slot} {k}
                  <input
                    type="color"
                    value={treatment[k] || theme[k === 'background' ? 'background' : 'foreground']}
                    onChange={(e) => surface(k, e.target.value)}
                  />
                </label>
                <button
                  aria-label={'Use default ' + slot + ' ' + k}
                  disabled={!treatment[k]}
                  onClick={() => surface(k, undefined)}
                >
                  Use default
                </button>
              </div>
            ))}
            <button onClick={() => file.current?.click()}>Choose background image</button>
            {treatment.imageUrl && (
              <button onClick={() => surface('imageUrl', undefined)}>
                Remove background image
              </button>
            )}
            <input
              ref={file}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                setBusy(true);
                setError('');
                try {
                  surface('imageUrl', await uploadImage(f));
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Upload failed');
                } finally {
                  setBusy(false);
                }
              }}
            />
          </fieldset>
        </section>
        <section ref={preview} className="theme-workshop-preview" aria-label="Live theme preview">
          <div
            className="site-frame"
            data-part="page"
            onClick={(event) => {
              const part = (event.target as Element).closest<HTMLElement>('[data-part]')?.dataset
                .part;
              const match = slots.find((item) => item === part);
              if (match && !busy) setSlot(match);
            }}
            data-treatments={themeTreatments(theme)}
            style={themeVariables(theme)}
          >
            <header
              data-part="header"
              data-preview-selected={slot === 'header'}
              style={{ padding: 24 }}
            >
              <strong>Your website</strong> · Home · Journal
            </header>
            <div style={{ padding: 24 }}>
              <h1>A place for your ideas</h1>
              <section
                data-part="section"
                data-preview-selected={slot === 'section'}
                className="site-block block-layout surface-panel"
                style={{ padding: 24 }}
              >
                <h2>A sample section</h2>
                <div
                  data-part="text"
                  data-preview-selected={slot === 'text'}
                  className="text-object"
                >
                  <p>
                    Writing, memories and useful things. This is how your theme looks on real page
                    elements.
                  </p>
                </div>
                <figure
                  data-part="image"
                  data-preview-selected={slot === 'image'}
                  className="builder-image"
                  style={{ padding: 24 }}
                >
                  Image treatment
                </figure>
                <button
                  data-part="button"
                  data-preview-selected={slot === 'button'}
                  className="button gold"
                >
                  Example button
                </button>
              </section>
            </div>
            <footer
              data-part="footer"
              data-preview-selected={slot === 'footer'}
              style={{ padding: 24 }}
            >
              Made your way.
            </footer>
          </div>
        </section>
      </div>
    </main>
  );
}
