'use client';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { SiteBlock } from '@/lib/site-builder';
export function SectionTabs({
  title,
  keepMounted = false,
  labels,
  children,
}: {
  title: string;
  keepMounted?: boolean;
  labels: string[];
  children: ReactNode[];
}) {
  const [selected, setSelected] = useState(0);
  const id = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const active = Math.min(selected, Math.max(0, children.length - 1));
  return (
    <section className="structured-tabs container">
      {title && <h2>{title}</h2>}
      <div
        role="tablist"
        aria-label={title || 'Section views'}
        onKeyDown={(e) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || !children.length)
            return;
          e.preventDefault();
          const next =
            e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? children.length - 1
                : (active + (e.key === 'ArrowRight' ? 1 : -1) + children.length) % children.length;
          setSelected(next);
          buttons.current[next]?.focus();
        }}
      >
        {children.map((_, index) => (
          <button
            key={index}
            ref={(el) => {
              buttons.current[index] = el;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-selected={active === index}
            aria-controls={`${id}-panel-${index}`}
            tabIndex={active === index ? 0 : -1}
            onClick={() => setSelected(index)}
          >
            {labels[index] || `View ${index + 1}`}
          </button>
        ))}
      </div>
      {children.map((child, index) => (
        <div
          key={index}
          role="tabpanel"
          id={`${id}-panel-${index}`}
          aria-labelledby={`${id}-tab-${index}`}
          hidden={active !== index}
          tabIndex={0}
        >
          {keepMounted || active === index ? child : null}
        </div>
      ))}
    </section>
  );
}
export function SectionAction({ block, editing }: { block: SiteBlock; editing: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(true),
    [message, setMessage] = useState('');
  const target = useCallback(() => {
    return Array.from(
      ref.current
        ?.closest('[data-site-document]')
        ?.querySelectorAll<HTMLElement>('[data-section-id]') || [],
    ).find((el) => el.dataset.sectionId === block.settings.targetId);
  }, [block.settings.targetId]);
  useEffect(() => {
    const el = target();
    if (!el) return;
    const detail = el.querySelector<HTMLDetailsElement>(
      ':scope > details, :scope > .object-box-content > details',
    );
    const sync = () => setExpanded(detail ? detail.open : !el.hidden);
    const observer = new MutationObserver(sync);
    observer.observe(detail || el, {
      attributes: true,
      attributeFilter: [detail ? 'open' : 'hidden'],
    });
    const frame = requestAnimationFrame(sync);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [target]);
  return (
    <div className="container section-action">
      <button
        ref={ref}
        type="button"
        className="button gold"
        disabled={editing}
        aria-expanded={block.settings.action === 'toggle' ? expanded : undefined}
        onClick={() => {
          const el = target();
          if (!el) {
            setMessage('This section is unavailable.');
            return;
          }
          setMessage('');
          if (block.settings.action === 'toggle') {
            const detail = el.querySelector<HTMLDetailsElement>(
              ':scope > details, :scope > .object-box-content > details',
            );
            if (detail) detail.open = !detail.open;
            else el.hidden = !el.hidden;
          } else {
            el.hidden = false;
            let ancestor: HTMLElement | null = el.parentElement;
            while (ancestor && ancestor !== ref.current?.closest('[data-site-document]')) {
              if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
              ancestor = ancestor.parentElement;
            }
            el.scrollIntoView({
              behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                ? 'instant'
                : 'smooth',
              block: 'start',
            });
            el.focus({ preventScroll: true });
          }
        }}
      >
        {block.title || 'Continue'}
      </button>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
