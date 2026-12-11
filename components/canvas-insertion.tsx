'use client';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { registerOverlayPortal, useGetPuck, usePuck } from '@puckeditor/core';
import { newBlock, type SiteDefinition, type SiteBlock } from '@/lib/site-builder';
import {
  dropPosition,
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
export const CanvasInsertContext = createContext<{
  siteId: string;
  dismiss: () => void;
}>({ siteId: '', dismiss: () => {} });
export function SelectedMoveHandle({ id }: { id: string }) {
  const context = useContext(CanvasInsertContext),
    ref = useRef<HTMLButtonElement>(null);
  useEffect(
    () => (ref.current ? registerOverlayPortal(ref.current, { disableDrag: true }) : undefined),
    [],
  );
  return (
    <button
      ref={ref}
      className="object-move-grip"
      data-editor-action
      draggable
      tabIndex={-1}
      aria-label="Drag selected object"
      title="Drag selection to move, split or nest"
      onDragStart={(e) => {
        context.dismiss();
        e.stopPropagation();
        e.dataTransfer.setData(objectDragType, JSON.stringify({ siteId: context.siteId, id }));
        e.dataTransfer.effectAllowed = 'move';
      }}
    >
      ⠿
    </button>
  );
}
const basicFactories = {
  Section: newSection,
  Text: newText,
  Image: () => newBlock('image'),
  View: () => ({ ...newBlock('page-embed'), title: '', href: '', settings: { clickable: false } }),
  Video: () => newBlock('video'),
  Audio: () => newBlock('audio'),
  'Media embed': () => newBlock('embed'),
  Divider: () => newBlock('divider'),
  Button: () => newBlock('button'),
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
        {
          Section: 'layout',
          Text: 'markdown',
          Image: 'image',
          View: 'page-embed',
          Video: 'video',
          Audio: 'audio',
          'Media embed': 'embed',
          Divider: 'divider',
          Button: 'button',
        }[name],
    );
  const api = usePuck(),
    get = useGetPuck();
  const selected = api.selectedItem;
  const [query, setQuery] = useState('');
  const [dragging, setDragging] = useState(false);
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
      <button
        className="object-dock-trigger"
        data-insert-trigger
        disabled={busy}
        aria-label="Add objects"
        title="Add objects (/)"
        aria-expanded={open}
        onClick={open ? onClose : () => onOpen(destination)}
      >
        +
      </button>
      {open && (
        <aside
          className="object-insertion-dock"
          data-dragging={dragging || undefined}
          role="group"
          aria-label="Choose an object to insert"
        >
          <header>
            <h2>Add to your page</h2>
            <button onClick={onClose} aria-label="Close insertion dock">
              ×
            </button>
            <label className="object-search">
              Find an object or preset
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search…"
              />
            </label>
          </header>
          <div className="object-dock-scroll">
            <h3>Common objects</h3>
            <p className="design-help">
              Drag onto an edge to share space, or into a section. Click to add at the selection.
            </p>
            <div className="object-dock-grid">
              {Object.entries(basicFactories)
                .filter(([name]) => !query || name.toLowerCase().includes(query.toLowerCase()))
                .map(([name, make]) => (
                  <button
                    key={name}
                    disabled={busy || !supported(name)}
                    draggable={!busy && supported(name)}
                    aria-label={'Add ' + name}
                    onDragEnd={() => setDragging(false)}
                    onDragStart={(e) => {
                      e.dataTransfer.setDragImage(e.currentTarget, 12, 12);
                      requestAnimationFrame(() => setDragging(true));
                      e.dataTransfer.setData(
                        objectDragType,
                        JSON.stringify({ siteId: site.id, block: make() }),
                      );
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => onInsert(make(), destination)}
                  >
                    <span aria-hidden="true">
                      {
                        (
                          {
                            Section: '▢',
                            Text: 'T',
                            Image: '▧',
                            View: '▣',
                            Video: '▶',
                            Audio: '♫',
                            'Media embed': '▣',
                            Divider: '—',
                            Button: '↗',
                          } as Record<string, string>
                        )[name]
                      }
                    </span>
                    {name}
                  </button>
                ))}
            </div>
            <h3>Presets & applications</h3>
            {[...dockCategories, { id: 'saved', name: 'Your saved designs' }].map((category) => {
              const items = library.filter(
                (i) =>
                  i.category === category.id &&
                  (i.category === 'saved' ||
                    (![
                      'hero',
                      'markdown',
                      'heading',
                      'quote',
                      'callout',
                      'links',
                      'image',
                      'page-embed',
                      'video',
                      'audio',
                      'embed',
                      'divider',
                      'button',
                    ].includes(i.kind) &&
                      i.type !== 'layout')) &&
                  (!query ||
                    (i.name + ' ' + i.description).toLowerCase().includes(query.toLowerCase())),
              );
              return items.length ? (
                <section className="object-dock-presets" key={category.id}>
                  <h4>{category.name}</h4>
                  {items.map((i) => (
                    <button
                      key={i.type}
                      disabled={busy}
                      draggable={!busy}
                      title={i.description}
                      onClick={() => onInsert(i.make(), destination)}
                      onDragEnd={() => setDragging(false)}
                      onDragStart={(e) => {
                        e.dataTransfer.setDragImage(e.currentTarget, 12, 12);
                        requestAnimationFrame(() => setDragging(true));
                        e.dataTransfer.setData(
                          objectDragType,
                          JSON.stringify({ siteId: site.id, block: i.make() }),
                        );
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                    >
                      <span aria-hidden="true">{i.symbol}</span>
                      <span>
                        <strong>{i.name}</strong>
                        <small>{i.description}</small>
                      </span>
                    </button>
                  ))}
                </section>
              ) : null;
            })}
          </div>
        </aside>
      )}
      {selected?.props.settings?.sizing && (
        <button
          aria-label="Reset object size"
          disabled={busy}
          onClick={() => onModify({ settings: { sizing: undefined } })}
        >
          Reset size
        </button>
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
      marked?.removeAttribute('data-drop-label');
      marked = null;
    }
    function target(e: DragEvent): InsertTarget {
      const candidates = [...doc.querySelectorAll<HTMLElement>('.canvas-module')]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return (
            r.width > 0 &&
            r.height > 0 &&
            e.clientX >= r.left &&
            e.clientX <= r.right &&
            e.clientY >= r.top &&
            e.clientY <= r.bottom
          );
        })
        .sort((a, b) => (a.contains(b) ? 1 : b.contains(a) ? -1 : 0));
      const node = candidates[0];
      if (!node) {
        clear();
        marked = doc.querySelector<HTMLElement>('[data-puck-dropzone="root:default-zone"]');
        marked?.setAttribute('data-object-drop', 'inside');
        return { position: 'inside' };
      }
      const r = node.getBoundingClientRect();
      const position = node.classList.contains('block-navigation')
        ? e.clientY < r.top + r.height / 2
          ? 'before'
          : 'after'
        : dropPosition(r, e.clientX, e.clientY, node.hasAttribute('data-object-container'));
      clear();
      marked = node;
      node.setAttribute('data-object-drop', position);
      node.dataset.dropLabel =
        { before: 'Above', after: 'Below', left: 'Left of', right: 'Right of', inside: 'Inside' }[
          position
        ] +
        ' ' +
        (node.dataset.objectName || 'object');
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
