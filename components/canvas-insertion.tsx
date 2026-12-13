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
import { canvasDropTarget, clearCanvasDrop, markCanvasDrop } from '@/lib/canvas-scope';
import { newMagicBox, pageView } from '@/lib/magic-box';
import { uncoveredCanvas } from '@/lib/canvas-viewport';
import { nextCanvasSelection } from '@/lib/editor-selection';
import { libraryKind } from '@/lib/page-design';
import { dockCategories, type LibraryItem } from '@/lib/page-design';
import { isTextObject, textStyle } from '@/lib/text-object';
import { SiteLinkPicker } from './site-link-picker';
let pageDrag = false;
let activeMove: { id: string; scope?: string } | undefined;
export const objectDragType = 'application/x-in-between-object';
export function startObjectDrag(transfer: DataTransfer, siteId: string, block: SiteBlock) {
  activeMove = undefined;
  pageDrag = false;
  transfer.setData(objectDragType, JSON.stringify({ siteId, block }));
  transfer.effectAllowed = 'copy';
}
export const CanvasInsertContext = createContext<{
  siteId: string;
  dismiss: () => void;
}>({ siteId: '', dismiss: () => {} });
export function SelectedMoveHandle({ id }: { id: string }) {
  const get = useGetPuck();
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
        pageDrag = false;
        activeMove = { id, scope: get().getSelectorForId(id)?.zone?.split(':')[0] };
        if (activeMove.scope === 'root') activeMove.scope = undefined;
        e.dataTransfer.setData(objectDragType, JSON.stringify({ siteId: context.siteId, id }));
        e.dataTransfer.effectAllowed = 'move';
      }}
    >
      ⠿
    </button>
  );
}
const basicFactories = {
  Box: newMagicBox,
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
  canvas,
  panels,
}: {
  canvas: React.RefObject<HTMLDivElement | null>;
  panels: string;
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
          Box: 'layout',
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
  const [floating, setFloating] = useState({
    right: 20,
    bottom: 20,
    width: 340,
    height: 400,
    visible: false,
  });
  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const place = () => {
      const r = node.getBoundingClientRect();
      const docks = [
        ...(node
          .closest('.design-workspace')
          ?.querySelectorAll<HTMLElement>('.design-library,.design-inspector') || []),
      ].map((dock) => dock.getBoundingClientRect());
      const { left, top, right, bottom } = uncoveredCanvas(r, docks);
      const next = {
        right: Math.max(8, innerWidth - right + 16),
        bottom: Math.max(8, innerHeight - bottom + 16),
        visible: right - left >= 64 && bottom - top >= 64,
        width: Math.max(160, right - left - 24),
        height: Math.max(140, bottom - top - 80),
      };
      setFloating((before) =>
        Object.keys(next).every(
          (key) => before[key as keyof typeof next] === next[key as keyof typeof next],
        )
          ? before
          : next,
      );
    };
    // Transforms do not notify ResizeObserver. Follow the short dock animation too,
    // so the insertion control never sits over an entering or departing panel.
    const until = performance.now() + 250;
    let animation = 0;
    const follow = () => {
      place();
      if (performance.now() < until) animation = requestAnimationFrame(follow);
    };
    animation = requestAnimationFrame(follow);
    const observer = new ResizeObserver(place);
    observer.observe(node);
    window.addEventListener('resize', place);
    place();
    return () => {
      cancelAnimationFrame(animation);
      observer.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [canvas, panels]);
  return (
    <div
      ref={ribbon}
      className="object-ribbon"
      role="toolbar"
      aria-label="Insert and format objects"
    >
      <button
        className="object-dock-trigger"
        style={{
          right: floating.right,
          bottom: floating.bottom,
          visibility: floating.visible ? 'visible' : 'hidden',
        }}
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
          style={{
            right: floating.right,
            bottom: floating.bottom + 60,
            width: Math.min(340, floating.width),
            maxHeight: floating.height,
          }}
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
              Select a section to work inside it. Drag to its children’s edges to share space. A Box
              becomes what you put into it.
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
                      activeMove = undefined;
                      pageDrag = false;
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
                            Box: '◇',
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
                      'navigation',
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
                        activeMove = undefined;
                        pageDrag = false;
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
  const get = useGetPuck();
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
      clearCanvasDrop(marked);
      marked = null;
    }
    function target(e: DragEvent) {
      const api = get();
      const scope = activeMove ? activeMove.scope : api.selectedItem?.props.id;
      const found = canvasDropTarget(
        doc,
        e.clientX,
        e.clientY,
        scope,
        (id) => api.getSelectorForId(id)?.zone?.split(':')[0],
        pageDrag ? 'page' : undefined,
      );
      clear();
      if (found && activeMove?.id === found.target.id) return;
      if (found) {
        marked = found.element;
        markCanvasDrop(marked, found.target);
      }
      return found?.target;
    }
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes(objectDragType)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      e.dataTransfer.dropEffect = e.dataTransfer.effectAllowed === 'move' ? 'move' : 'copy';
      if (!target(e)) e.dataTransfer.dropEffect = 'none';
    };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes(objectDragType)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const location = target(e);
      clear();
      if (!location) return;
      try {
        const value = JSON.parse(e.dataTransfer.getData(objectDragType));
        if (value.siteId === siteId) current.current(value.block, value.id, location);
      } catch {}
    };
    const end = () => {
      clear();
      activeMove = undefined;
      pageDrag = false;
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) clear();
    };
    const outerDocument = doc.defaultView?.frameElement?.ownerDocument;
    outerDocument?.addEventListener('dragend', end, true);
    doc.addEventListener('dragover', over, true);
    doc.addEventListener('drop', drop, true);
    doc.addEventListener('dragleave', leave, true);
    doc.addEventListener('dragend', end, true);
    return () => {
      clear();
      outerDocument?.removeEventListener('dragend', end, true);
      doc.removeEventListener('dragover', over, true);
      doc.removeEventListener('drop', drop, true);
      doc.removeEventListener('dragleave', leave, true);
      doc.removeEventListener('dragend', end, true);
    };
  }, [host, siteId, get]);
}

