'use client';
import { useEffect, useEffectEvent, useState } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import { request } from '@/lib/api';
import { publicationReview as reviewSchema, sectionVisibility } from '@/lib/publication-review';
import { EntryDrafts } from './entry-drafts';
import { useUnsavedChanges } from './workspace-context';
export function PublicationReview({
  siteId,
  revision,
  onReady,
  onReload,
}: {
  siteId: string;
  revision: number;
  onReady: (ready: boolean) => void;
  onReload: () => void;
}) {
  const [review, setReview] = useState<z.infer<typeof reviewSchema> | null>(null);
  const [error, setError] = useState(''),
    [tick, setTick] = useState(0),
    [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  useUnsavedChanges(false, busy, true);
  const ready = useEffectEvent(onReady);
  useEffect(() => {
    const controller = new AbortController();
    ready(false);
    void request(`admin/sites/${siteId}/publication-review`, { signal: controller.signal })
      .then((value) => {
        if (controller.signal.aborted) return;
        const next = reviewSchema.parse(value);
        setReview(next);
        setError('');
        ready(next.revision === revision);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setError(e.message);
          ready(false);
        }
      });
    return () => controller.abort();
  }, [siteId, revision, tick]);
  return (
    <section className="form-grid publication-summary" aria-label="What visitors will see">
      <h3>What visitors will see</h3>
      <p>
        Website publication changes your saved pages, menus and page-palace arrangement. Entry
        drafts are reviewed separately below; they are never silently included.
      </p>
      {error ? (
        <p role="alert">{error}</p>
      ) : !review ? (
        <p role="status">Checking saved content and visibility…</p>
      ) : (
        <>
          {review.revision !== revision && (
            <div>
              <p role="alert">
                The saved website changed. Reload the website before publishing. Pending local edits
                are kept until you explicitly discard them.
              </p>
              <button type="button" onClick={onReload}>
                Reload saved website
              </button>
            </div>
          )}
          {!!review.sections.length && (
            <details>
              <summary>Content visibility and separate drafts</summary>
              {review.sections.map((section) => (
                <article className="panel" key={section.resource.id}>
                  <h4>{section.resource.name}</h4>
                  <p>
                    {section.liveEntries} saved entries · {section.pendingDrafts} unpublished drafts
                    you can edit
                  </p>
                  <p>{sectionVisibility(section)}</p>
                  <div className="actions">
                    <button
                      type="button"
                      disabled={!section.pendingDrafts}
                      onClick={() => setSelected(section.resource.id)}
                    >
                      Review drafts in {section.resource.name}
                    </button>
                    <Link
                      href={
                        '/studio/write?' +
                        new URLSearchParams({ site: siteId, source: section.resource.id })
                      }
                    >
                      Write in {section.resource.name} ↗
                    </Link>
                    <Link
                      href={
                        '/studio/sites?' +
                        new URLSearchParams({
                          site: siteId,
                          source: section.resource.id,
                          tool: 'data',
                        })
                      }
                    >
                      Section visibility & settings ↗
                    </Link>
                  </div>
                  {section.palace && (
                    <div className="form-grid">
                      <p>
                        Memory layout:{' '}
                        {section.palace.changed
                          ? 'saved changes are not yet published'
                          : 'saved and published layouts match'}
                        . Publishing the website does not publish this separate layout.
                      </p>
                      <button
                        type="button"
                        disabled={busy || !section.palace.changed || !section.palace.canPublish}
                        onClick={() => {
                          if (
                            !window.confirm(
                              `Publish the saved memory layout for ${section.resource.name}? Entry permissions stay unchanged.`,
                            )
                          )
                            return;
                          setBusy(true);
                          onReady(false);
                          setError('');
                          void request(
                            `sites/${siteId}/resources/${section.resource.id}/palace/publish`,
                            {
                              method: 'POST',
                              headers: { 'content-type': 'application/json' },
                              body: JSON.stringify({ revision: section.palace!.revision }),
                            },
                          )
                            .then(() => setTick((t) => t + 1))
                            .catch((e) => setError(e.message))
                            .finally(() => setBusy(false));
                        }}
                      >
                        Publish saved memory layout
                      </button>
                    </div>
                  )}
                  {selected === section.resource.id && (
                    <EntryDrafts
                      resource={section.resource}
                      onPublished={() => setTick((t) => t + 1)}
                    />
                  )}
                </article>
              ))}
            </details>
          )}
          {!review.sections.length && (
            <p>
              This website has page content only. Its saved text and images are included with its
              layout.
            </p>
          )}
        </>
      )}
      <button type="button" onClick={() => setTick((t) => t + 1)}>
        Refresh publication review
      </button>
      <small>
        Entry publication and source permissions still apply independently. Source-connected palace
        plans have their own saved/published layout. Code releases stay in Developer releases.
      </small>
    </section>
  );
}
