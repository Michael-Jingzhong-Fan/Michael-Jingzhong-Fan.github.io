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
  const [checked, setChecked] = useState<{
    siteId: string;
    requestedRevision: number;
    review: z.infer<typeof reviewSchema>;
  } | null>(null);
  const review = checked?.siteId === siteId ? checked.review : null;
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
        setChecked({ siteId, requestedRevision: revision, review: next });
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
      {error ? (
        <div>
          <p role="alert">{error}</p>
          <button type="button" onClick={() => setTick((t) => t + 1)}>
            Retry publication check
          </button>
        </div>
      ) : !review ? (
        <p role="status">Checking saved content and visibility…</p>
      ) : (
        <>
          {review.sections.length > 0 && (
            <div className="review-content-summary">
              <p>
                Publishing these pages connects{' '}
                <strong>
                  {review.sections.filter((s) => s.inDraft && s.publicEligible).length} public
                  sections
                </strong>
                . {review.sections.filter((s) => s.inDraft && !s.publicEligible).length} sections
                remain private.
              </p>
              {review.sections.some((s) => s.pendingDrafts > 0) && (
                <p className="review-pending-drafts">
                  <strong>
                    {review.sections.reduce((n, s) => n + s.pendingDrafts, 0)} entry drafts stay
                    private
                  </strong>{' '}
                  until published separately. Open the section review below to check them.
                </p>
              )}
            </div>
          )}
          {review.revision !== revision &&
            (checked?.requestedRevision !== revision ? (
              <p role="status">Checking the newly saved draft…</p>
            ) : (
              <div>
                <p role="alert">
                  The saved website changed. Reload the website before publishing. Pending local
                  edits are kept until you explicitly discard them.
                </p>
                <button type="button" onClick={onReload}>
                  Reload saved website
                </button>
              </div>
            ))}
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
      <details>
        <summary>Review options</summary>
        <button type="button" onClick={() => setTick((t) => t + 1)}>
          Refresh publication review
        </button>
        <p>
          Entry permissions and source-connected palace publication remain separate. Code releases
          are managed in Developer releases.
        </p>
      </details>
    </section>
  );
}