/** A press starts a move only after crossing the drag threshold. Clicks keep their normal caret behavior. */
export function useScopedMove(
  host: React.RefObject<HTMLDivElement | null>,
  commit: (block: SiteBlock | undefined, id: string | undefined, target: InsertTarget) => void,
) {
  const get = useGetPuck();
  const action = useRef(commit);
  action.current = commit;
  const suppress = useRef(false);
  const cancel = useRef<() => void>(() => {});
  useEffect(() => () => cancel.current(), []);
  return {
    consumeClick() {
      if (!suppress.current) return false;
      suppress.current = false;
      return true;
    },
    start(e: PointerEvent) {
      if (e.button !== 0) return;
      cancel.current();
      const api = get(),
        doc = host.current?.ownerDocument,
        target = e.target as HTMLElement;
      if (
        !doc ||
        target.closest(
          'input,textarea,[contenteditable=true],.object-resize-handle,[data-resize-handle]',
        )
      )
        return;
      const raw = target.closest('[data-canvas-component]')?.getAttribute('data-canvas-component');
      if (!raw) return;
      const id = nextCanvasSelection(
        raw,
        api.selectedItem?.props.id,
        (key) => api.getSelectorForId(key)?.zone?.split(':')[0],
      );
      if (!id) return;
      const parent = api.getSelectorForId(id)?.zone?.split(':')[0];
      // nextCanvasSelection already limits which object can be reached in one click.
      // Its parent is the move scope, including a selectable sibling of the current item.
      const scope = parent === 'root' ? undefined : parent;
      const origin = doc.querySelector<HTMLElement>(
        '.canvas-module[data-canvas-component="' + CSS.escape(id) + '"]',
      );
      const touch = e.pointerType === 'touch';
      let armed = !touch || !!target.closest('.selection-drag-border');
      const hold =
        touch && !armed
          ? setTimeout(() => {
              armed = true;
            }, 300)
          : undefined;
      const preventPan = (event: TouchEvent) => {
        if (armed) event.preventDefault();
      };
      const preventContext = (event: Event) => {
        if (touch && armed) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      };
      let dragging = false,
        marked: HTMLElement | undefined,
        location: InsertTarget | undefined,
        ghost: HTMLElement | undefined;
      const clean = () => {
        clearTimeout(hold);
        doc.removeEventListener('touchmove', preventPan, true);
        doc.removeEventListener('contextmenu', preventContext, true);
        doc.removeEventListener('pointermove', move, true);
        doc.removeEventListener('pointerup', up, true);
        doc.removeEventListener('pointercancel', abort, true);
        doc.removeEventListener('keydown', key, true);
        doc.defaultView?.removeEventListener('blur', abort);
        clearCanvasDrop(marked);
        ghost?.remove();
        origin?.removeAttribute('data-canvas-moving');
        if (target.hasPointerCapture(e.pointerId)) target.releasePointerCapture(e.pointerId);
      };
      const abort = () => {
        if (dragging) suppress.current = true;
        clean();
        setTimeout(() => {
          suppress.current = false;
        }, 0);
      };
      const key = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          abort();
        }
      };
      const move = (event: PointerEvent) => {
        if (event.pointerId !== e.pointerId) return;
        if (!armed) {
          if (Math.hypot(event.clientX - e.clientX, event.clientY - e.clientY) > 8) clean();
          return;
        }
        if (!dragging && Math.hypot(event.clientX - e.clientX, event.clientY - e.clientY) < 6)
          return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!dragging) {
          dragging = true;
          target.setPointerCapture(e.pointerId);
          suppress.current = true;
          origin?.setAttribute('data-canvas-moving', 'true');
          ghost = doc.createElement('div');
          ghost.className = 'canvas-move-ghost';
          ghost.textContent = get().getItemById(id)?.props.title || 'Move object';
          doc.body.appendChild(ghost);
        }
        if (ghost) {
          ghost.style.left = event.clientX + 12 + 'px';
          ghost.style.top = event.clientY + 12 + 'px';
        }
        clearCanvasDrop(marked);
        const found = canvasDropTarget(
          doc,
          event.clientX,
          event.clientY,
          scope,
          (key) => get().getSelectorForId(key)?.zone?.split(':')[0],
        );
        location = found?.target.id === id ? undefined : found?.target;
        marked = found?.element;
        if (marked && location) markCanvasDrop(marked, location);
      };
      const up = (event: PointerEvent) => {
        if (event.pointerId !== e.pointerId) return;
        clean();
        if (dragging) {
          event.preventDefault();
          event.stopImmediatePropagation();
          if (location) action.current(undefined, id, location);
          setTimeout(() => {
            suppress.current = false;
          }, 0);
        }
      };
      cancel.current = clean;
      if (touch) {
        doc.addEventListener('touchmove', preventPan, { capture: true, passive: false });
        doc.addEventListener('contextmenu', preventContext, true);
      }
      doc.addEventListener('pointermove', move, true);
      doc.addEventListener('pointerup', up, true);
      doc.addEventListener('pointercancel', abort, true);
      doc.addEventListener('keydown', key, true);
      doc.defaultView?.addEventListener('blur', abort);
    },
  };
}

