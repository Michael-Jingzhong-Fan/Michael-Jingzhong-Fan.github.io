'use client';
import { useState } from 'react';
import { EditorDialog } from './editor-dialog';
import { reviewFormats, type FormatChoice } from '@/lib/page-formats';
import type { SiteDefinition } from '@/lib/site-builder';
export function PageFormatReview({
  before,
  proposed,
  finish,
}: {
  before: SiteDefinition;
  proposed: SiteDefinition;
  finish: (site: SiteDefinition | null) => void;
}) {
  const [choices, setChoices] = useState<FormatChoice[]>([]);
  const plan = reviewFormats(before, proposed, choices);
  const choose = (pageId: string, patch: Partial<FormatChoice>) =>
    setChoices((old) => {
      const impact = plan.impacts.find((i) => i.pageId === pageId)!;
      return [
        ...old.filter((c) => c.pageId !== pageId),
        {
          ...(old.find((c) => c.pageId === pageId) || {
            pageId,
            units: impact.units.map((u) => u.id),
          }),
          ...patch,
        },
      ];
    });
  return (
    <EditorDialog label="Review shared layout changes" close={() => finish(null)}>
      <header className="dialog-toolbar">
        <div>
          <span className="eyebrow">SHARED LAYOUT</span>
          <h2>Update matching pages?</h2>
        </div>
        <button onClick={() => finish(null)}>Cancel layout update</button>
      </header>
      <div className="editor-body form-grid">
        <p>
          These pages share this format. Text, images and entry data stay independent. Choose which
          formatting changes should follow.
        </p>
        <p>{plan.impacts.length} matching pages · Apply the choices below in one saved revision.</p>
        <details>
          <summary>Choices for all matching pages</summary>
          <button onClick={() => setChoices([])}>Update all matching pages</button>
          <button
            onClick={() => setChoices(plan.impacts.map((i) => ({ pageId: i.pageId, units: [] })))}
          >
            Keep the current formatting on all these pages
          </button>
        </details>
        {plan.impacts.map((i) => {
          const selected = choices.find((c) => c.pageId === i.pageId);
          return (
            <section className="panel" key={i.pageId}>
              <h3>{i.title}</h3>
              <label className="inline">
                <input
                  type="checkbox"
                  checked={!selected?.independent && (selected?.units.length ?? i.units.length) > 0}
                  onChange={(e) =>
                    choose(i.pageId, { units: e.target.checked ? i.units.map((u) => u.id) : [] })
                  }
                />
                Update the matching components
              </label>
              <details>
                <summary>Choose individual components ({i.units.length})</summary>
                {i.units.map((u) => (
                  <label className="inline" key={u.id}>
                    <input
                      type="checkbox"
                      disabled={selected?.independent}
                      checked={
                        !selected?.independent && (selected ? selected.units.includes(u.id) : true)
                      }
                      onChange={(e) =>
                        choose(i.pageId, {
                          units: e.target.checked
                            ? [...(selected?.units || i.units.map((u) => u.id)), u.id]
                            : (selected?.units || i.units.map((u) => u.id)).filter(
                                (x) => x !== u.id,
                              ),
                        })
                      }
                    />
                    {u.label} · {u.change}
                  </label>
                ))}
              </details>
              <label className="inline">
                <input
                  type="checkbox"
                  checked={!!selected?.independent}
                  onChange={(e) => choose(i.pageId, { independent: e.target.checked })}
                />
                Don’t ask again for this page · use its own layout
              </label>
              <small>
                Components you keep unchanged will retain their own formatting in later updates.
              </small>
            </section>
          );
        })}
      </div>
      <footer className="dialog-toolbar">
        <button onClick={() => finish(null)}>Keep editing</button>
        <button className="button gold" onClick={() => finish(plan.site)}>
          Apply reviewed layout changes
        </button>
      </footer>
    </EditorDialog>
  );
}
