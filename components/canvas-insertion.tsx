'use client';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { registerOverlayPortal, useGetPuck, usePuck } from '@puckeditor/core';
import { newBlock, type SiteDefinition, type SiteBlock } from '@/lib/site-builder';
import {
  newSection,
  newText,
  insertionPoint,
  type ObjectPatch,
  type InsertTarget,
} from '@/lib/section-layout';
import { libraryKind } from '@/lib/page-design';
import { dockCategories, type LibraryItem } from '@/lib/page-design';
import { isTextObject, textStyle } from '@/lib/text-object';
import { SiteLinkPicker } from './site-link-picker';
export const objectDragType = 'application/x-in-between-object';
const sectionDragType = 'application/x-in-between-section';
export const CanvasInsertContext = createContext<{
  open: (target: InsertTarget) => void;
  siteId: string;
  dismiss: () => void;
}>({ open: () => {}, siteId: '', dismiss: () => {} });
export function ObjectInsertionControls({
  id,
  inside,
  section,
  selected,
}: {
  id: string;
  inside: boolean;
  section: boolean;
  selected: boolean;
}) {
  const context = useContext(CanvasInsertContext),
    ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const disposals = [...(ref.current?.querySelectorAll('button') || [])].map((button) =>
      registerOverlayPortal(button, { disableDrag: true }),
    );
    return () => disposals.forEach((dispose) => dispose?.());
  }, [inside, section]);
  return (
    <div className="object-insert-controls" ref={ref}>
      {(
        [
          'before',
          'after',
          ...(section ? ['left', 'right'] : []),
          ...(inside ? ['inside'] : []),
        ] as const
      ).map((position) => (
        <button
          key={position}
          tabIndex={selected ? 0 : -1}
          data-editor-action
          className={'insert-' + position}
          aria-label={'Insert ' + position + ' this object'}
          title={'Insert ' + position}
          onClick={(e) => {
            e.stopPropagation();
            context.open({ id, position: position as InsertTarget['position'] });
          }}
        >
          +
        </button>
      ))}
      {section && (
        <button
          data-editor-action
          className="section-move-grip"
          tabIndex={-1}
          draggable
          aria-label="Drag section to split or nest"
          title="Drag to an edge to split; centre to nest"
          onDragStart={(e) => {
            e.stopPropagation();
            e.dataTransfer.setData(objectDragType, JSON.stringify({ siteId: context.siteId, id }));
            e.dataTransfer.setData(sectionDragType, 'true');
            e.dataTransfer.effectAllowed = 'move';
          }}
        >
          ⠿
        </button>
      )}
    </div>
  );
}
export function PageInsertionControl() {
  const { open } = useContext(CanvasInsertContext);
  return (
    <button
      className="page-insert-control"
      data-editor-action
      aria-label="Insert at end of page"
      title="Insert at end of page"
      onClick={() => open({ position: 'inside' })}
    >
      +
    </button>
  );
}
const basicFactories = {
  Section: newSection,
  Text: newText,
  Image: () => newBlock('image'),
  View: () => ({ ...newBlock('page-embed'), title: '', href: '', settings: { clickable: false } }),
};
export function ObjectRibbon({
  site,
  library,
  open,
  target,
  onClose,
  onOpen,
  onInsert,
  onModify,
  linkOpen,
  setLinkOpen,
  busy,
}: {
  site: SiteDefinition;
  library: LibraryItem[];
  open: boolean;
  target: InsertTarget;
  onClose: () => void;
  onOpen: (target: InsertTarget) => void;
  onInsert: (block: SiteBlock, target: InsertTarget) => void;
  onModify: (patch: ObjectPatch) => void;
  linkOpen: boolean;
  setLinkOpen: (open: boolean) => void;
  busy: boolean;
}) {
  const supported = (name: string) =>
    library.some(
      (i) =>
        i.kind ===
        { Section: 'layout', Text: 'markdown', Image: 'image', View: 'page-embed' }[name],
    );
  const api = usePuck(),
    get = useGetPuck();
  const selected = api.selectedItem;
  const [query, setQuery] = useState('');
  const ribbon = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  useEffect(() => {
    if (!open && !linkOpen) return;
    function place() {
      const r = ribbon.current?.getBoundingClientRect();
      if (r)
        setPosition({
          top: Math.min(r.bottom + 6, innerHeight - 160),
          left: Math.max(8, Math.min(r.left, innerWidth - 440)),
        });
    }
    function dismiss(e: Event) {
      const keyboard = e.type === 'keydown';
      if (keyboard && (e as KeyboardEvent).key !== 'Escape') return;
      if (!keyboard && ribbon.current?.contains(e.target as Node)) return;
      if (keyboard) {
        e.preventDefault();
        ribbon.current
          ?.querySelector<HTMLButtonElement>(
            linkOpen ? '[data-link-trigger]' : '[data-insert-trigger]',
          )
          ?.focus();
      }
      onClose();
      setLinkOpen(false);
    }
    const documents = new Set<Document>([document]);
    for (const frame of document.querySelectorAll('iframe')) {
      try {
        if (frame.contentDocument) documents.add(frame.contentDocument);
      } catch {
        /* External embeds own their interaction. */
      }
    }
    place();
    documents.forEach((doc) => {
      doc.defaultView?.addEventListener('pointerdown', dismiss, true);
      doc.addEventListener('keydown', dismiss);
    });
    window.addEventListener('resize', place);
    return () => {
      documents.forEach((doc) => {
        doc.defaultView?.removeEventListener('pointerdown', dismiss, true);
        doc.removeEventListener('keydown', dismiss);
      });
      window.removeEventListener('resize', place);
    };
  }, [open, linkOpen, onClose, setLinkOpen]);
  useEffect(() => {
    if (!open && !linkOpen) return;
    const field = ribbon.current?.querySelector<HTMLElement>(
      open ? '.object-search input' : '.object-link-menu select',
    );
    field?.focus({ preventScroll: true });
  }, [open, linkOpen]);
  function modifyStyle(style: string) {
    const item = get().selectedItem;
    if (item)
      onModify({
        settings: {
          textStyle: style as SiteBlock['settings']['textStyle'],
        },
      });
  }
  const text = selected && isTextObject({ ...selected.props, kind: libraryKind(selected.type) });
  const intrinsicLink = !!selected && ['links', 'button'].includes(libraryKind(selected.type));
  const linkHref = intrinsicLink
    ? selected?.props.href || ''
    : selected?.props.settings?.linkHref || '';
  const linkPageId = intrinsicLink
    ? selected?.props.settings?.pageId
    : selected?.props.settings?.linkPageId;
  function setLink(href: string, pageId?: string) {
    const item = get().selectedItem;
    if (!item) return;
    const kind = libraryKind(item.type);
    if (['links', 'button'].includes(kind))
      onModify({
        href,
        settings: {
          pageId,
          embedSite: undefined,
          clickable: undefined,
          linkHref: undefined,
          linkPageId: undefined,
          ...(kind === 'button' ? { action: 'navigate' as const } : {}),
        },
      });
    else onModify({ settings: { clickable: !!href, linkHref: href, linkPageId: pageId } });
  }
  const destination = open
    ? target
    : insertionPoint(
        selected ? { ...selected.props, kind: libraryKind(selected.type) } : undefined,
      );
  return (
    <div
      ref={ribbon}
      className="object-ribbon"
      role="toolbar"
      aria-label="Insert and format objects"
    >
      {Object.entries(basicFactories).map(([name, make]) => (
        <button
          key={name}
          disabled={busy || !supported(name)}
          draggable={!busy && supported(name)}
          onDragStart={(e) => {
            onClose();
            e.dataTransfer.setData(
              objectDragType,
              JSON.stringify({ siteId: site.id, block: make() }),
            );
            if (name === 'Section') e.dataTransfer.setData(sectionDragType, 'true');
            e.dataTransfer.effectAllowed = 'copy';
          }}
          onClick={() => onInsert(make(), destination)}
          title={'Add or drag ' + name}
          aria-label={'Add ' + name}
        >
          {name === 'Section' ? '▢' : name === 'Text' ? 'T' : name === 'Image' ? '▧' : '▣'}{' '}
          <span>{name}</span>
        </button>
      ))}
      <button
        data-insert-trigger
        disabled={busy}
        aria-expanded={open}
        onClick={open ? onClose : () => onOpen(destination)}
      >
        Insert…
      </button>
      {open && (
        <div
          className="object-insert-menu"
          style={{ ...position, maxHeight: `min(65dvh, calc(100dvh - ${position.top + 8}px))` }}
          role="group"
          aria-label="Choose an object to insert"
        >
          <button onClick={onClose} aria-label="Close insertion menu">
            ×
          </button>
          <strong>Add at the selected insertion point</strong>
          {Object.entries(basicFactories).map(([name, make]) => (
            <button
              key={name}
              disabled={busy || !supported(name)}
              onClick={() => onInsert(make(), destination)}
            >
              {name}
            </button>
          ))}
          <label className="object-search">
            Find an object or preset
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…" />
          </label>
          {[...dockCategories, { id: 'saved', name: 'Your saved designs' }].map((category) => {
            const items = library.filter(
              (i) =>
                i.category === category.id &&
                (i.category === 'saved' ||
                  (![
                    'hero',
                    'quote',
                    'callout',
                    'heading',
                    'links',
                    'markdown',
                    'image',
                    'page-embed',
                  ].includes(i.kind) &&
                    i.type !== 'layout')) &&
                (!query ||
                  (i.name + ' ' + i.description).toLowerCase().includes(query.toLowerCase())),
            );
            return items.length ? (
              <details key={category.id} open={query ? true : undefined}>
                <summary>{category.name}</summary>
                {items.map((i) => (
                  <button
                    key={i.type}
                    disabled={busy}
                    title={i.description}
                    onClick={() => onInsert(i.make(), destination)}
                  >
                    {i.symbol} {i.name}
                  </button>
                ))}
              </details>
            ) : null;
          })}
        </div>
      )}
      <select
        aria-label="Text style"
        disabled={!text || busy}
        value={
          selected ? textStyle({ ...selected.props, kind: libraryKind(selected.type) }) : 'body'
        }
        onChange={(e) => modifyStyle(e.target.value)}
      >
        <option value="body">Body text</option>
        <option value="heading">Heading</option>
        <option value="quote">Quotation</option>
        <option value="highlight">Highlight</option>
      </select>
      {text &&
        (selected?.props.settings?.textStyle === 'heading' ||
          (!selected?.props.settings?.textStyle && selected?.type === 'heading')) && (
          <select
            aria-label="Heading level"
            disabled={busy}
            value={selected.props.settings?.headingLevel || 2}
            onChange={(e) =>
              onModify({
                settings: {
                  headingLevel: Number(e.target.value) as 1 | 2 | 3,
                },
              })
            }
          >
            <option value={1}>H1</option>
            <option value={2}>H2</option>
            <option value={3}>H3</option>
          </select>
        )}
      <button
        data-link-trigger
        disabled={!selected || busy}
        aria-expanded={linkOpen}
        onClick={() => {
          onClose();
          setLinkOpen(!linkOpen);
        }}
      >
        ↗ Link
      </button>
      {linkOpen && selected && (
        <div
          className="object-insert-menu object-link-menu"
          style={{ ...position, maxHeight: `min(65dvh, calc(100dvh - ${position.top + 8}px))` }}
        >
          <button onClick={() => setLinkOpen(false)}>Close link controls</button>
          {!intrinsicLink && (
            <label>
              <input
                type="checkbox"
                checked={!!selected.props.settings?.clickable}
                onChange={(e) => {
                  const item = get().selectedItem;
                  if (item) onModify({ settings: { clickable: e.target.checked } });
                }}
              />
              Make this object clickable
            </label>
          )}
          {intrinsicLink && linkHref && <button onClick={() => setLink('')}>Remove link</button>}
          {selected.type === 'button' &&
            selected.props.settings?.action &&
            selected.props.settings.action !== 'navigate' && (
              <small>Choosing a destination changes this button to navigation.</small>
            )}
          <SiteLinkPicker site={site} value={linkHref} pageId={linkPageId} onChange={setLink} />
        </div>
      )}
    </div>
  );
}
export function useObjectDrop(
  host: React.RefObject<HTMLDivElement | null>,
  siteId: string,
  onDropObject: (
    block: SiteBlock | undefined,
    id: string | undefined,
    target: InsertTarget,
  ) => void,
) {
  const current = useRef(onDropObject);
  useEffect(() => {
    current.current = onDropObject;
  }, [onDropObject]);
  useEffect(() => {
    const root = host.current;
    if (!root) return;
    const doc = root.ownerDocument;
    let marked: HTMLElement | null = null;
    function clear() {
      marked?.removeAttribute('data-object-drop');
      marked = null;
    }
    function target(e: DragEvent): InsertTarget {
      const tagged = (e.target as Element).closest<HTMLElement>('[data-canvas-component]');
      let node = tagged?.matches('.canvas-module')
        ? tagged
        : [...doc.querySelectorAll<HTMLElement>('.canvas-module')].find(
            (el) => tagged && el.dataset.canvasComponent === tagged.dataset.canvasComponent,
          );
      if (e.dataTransfer?.types.includes(sectionDragType)) {
        const sections = [...doc.querySelectorAll<HTMLElement>('.canvas-module.block-layout')]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return (
              e.clientX >= r.left &&
              e.clientX <= r.right &&
              e.clientY >= r.top &&
              e.clientY <= r.bottom &&
              Math.min(
                e.clientX - r.left,
                r.right - e.clientX,
                e.clientY - r.top,
                r.bottom - e.clientY,
              ) < 24
            );
          })
          .sort((a, b) => (a.contains(b) ? 1 : b.contains(a) ? -1 : 0));
        node = sections[0] || node;
      }
      if (!node) {
        clear();
        marked = doc.querySelector<HTMLElement>('[data-puck-dropzone="root:default-zone"]');
        marked?.setAttribute('data-object-drop', 'inside');
        return { position: 'inside' };
      }
      const r = node.getBoundingClientRect(),
        x = (e.clientX - r.left) / r.width,
        y = (e.clientY - r.top) / r.height;
      const inside = node.hasAttribute('data-object-container');
      const position: InsertTarget['position'] = node.classList.contains('block-navigation')
        ? y < 0.5
          ? 'before'
          : 'after'
        : x < 0.18
          ? 'left'
          : x > 0.82
            ? 'right'
            : y < 0.22
              ? 'before'
              : y > 0.78
                ? 'after'
                : inside
                  ? 'inside'
                  : y < 0.5
                    ? 'before'
                    : 'after';
      clear();
      marked = node;
      node.setAttribute('data-object-drop', position);
      return { id: node.dataset.canvasComponent, position };
    }
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes(objectDragType)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      e.dataTransfer.dropEffect = e.dataTransfer.effectAllowed === 'move' ? 'move' : 'copy';
      target(e);
    };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes(objectDragType)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const location = target(e);
      clear();
      try {
        const value = JSON.parse(e.dataTransfer.getData(objectDragType));
        if (value.siteId === siteId) current.current(value.block, value.id, location);
      } catch {}
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) clear();
    };
    const outerDocument = doc.defaultView?.frameElement?.ownerDocument;
    outerDocument?.addEventListener('dragend', clear, true);
    doc.addEventListener('dragover', over, true);
    doc.addEventListener('drop', drop, true);
    doc.addEventListener('dragleave', leave, true);
    doc.addEventListener('dragend', clear, true);
    return () => {
      clear();
      outerDocument?.removeEventListener('dragend', clear, true);
      doc.removeEventListener('dragover', over, true);
      doc.removeEventListener('drop', drop, true);
      doc.removeEventListener('dragleave', leave, true);
      doc.removeEventListener('dragend', clear, true);
    };
  }, [host, siteId]);
}