export function PageReferenceMenu({
  site,
  onInsert,
}: {
  site: SiteDefinition;
  onInsert: (block: SiteBlock, target: InsertTarget) => void;
}) {
  const api = useGetPuck();
  return (
    <details className="canvas-page-links">
      <summary>Link a page</summary>
      <div role="group" aria-label="Pages to embed or link">
        <p>Drag a page into a box to embed it, or onto text or an image to link it.</p>
        {site.pages.map((page) => (
          <button
            key={page.id}
            draggable
            onDragEnd={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}
            onDragStart={(e) => {
              activeMove = undefined;
              pageDrag = true;
              e.dataTransfer.setData(
                objectDragType,
                JSON.stringify({ siteId: site.id, block: pageView(page), pageReference: true }),
              );
              e.dataTransfer.effectAllowed = 'copy';
            }}
            onClick={() =>
              onInsert(
                pageView(page),
                insertionPoint(
                  api().selectedItem
                    ? { ...api().selectedItem!.props, kind: libraryKind(api().selectedItem!.type) }
                    : undefined,
                ),
              )
            }
          >
            {page.title}
          </button>
        ))}
      </div>
    </details>
  );
}

export function CanvasScopeTrail({ onSelect }: { onSelect: (id?: string) => void }) {
  const api = usePuck();
  const path: { id: string; title: string }[] = [];
  let id = api.selectedItem?.props.id as string | undefined;
  while (id && id !== 'root' && !path.some((p) => p.id === id)) {
    const item = api.getItemById(id);
    if (!item) break;
    path.unshift({
      id,
      title:
        item.props.title ||
        (item.type === 'markdown' ? 'Text' : item.type === 'layout' ? 'Section' : 'Object'),
    });
    id = api.getSelectorForId(id)?.zone?.split(':')[0];
  }
  return (
    <nav className="canvas-scope-trail" aria-label="Insertion scope">
      <button
        type="button"
        aria-current={!path.length ? 'location' : undefined}
        onClick={() => onSelect()}
      >
        Page
      </button>
      {path.map((part, index) => (
        <button
          type="button"
          key={part.id}
          aria-label={part.title}
          title={'Work inside ' + part.title}
          aria-current={index === path.length - 1 ? 'location' : undefined}
          onClick={() => onSelect(part.id)}
        >
          {part.title}
        </button>
      ))}
    </nav>
  );
}
