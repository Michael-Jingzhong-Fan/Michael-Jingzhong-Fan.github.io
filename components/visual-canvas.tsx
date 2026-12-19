'use client';
import { componentHeader } from '@/lib/component-header';
import './visual-canvas.css';
import { PageGroupFrame } from './page-group-frame';
import {
  editablePageGroups,
  pageGroupInfo,
  refreshPageGroup,
  isPageDock,
  canDockGroup,
} from '@/lib/page-groups';
import { beginWrappedMove } from './text-flow-frame';
import { BoxWritingOverlay } from './canvas-box-writer';
import { CanvasIntentProvider, useCanvasIntent, CanvasObjectCommitContext } from './canvas-intent';
import { CanvasResizeContext, CanvasResizeControls, useCanvasObjectSize } from './canvas-resize';
import { objectStyle, objectSizing } from '@/lib/object-sizing';
import { ObjectBox } from './object-box';
import {
  CanvasInsertContext,
  ObjectRibbon,
  useObjectDrop,
  useScopedMove,
  startObjectDrag,
  PageReferenceMenu,
  CanvasScopeTrail,
} from './canvas-insertion';
import { isTextObject, textField } from '@/lib/text-object';
import { useEditHistory } from './use-edit-history';
import {
  acceptsObject,
  fittedColumns,
  removeObject,
  insertionPoint,
  placeObject,
  type ObjectPatch,
  type InsertTarget,
} from '@/lib/section-layout';
import { EditorStageNav } from './editor-stage-nav';
import { ApplicationTemplateAction } from './application-template-action';
import { applicationExamples } from '@/lib/application-examples';
import { LayoutPresetCard } from './layout-picker';
import { EditorCommandBar } from './editor-command-bar';
import { canReplaceCanvasMedia, placeCanvasMedia } from '@/lib/canvas-media';
import { composeContent, canCompose, hasContentSlot } from '@/lib/content-composition';
import { ComposedSection } from './composed-section';
import { internalPageTarget } from '@/lib/page-links';
import { PageLinkPreview } from './page-link-preview';
import { PagePresentationEditor } from './page-presentation-editor';
import { nextCanvasSelection, selectionRoots } from '@/lib/editor-selection';
import { layoutBackground, layerForInsertion } from '@/lib/editor-layers';
import {
  ArrowLeft,
  ExternalLink,
  MoreHorizontal,
  Settings2,
  Monitor,
  Tablet,
  Smartphone,
  PanelRight,
} from 'lucide-react';
import { NavigationLinksEditor } from './navigation-links-editor';
import { componentPropertyFields, type PropertyScope } from '@/lib/editor-properties';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useId,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from 'react';
import {
  Puck,
  DropZone,
  useGetPuck,
  registerOverlayPortal,
  usePuck,
  type Config,
  type Plugin,
  type Slot,
} from '@puckeditor/core';
import '@puckeditor/core/no-external.css';
import { DocumentsLink } from './documents-link';
import { StudioFrame } from './studio-elements';
import { StudioSurface, StudioBinding, useStudioTheme } from './studio-interface';
import { studioInterfaceId } from '@/lib/studio-interface';
import studioKernel from '@/lib/studio-kernel.json';
import { DocumentTitle } from './document-title';
import {
  CanvasInlineField,
  InlineRequestContext,
  InlineEditingContext,
  CanvasSelectionContext,
  CanvasFieldTargetContext,
  type CanvasFieldTarget,
} from './canvas-inline-field';
import { SiteFrame } from './site-frame';
import { SiteLinkPicker } from './site-link-picker';
import { useUnsavedChanges } from './workspace-context';
import { PageSurface } from './page-surface';
import {
  siteChrome,
  siteBase,
  blockSchema,
  newBlock,
  type SiteBlock,
  type SiteDefinition,
  type PageFrame,
} from '@/lib/site-builder';
import { navigationStyles, type ModuleSettings, type DockEdge } from '@/lib/site-modules';
import {
  capturePagePreset,
  addressableBlocks,
  contentsOutline,
  layoutPresets,
  libraryForSite,
  libraryKind,
  freshBlocks,
  dockCategories,
  dockEdges,
  type LibraryItem,
} from '@/lib/page-design';
import {
  toCanvas,
  replaceCanvasBlocks,
  fromCanvas,
  canvasFrame,
  encodeCanvasBlocks,
  type CanvasData as Data,
} from '@/lib/visual-adapter';
import { siteSchema } from '@/lib/site-builder';
import { capabilities, capabilityKinds, canContain } from '@/lib/capabilities';
import {
  captureSnippet,
  expandSnippets,
  findSnippet,
  detachInstance,
  walkBlocks,
} from '@/lib/site-library';
import { blockClass } from '@/lib/site-presentation';
import type { Snippet } from '@/lib/site-builder';
import { download } from '@/lib/api';
import { SitePrimitive } from './site-primitives';
import { ModuleSettingsEditor, ModuleImagePicker } from './module-settings';
import {
  readBuilderClipboard,
  rememberBuilderClipboard,
  clearBuilderClipboard,
  writeBuilderClipboard,
} from '@/lib/builder-clipboard';
import {
  textTarget,
  selectedText,
  insertNativeText,
  modifierKey,
  historyKey,
  focusOutsideMenu,
  nativeUndoTarget,
  breakTextGroup,
} from '@/lib/editor-shortcuts';
import { pendingEditorWork, embeddedWork } from '@/lib/embedded-work';
import { useBuilderPaste } from './use-builder-paste';
import { KeyboardHelp } from './keyboard-help';
import { useDismissibleMenus } from './use-dismissible-menus';
import {
  CanvasMediaContext,
  CanvasMediaPicker,
  useCanvasMedia,
  type MediaCommit,
} from './use-canvas-media';
type Props = Omit<SiteBlock, 'kind' | 'children' | 'id'> & { children: Slot };
type Components = Record<string, Props>;
type DesignConfig = Config<{ components: Components; root: Root }>;
type Root = {
  editingPageId?: string;
  metadataPageId?: string;
  pagePresentation?: SiteDefinition['pages'][number]['presentation'];
  siteName?: string;
  siteDescription?: string;
  siteLogoUrl?: string | null;
  siteFooter?: string;
  top: Slot;
  left: Slot;
  right: Slot;
  bottom: Slot;
  navigationStyle: PageFrame['navigationStyle'];
  composition: PageFrame['composition'];
  footerStyle?: PageFrame['footerStyle'];
  navigation?: PageFrame['navigation'];
  pageName?: string;
  pageDescription?: string;
};
function showLanding(viewport: HTMLElement | null, id: string, reveal = false) {
  const doc = viewport?.querySelector('iframe')?.contentDocument;
  const el = doc?.querySelector<HTMLElement>(
    `.canvas-module[data-canvas-component="${CSS.escape(id)}"]`,
  );
  if (!el) return;
  if (reveal) el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.setAttribute('data-just-inserted', '');
  setTimeout(() => el.removeAttribute('data-just-inserted'), 420);
}
export type CanvasFileActions = (state: {
  dirty: boolean;
  busy: boolean;
  onAppearance?: () => void;
}) => ReactNode;
export type SelectionIntent =
  | { field: 'title' | 'text'; caret?: number; chrome?: never; property?: never }
  | { chrome: 'header' | 'footer'; field?: never; property?: never }
  | { property: 'imageUrl'; field?: never; chrome?: never };
export type CanvasResult = {
  blocks: SiteBlock[];
  frame: PageFrame;
  selectedId?: string;
  selectedIntent?: SelectionIntent;
  pageInfo?: { id: string; title: string; description: string };
  siteInfo?: Pick<SiteDefinition, 'name' | 'description' | 'logoUrl' | 'footer'>;
  presentation?: SiteDefinition['pages'][number]['presentation'];
  preset?: SiteDefinition['templates'][number];
  snippet?: Snippet;
};
type MenuState = { id: string; x: number; y: number };
const MenuContext = createContext({
  open: (_menu: MenuState) => {
    void _menu;
  },
  close: () => {},
});
const CanvasViewContext = createContext<{
  structure: boolean;
  editable: boolean;

  contentOnly: boolean;
  setStructure: (value: boolean) => void;
  navigationIntent: boolean;
  setNavigationIntent: (value: boolean) => void;
  propertyScope: PropertyScope;
  setPropertyScope: (value: PropertyScope) => void;
  multi: string[];
  setMulti: (ids: string[]) => void;
  promoted: string;
  setPromoted: (id: string) => void;
}>({
  structure: false,
  editable: true,

  contentOnly: false,
  setStructure: () => {},
  navigationIntent: false,
  setNavigationIntent: () => {},
  propertyScope: 'content',
  setPropertyScope: () => {},
  multi: [],
  setMulti: () => {},
  promoted: '',
  setPromoted: () => {},
});
const ContentsContext = createContext<{ id: string; title: string }[]>([]);
type CanvasDocumentHistory = {
  canUndo: boolean;
  canRedo: boolean;
  restore: (direction: 'undo' | 'redo', apply: (data: Data) => void) => void;
};
type CanvasEditorEvent = KeyboardEvent | ClipboardEvent;
const CanvasEventsContext = createContext<{
  current: ((event: CanvasEditorEvent) => void) | null;
}>({
  current: null,
});
function CanvasFrameEvents({
  children,
  site,
  inherited,
}: {
  children: ReactNode;
  site: SiteDefinition;
  inherited?: SiteBlock[];
}) {
  const getPuck = useGetPuck();
  const menu = useContext(MenuContext);
  const keyboard = useContext(CanvasEventsContext);
  const media = useContext(CanvasMediaContext);
  const mediaOver = useEffectEvent(media.over),
    mediaLeave = useEffectEvent(media.leave),
    mediaDrop = useEffectEvent(media.drop);
  useEffect(() => {
    const doc = frameRoot.current?.ownerDocument;
    if (!doc) return;
    const over = (e: DragEvent) => mediaOver(e),
      leave = (e: DragEvent) => mediaLeave(e),
      drop = (e: DragEvent) => mediaDrop(e);
    doc.addEventListener('dragover', over, true);
    doc.addEventListener('dragleave', leave, true);
    doc.addEventListener('drop', drop, true);
    return () => {
      doc.removeEventListener('dragover', over, true);
      doc.removeEventListener('dragleave', leave, true);
      doc.removeEventListener('drop', drop, true);
    };
  }, []);
  const frameRoot = useRef<HTMLDivElement>(null);
  const insertion = useContext(CanvasObjectCommitContext);
  const insertionIntent = useCanvasIntent();
  const { endWriter } = insertionIntent;
  const objectMenus = useContext(CanvasInsertContext);
  useObjectDrop(frameRoot, site.id, insertion);
  const moving = useScopedMove(frameRoot, insertion);
  const typedInput = useEffectEvent((event: Event) => {
    if (!textTarget(event.target)) return;
    const id = (event.target as HTMLElement)
      .closest('[data-canvas-component]')
      ?.getAttribute('data-canvas-component');
    if (id) {
      insertionIntent.resolve();
      insertionIntent.content.current(id);
    }
  });
  useEffect(() => {
    const doc = frameRoot.current?.ownerDocument;
    if (!doc) return;
    // A canvas click can leave focus on the iframe body, outside React's mounted tree.
    // Route that empty-surface selection before Puck's unscoped document shortcuts.
    const route = (event: Event) => {
      const nativeField = (event.target as HTMLElement).closest?.(
        '.canvas-inline-field [contenteditable="true"],.magic-box-writing',
      );
      if (event.type === 'keydown' && (event as KeyboardEvent).key === 'Escape' && nativeField) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const id = nativeField
          .closest('[data-canvas-component]')
          ?.getAttribute('data-canvas-component');
        (nativeField as HTMLElement).blur();
        doc.getSelection()?.removeAllRanges();
        if (nativeField.classList.contains('magic-box-writing')) endWriter();
        if (id) {
          const current = getPuck(),
            selector = current.getSelectorForId(id);
          if (selector)
            current.dispatch({
              type: 'setUi',
              ui: { itemSelector: selector },
              recordHistory: false,
            });
        }
        frameRoot.current?.focus({ preventScroll: true });
        return; // End writing without the underlying adapter also clearing object selection.
      }
      if (
        event.type === 'keydown' &&
        historyKey(event as KeyboardEvent) &&
        nativeUndoTarget(event.target)
      ) {
        event.stopImmediatePropagation();
        return;
      }

      // Rich text editors may consume copy/cut themselves. Invalidate stale structural copies
      // before their handlers run, including events from the iframe's separate document.
      if (
        (textTarget(event.target) || selectedText(event.target)) &&
        (event.type === 'copy' ||
          event.type === 'cut' ||
          (event.type === 'keydown' &&
            (modifierKey(event as KeyboardEvent, 'c') || modifierKey(event as KeyboardEvent, 'x'))))
      )
        clearBuilderClipboard();
      if (!textTarget(event.target) && !selectedText(event.target)) {
        keyboard.current?.(event as CanvasEditorEvent);
        const key = event as KeyboardEvent;
        const command =
          event.type !== 'keydown' ||
          historyKey(key) ||
          modifierKey(key, 'c') ||
          modifierKey(key, 'x') ||
          modifierKey(key, 'v') ||
          modifierKey(key, 'd') ||
          modifierKey(key, 's') ||
          ['Delete', 'Backspace', 'Escape'].includes(key.key);
        if (command) event.stopImmediatePropagation();
      }
    };
    const events = ['keydown', 'copy', 'cut', 'paste'];
    events.forEach((type) => doc.addEventListener(type, route, true));
    return () => events.forEach((type) => doc.removeEventListener(type, route, true));
  }, [keyboard, getPuck, endWriter]);
  const { contentOnly, navigationIntent, setNavigationIntent, multi, setMulti } =
    useContext(CanvasViewContext);
  const api = usePuck<DesignConfig>();
  const data = api.appState.data;
  const root = data.root.props;
  const outline = useMemo(() => {
    try {
      return contentsOutline(expandSnippets(site, [...(inherited || []), ...fromCanvas(data)]));
    } catch {
      return [];
    }
  }, [site, inherited, data]);
  const left = Array.isArray(root?.left) && root.left.length > 0;
  const right = Array.isArray(root?.right) && root.right.length > 0;
  const selectCanvas = useContext(CanvasSelectionContext);
  const resizeContext = useContext(CanvasResizeContext);
  const selectionPointer = useEffectEvent((event: PointerEvent) => {
    objectMenus.dismiss();
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest('[data-editor-chrome]')) return;
    if (
      textTarget(target) ||
      target.closest('.object-resize-handle,[data-resize-handle],.object-move-grip')
    )
      return;
    if (target.closest('[data-editor-action]') && !target.closest('.selection-drag-border')) return;
    const component = target.closest('[data-canvas-component], [data-puck-component]');
    const id =
      component?.getAttribute('data-canvas-component') ||
      component?.getAttribute('data-puck-component');
    if (!id) return;
    if (event.shiftKey) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const ids = multi.length
        ? multi
        : [getPuck().selectedItem?.props.id].filter((x): x is string => !!x);
      setMulti(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
      frameRoot.current?.ownerDocument.defaultView?.focus();
      frameRoot.current?.focus({ preventScroll: true });
      return;
    }
    if (multi.length) setMulti([]);
    const pending = pendingEditorWork();
    if (pending.busy || pending.dirty) {
      event.preventDefault();
      event.stopImmediatePropagation();
      selectCanvas(id);
      return;
    }
    const item = getPuck().getItemById(id);
    if (item && libraryKind(item.type) === 'navigation') return;
    const moveNode = id && target.closest<HTMLElement>('.canvas-module');
    if (
      moveNode &&
      (getPuck().selectedItem?.props.id === id || target.closest('.selection-drag-border')) &&
      beginWrappedMove(event, moveNode, (id, position) => resizeContext.move(id, position))
    )
      return;
    moving.start(event);
    // The browser must not focus a preview span (and let Puck preselect its leaf)
    // before our group selection handles the ensuing click. Native inputs keep their events.
    event.preventDefault();
    event.stopImmediatePropagation();
  });
  const selectionClick = useEffectEvent((event: MouseEvent) => {
    if (event.shiftKey && !textTarget(event.target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return; // Shift selection is resolved once on pointerdown.
    }
    if (moving.consumeClick()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const target = event.target as HTMLElement;
    if (target.closest('[data-editor-chrome]')) return;
    if (target.closest('.layout-selection-hint')) {
      const id = target.closest('[data-canvas-component]')?.getAttribute('data-canvas-component');
      if (id) {
        event.preventDefault();
        event.stopImmediatePropagation();
        selectCanvas(id, { direct: true, promote: true });
      }
      return;
    }
    if (textTarget(target) || target.closest('[data-editor-action], [data-inline-field]')) return;
    const component = target.closest('[data-canvas-component], [data-puck-component]');
    const id =
      component?.getAttribute('data-canvas-component') ||
      component?.getAttribute('data-puck-component');
    if (!id) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    selectCanvas(id, target.closest('img, .hero-art') ? { property: 'imageUrl' } : undefined);
  });
  const hovered = useRef<HTMLElement | null>(null);
  const pointerTarget = useRef<Element | null>(null);
  const updateHover = useEffectEvent((target: Element | null) => {
    pointerTarget.current = target;
    const current = getPuck();
    const item = target?.closest('[data-canvas-component]');
    const raw = item?.getAttribute('data-canvas-component');
    const id =
      raw &&
      !current.appState.ui.isDragging &&
      !insertionIntent.pending.current &&
      !frameRoot.current?.ownerDocument.querySelector('.canvas-move-ghost') &&
      !target?.closest('[data-editor-action],input,textarea,[contenteditable=true]')
        ? nextCanvasSelection(
            raw,
            current.selectedItem?.props.id,
            (id) => current.getSelectorForId(id)?.zone?.split(':')[0],
          )
        : undefined;
    const next = id
      ? frameRoot.current?.ownerDocument.querySelector<HTMLElement>(
          '[data-canvas-component="' + CSS.escape(id) + '"]',
        ) || null
      : null;
    if (hovered.current === next) return;
    hovered.current?.removeAttribute('data-canvas-hover');
    hovered.current = next;
    next?.setAttribute('data-canvas-hover', 'true');
  });
  useEffect(() => {
    updateHover(pointerTarget.current);
  }, [api.selectedItem?.props.id, api.appState.ui.isDragging]);
  useEffect(() => {
    const doc = frameRoot.current?.ownerDocument;
    if (!doc) return;
    const pointer = (e: PointerEvent) => selectionPointer(e),
      click = (e: MouseEvent) => selectionClick(e),
      hover = (e: PointerEvent) =>
        updateHover((e.target as Element)?.closest ? (e.target as Element) : null),
      leave = (event: PointerEvent) => {
        if (!event.relatedTarget || (event.relatedTarget as Node).ownerDocument !== doc)
          updateHover(null);
      };
    const touchStart = (event: TouchEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest('[data-canvas-component]') && !textTarget(target))
        event.stopImmediatePropagation();
    };
    const input = (event: Event) => typedInput(event);
    doc.addEventListener('input', input, true);
    doc.addEventListener('touchstart', touchStart, { capture: true, passive: true });
    doc.addEventListener('pointermove', hover, true);
    doc.addEventListener('pointerleave', leave, true);
    doc.addEventListener('pointerdown', pointer, true);
    doc.addEventListener('click', click, true);
    return () => {
      hovered.current?.removeAttribute('data-canvas-hover');
      doc.removeEventListener('input', input, true);
      doc.removeEventListener('touchstart', touchStart, true);
      doc.removeEventListener('pointermove', hover, true);
      doc.removeEventListener('pointerleave', leave, true);
      doc.removeEventListener('pointerdown', pointer, true);
      doc.removeEventListener('click', click, true);
    };
  }, []);
  return (
    <ContentsContext.Provider value={outline}>
      <div
        ref={frameRoot}
        onKeyDown={(event) => {
          if (!textTarget(event.target)) return;
          // Native and embedded text editors own their keys, including keys they already handled.
          // React portals can share the document with Puck's independent native listeners.
          event.stopPropagation();
          event.nativeEvent.stopImmediatePropagation();
          if (!event.defaultPrevented && modifierKey(event.nativeEvent, 's'))
            keyboard.current?.(event.nativeEvent);
        }}
        onPointerDownCapture={(event) => {
          const id = (event.target as HTMLElement)
            .closest('[data-canvas-component]')
            ?.getAttribute('data-canvas-component');
          if (id) {
            const pending = pendingEditorWork();
            if (pending.busy || pending.dirty) {
              event.preventDefault();
              event.stopPropagation();
              selectCanvas(id); // The shared guard explains why the current properties stay open.
              return;
            }
            setNavigationIntent(getPuck().getItemById(id)?.type === 'navigation');
          }
        }}
        tabIndex={-1}
        data-provisional={!!insertionIntent.provisional || undefined}
        className={`canvas-page ${(navigationIntent || (!!api.selectedItem && libraryKind(api.selectedItem.type) === 'navigation')) && api.appState.ui.isDragging ? 'navigation-drag-active' : ''} ${contentOnly ? 'content-page' : ''} ${left ? '' : 'empty-edge-left'} ${right ? '' : 'empty-edge-right'} ${root?.top?.length ? '' : 'empty-edge-top'} ${root?.bottom?.length ? '' : 'empty-edge-bottom'}`}
        style={
          {
            '--surface-left-size': left ? '220px' : '42px',
            '--surface-right-size': right ? '220px' : '42px',
          } as CSSProperties
        }
        onClickCapture={(e) => {
          if (e.shiftKey) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          const target = e.target as HTMLElement;
          if (target.closest('[data-editor-action], [data-editor-chrome]')) return;
          if (!textTarget(target) && !target.closest('[data-inline-field]')) {
            const id = target
              .closest('[data-canvas-component]')
              ?.getAttribute('data-canvas-component');
            if (id) {
              e.preventDefault();
              e.stopPropagation();
              selectCanvas(id);
              return;
            }
          }
          const link = (e.target as HTMLElement).closest('a');
          if (link && !link.hasAttribute('data-editor-link')) e.preventDefault();
        }}
        onContextMenuCapture={(e) => {
          if ((e.target as HTMLElement).closest('[data-editor-chrome]')) return;
          const component = (e.target as HTMLElement).closest(
            '[data-canvas-component], [data-puck-component]',
          );
          const id =
            component?.getAttribute('data-canvas-component') ||
            component?.getAttribute('data-puck-component');
          if (!id) return;
          e.preventDefault();
          e.stopPropagation();
          const frame = e.currentTarget.ownerDocument.defaultView
            ?.frameElement as HTMLIFrameElement | null;
          const bounds = frame?.getBoundingClientRect();
          const scale = bounds && frame ? bounds.width / frame.offsetWidth : 1;
          menu.open({
            id:
              nextCanvasSelection(
                id,
                getPuck().selectedItem?.props.id,
                (item) => getPuck().getSelectorForId(item)?.zone?.split(':')[0],
              ) || id,
            x: (bounds?.left || 0) + e.clientX * scale,
            y: (bounds?.top || 0) + e.clientY * scale,
          });
        }}
      >
        {children}
        <BoxWritingOverlay host={frameRoot} />
      </div>
    </ContentsContext.Provider>
  );
}
function ContextOverlay({ children, componentId }: { children: ReactNode; componentId: string }) {
  const menu = useContext(MenuContext);
  const { contentOnly } = useContext(CanvasViewContext);
  const api = usePuck<DesignConfig>();
  const item = api.getItemById(componentId);
  const background =
    contentOnly &&
    item &&
    api.selectedItem?.props.id !== componentId &&
    layoutBackground(
      { kind: libraryKind(item.type), settings: item.props.settings },
      api.getSelectorForId(componentId)?.zone?.split(':')[0],
    );
  function open(e: React.MouseEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    const frame = e.currentTarget.ownerDocument.defaultView
      ?.frameElement as HTMLIFrameElement | null;
    const bounds = frame?.getBoundingClientRect();
    const scale = bounds && frame ? bounds.width / frame.offsetWidth : 1;
    menu.open({
      id:
        nextCanvasSelection(
          componentId,
          api.selectedItem?.props.id,
          (item) => api.getSelectorForId(item)?.zone?.split(':')[0],
        ) || componentId,
      x: (bounds?.left || 0) + e.clientX * scale,
      y: (bounds?.top || 0) + e.clientY * scale,
    });
  }
  return (
    <div
      className="canvas-component-overlay"
      data-layout-background={!!background}
      data-canvas-component={componentId}
      onContextMenu={open}
    >
      {children}
    </div>
  );
}

/** Attach Puck's supported handle to the real selection border, which moves with its content. */
function CanvasActionBar({
  dragHandleRef,
}: {
  label?: string;
  dragHandleRef?: (element: Element | null) => void;
}) {
  const marker = useRef<HTMLSpanElement>(null);
  const selectedId = usePuck<DesignConfig>().selectedItem?.props.id;
  useEffect(() => {
    const overlay = marker.current?.closest('[data-puck-overlay]');
    const id = overlay
      ?.querySelector('[data-canvas-component]')
      ?.getAttribute('data-canvas-component');
    if (!dragHandleRef || !overlay || !id || id !== selectedId) return;
    let bound: Element | null = null;
    const bind = () => {
      const next = overlay.ownerDocument.querySelector(
        `.canvas-module[data-canvas-component="${CSS.escape(id)}"] > .selection-drag-border`,
      );
      if (next !== bound) {
        bound = next;
        dragHandleRef(next);
      }
    };
    bind();
    const observer = new MutationObserver(bind);
    observer.observe(overlay.ownerDocument.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      dragHandleRef(null);
    };
  }, [selectedId, dragHandleRef]);
  return <span ref={marker} data-canvas-action-marker hidden />;
}
function ModuleContent({
  block,
  children,
  site,
  navigation,
}: {
  block: SiteBlock;
  children?: ReactNode;
  site: SiteDefinition;
  navigation: SiteDefinition['navigation'];
}) {
  const outline = useContext(ContentsContext);
  const resolveField = useContext(CanvasFieldTargetContext);
  const { structure, editable } = useContext(CanvasViewContext);
  if (structure)
    return (
      <section
        className={`canvas-wireframe wireframe-${block.kind} ${block.kind === 'layout' ? `module-layout module-columns-${block.settings.columns || 2} gap-${block.settings.gap || 'medium'} ratio-${block.settings.ratio || 'even'}` : ''}`}
        data-structure-component={block.kind}
      >
        <strong>
          {block.kind === 'interface-part'
            ? block.title ||
              (block.settings.interfacePart && studioKernel.parts[block.settings.interfacePart]) ||
              'Choose a workspace panel'
            : block.kind === 'interface-frame'
              ? block.title || 'Workspace frame'
              : capabilities[block.kind].name}
        </strong>
        {hasContentSlot(block) ? (
          children
        ) : (
          <span className="wireframe-lines" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        )}
      </section>
    );
  if (block.kind === 'instance') {
    const version = findSnippet(site, block);
    const canEdit = resolveField(block.id, 'title')?.id === block.id;
    const fields: CanvasFieldTarget = (id, field) => {
      const input =
        canEdit &&
        version?.inputs.find(
          (input) =>
            input.property === field &&
            id ===
              (input.targetId === version.root.id ? block.id : `${block.id}::${input.targetId}`),
        );
      return input ? { id: block.id, input: input.id } : null;
    };
    let expanded: SiteBlock[];
    try {
      expanded = expandSnippets(site, [block]);
    } catch {
      expanded = [];
    }
    return expanded.length ? (
      <div className="linked-component-preview">
        <small>
          ⟲ {site.snippets.find((s) => s.id === block.settings.snippetId)?.name} · v
          {block.settings.snippetVersion}
        </small>
        <InheritedContent
          blocks={expanded.map((b) => ({ ...b, settings: { ...b.settings, sizing: undefined } }))}
          site={site}
          navigation={navigation}
          fields={fields}
        />
      </div>
    ) : (
      <p>Choose a linked component in Configure.</p>
    );
  }
  if (block.kind === 'toggle')
    return (
      <details className="container structured-toggle" open>
        <summary>
          <CanvasInlineField id={block.id} field="title" value={block.title}>
            {block.title}
          </CanvasInlineField>
        </summary>
        {children}
      </details>
    );
  if (['split-pane', 'window', 'desktop'].includes(block.kind))
    return (
      <section className="panel canvas-window-group">
        <h2 aria-label={block.title}>
          <CanvasInlineField id={block.id} field="title" value={block.title}>
            {block.title}
          </CanvasInlineField>
        </h2>
        <small>Place components inside. Resize and move panels in the saved preview.</small>
        {children}
      </section>
    );
  if (block.kind === 'tabs')
    return (
      <section className="container structured-tabs canvas-tabs">
        <h2 aria-label={block.title}>
          <CanvasInlineField id={block.id} field="title" value={block.title}>
            {block.title}
          </CanvasInlineField>
        </h2>
        <small>
          Each child is a tab. All views are shown while designing; switch tabs in the saved
          preview.
        </small>
        {children}
      </section>
    );
  if (block.kind === 'interface-frame')
    return (
      <StudioFrame block={block} editing>
        {children}
      </StudioFrame>
    );
  if (block.kind === 'layout')
    return (
      <PageGroupFrame
        block={block}
        editing
        className={`module-layout module-columns-${block.settings.columns || 2} gap-${block.settings.gap || 'medium'} ratio-${block.settings.ratio || 'even'} module-width-${block.settings.width || 'wide'}`}
      >
        {children}
      </PageGroupFrame>
    );
  if (block.kind === 'feature' || block.kind === 'collection')
    return (
      <section className="panel canvas-application">
        <span className="eyebrow">LIVE APPLICATION</span>
        <h2>
          {block.kind === 'feature'
            ? block.feature
            : site.collections.find((c) => c.id === block.collectionId)?.name ||
              'Choose a content section'}
        </h2>
        <p>Runs fully in the saved private preview. Configure its source after placing it.</p>
      </section>
    );
  if (block.settings.composedContent)
    return (
      <ComposedSection block={block} name={site.name} base={siteBase(site.id, true)}>
        {children}
      </ComposedSection>
    );
  if (
    block.kind === 'page-embed' ||
    (['links', 'button'].includes(block.kind) && (block.settings.linkPreview || 'auto') === 'auto')
  )
    return <CanvasPagePresentation site={site} block={block} />;
  return (
    <SitePrimitive
      site={site}
      siteId={site.id}
      block={block}
      renderField={
        structure
          ? undefined
          : (field, value, display) => (
              <CanvasInlineField id={block.id} field={field} value={value} selectOnly={!editable}>
                {display}
              </CanvasInlineField>
            )
      }
      name={site.name}
      base={siteBase(site.id, true)}
      navigation={navigation}
      editing
      pages={site.pages}
      outline={outline}
    />
  );
}
function CanvasPagePresentation({ site, block }: { site: SiteDefinition; block: SiteBlock }) {
  const data = usePuck<DesignConfig>().appState.data;
  const draft = useMemo(() => {
    const id = data.root.props?.editingPageId;
    const metadataMatches = id === data.root.props?.metadataPageId;
    if (!id) return site;
    return {
      ...site,
      pages: site.pages.map((p) =>
        p.id === id
          ? {
              ...p,
              title: metadataMatches ? data.root.props?.pageName || p.title : p.title,
              description: metadataMatches
                ? (data.root.props?.pageDescription ?? p.description)
                : p.description,
              blocks: fromCanvas(data),
              ...(metadataMatches && 'pagePresentation' in (data.root.props || {})
                ? { presentation: data.root.props?.pagePresentation as typeof p.presentation }
                : {}),
            }
          : p,
      ),
    };
  }, [site, data]);
  if (block.kind !== 'page-embed' && !internalPageTarget(draft, block))
    return (
      <SitePrimitive
        block={block}
        site={draft}
        siteId={site.id}
        base={siteBase(site.id, true)}
        editing
      />
    );
  return (
    <PageLinkPreview
      block={block}
      site={draft}
      base={siteBase(site.id, true)}
      compact={block.kind !== 'page-embed'}
    />
  );
}
const defaultInsetSize = { width: 40 };
function CanvasModule({
  kind,
  children,
  site,
  navigation,
  ...props
}: {
  kind: SiteBlock['kind'];
  children: ReactNode;
  site: SiteDefinition;
  navigation: SiteDefinition['navigation'];
} & Omit<SiteBlock, 'kind' | 'children'>) {
  const selectCanvas = useContext(CanvasSelectionContext);
  const api = usePuck<DesignConfig>();
  const { contentOnly, structure, multi } = useContext(CanvasViewContext);
  const parent = api.getSelectorForId(props.id)?.zone?.split(':')[0];
  const background =
    contentOnly &&
    layoutBackground({ kind, settings: props.settings }, parent) &&
    api.selectedItem?.props.id !== props.id;
  const selected = api.selectedItem?.props.id === props.id || multi.includes(props.id);
  let resizePrimary = api.selectedItem?.props.id || multi[0];
  let above = resizePrimary && api.getSelectorForId(resizePrimary)?.zone?.split(':')[0];
  while (above && above !== 'root') {
    if (multi.includes(above)) resizePrimary = above;
    above = api.getSelectorForId(above)?.zone?.split(':')[0];
  }
  const insertionIntent = useCanvasIntent();
  const provisional = insertionIntent.provisional?.id === props.id;
  const writer = insertionIntent.writer;
  const beginWriter = insertionIntent.beginWriter;
  const mediaBox =
    !!props.settings.boxContent &&
    !!api
      .getItemById(props.id)
      ?.props.children?.some((c: Slot[number]) => ['image', 'video', 'audio'].includes(c.type));
  useEffect(() => {
    if (
      selected &&
      (props.settings.magicBox ||
        ['image', 'video', 'audio', 'page-embed'].includes(kind) ||
        mediaBox)
    )
      beginWriter(props.id, !!props.settings.magicBox);
  }, [
    selected,
    kind,
    props.id,
    props.settings.magicBox,
    props.imageUrl,
    props.settings.videoUrl,
    props.settings.audioUrl,
    beginWriter,
    mediaBox,
  ]);
  let writingExists = false;
  if (writer) {
    try {
      writingExists = (api.getSelectorForId(writer.textId)?.index ?? -1) >= 0;
    } catch {}
  }
  const writingHere = writer?.textId === props.id && !!props.settings.magicBox;
  const liveWriter = writer?.textId === props.id && !props.settings.magicBox;

  const element = useRef<HTMLDivElement>(null);
  const flowParent =
    parent && parent !== 'root' && api.getItemById(parent)?.props.settings?.textFlow;
  const sizing =
    objectSizing({ ...props, kind, children: [] }, site) ||
    (flowParent && props.settings.textWrap && props.settings.textWrap !== 'above'
      ? defaultInsetSize
      : undefined);
  useCanvasObjectSize(
    element,
    objectSizing({ ...props, kind, children: [] }, site),
    `${api.getSelectorForId(props.id)?.zone}:${api.getSelectorForId(props.id)?.index}:${api.appState.ui.isDragging}`,
  );
  useEffect(() => {
    const root = element.current;
    if (!root || !canReplaceCanvasMedia(kind, 'image')) return;
    const bindings = new Map<HTMLElement, () => void>();
    const bind = () => {
      for (const [node, dispose] of bindings)
        if (!root.contains(node)) {
          dispose();
          bindings.delete(node);
        }
      for (const node of root.querySelectorAll<HTMLElement>('.hero-art, img'))
        if (node.closest('.canvas-module') === root && !bindings.has(node))
          bindings.set(node, registerOverlayPortal(node, { disableDrag: true }) || (() => {}));
    };
    bind();
    const observer = new MutationObserver(bind);
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      for (const dispose of bindings.values()) dispose();
    };
  }, [kind, structure]);

  useEffect(() => {
    if (!contentOnly) return;
    const host = element.current?.parentElement;
    if (!host) return;
    // Puck disables its drag activator when movement is locked. That same node
    // remains the editable selection surface: do not announce all its content
    // as disabled. Dragging is still blocked by Puck's internal permission.
    const selectable = () => {
      if (host.getAttribute('aria-disabled') === 'true')
        host.setAttribute('aria-disabled', 'false');
    };
    const observer = new MutationObserver(selectable);
    observer.observe(host, { attributes: true, attributeFilter: ['aria-disabled'] });
    selectable();
    return () => observer.disconnect();
  }, [contentOnly]);
  const zone = api.getSelectorForId(props.id)?.zone;
  const edge = zone?.startsWith('root:') ? zone.slice(5) : '';
  const settings =
    kind === 'navigation' ||
    props.settings.navigationEdge !== undefined ||
    (kind === 'layout' && dockEdges.includes(edge as DockEdge))
      ? {
          ...props.settings,
          navigationEdge: dockEdges.includes(edge as DockEdge)
            ? (edge as DockEdge)
            : ('flow' as const),
        }
      : kind === 'layout'
        ? {
            ...props.settings,
            columns: fittedColumns(
              props.settings.columns,
              api.getItemById(props.id)?.props.children?.length || 0,
            ),
          }
        : props.settings;
  return (
    <div
      ref={element}
      className={'canvas-module ' + blockClass({ ...props, settings, kind, children: [] })}
      data-canvas-component={props.id}
      data-provisional-object={provisional || undefined}
      data-live-writer={liveWriter || undefined}
      data-section-id={props.id}
      data-multi-selected={multi.includes(props.id) || undefined}
      data-object-name={capabilities[kind].name}
      data-inferred-frame={
        props.settings.boxContent && api.getItemById(props.id)?.props.children?.length === 1
          ? ''
          : undefined
      }
      data-object-linked={props.settings.clickable ? '' : undefined}
      data-object-receiver={
        acceptsObject({ kind, settings }) ||
        canCompose({ kind, settings, title: props.title, text: props.text }) ||
        isTextObject({ kind, settings, title: props.title, text: props.text }) ||
        ['image', 'video', 'audio', 'page-embed'].includes(kind)
          ? ''
          : undefined
      }
      data-object-container={acceptsObject({ kind, settings }) ? '' : undefined}
      data-layout-background={background}
      aria-disabled={false}
      role={contentOnly ? 'group' : undefined}
      aria-label={contentOnly ? 'Select ' + (props.title || capabilities[kind].name) : undefined}
      tabIndex={contentOnly ? 0 : undefined}
      onKeyDown={(event) => {
        if (
          contentOnly &&
          event.target === event.currentTarget &&
          !textTarget(event.target) &&
          (event.key === 'Enter' || event.key === ' ')
        ) {
          event.preventDefault();
          event.stopPropagation();
          selectCanvas(props.id, { direct: true, promote: true });
        }
      }}
    >
      {resizePrimary === props.id &&
        !provisional &&
        !['navigation', 'interface-frame', 'interface-part'].includes(kind) && (
          <CanvasResizeControls id={props.id} kind={kind} size={sizing} element={element} />
        )}
      {selected &&
        !provisional &&
        api.getPermissions({ item: api.getItemById(props.id)! }).drag && (
          <div
            className="selection-drag-border"
            data-editor-action
            aria-label="Drag selected component"
            title="Drag the selection border to move"
            onClick={(event) => {
              event.stopPropagation();
              event.currentTarget.ownerDocument.getSelection()?.removeAllRanges();
            }}
          />
        )}
      {writingHere ? (
        <div data-box-writing-anchor style={{ minHeight: 64 }} />
      ) : (
        <ObjectBox block={{ settings: { ...settings, sizing } }}>
          <ModuleContent
            block={{
              ...props,
              settings,
              kind,
              children: fromCanvas({
                root: { props: {} },
                content: api.getItemById(props.id)?.props.children || [],
              }),
            }}
            site={site}
            navigation={navigation}
          >
            {children}
          </ModuleContent>
        </ObjectBox>
      )}
      {selected &&
        !writingHere &&
        ['image', 'video', 'audio', 'page-embed'].includes(kind) &&
        writer?.id === props.id &&
        writer.active &&
        !writingExists && <div data-box-writing-anchor style={{ minHeight: 64 }} />}
      {((kind === 'image' && !props.imageUrl) ||
        (kind === 'video' && !props.settings.videoUrl) ||
        (kind === 'audio' && !props.settings.audioUrl)) && (
        <CanvasMediaPicker id={props.id} kind={kind as 'image' | 'video' | 'audio'} />
      )}
    </div>
  );
}
function InheritedContent({
  blocks,
  site,
  navigation,
  fields = noInlineFields,
}: {
  blocks: SiteBlock[];
  site: SiteDefinition;
  navigation: SiteDefinition['navigation'];
  fields?: CanvasFieldTarget;
}) {
  return (
    <CanvasFieldTargetContext.Provider value={fields}>
      {blocks.map((original) => {
        const b = {
          ...original,
          settings: { ...original.settings, sizing: objectSizing(original, site) },
        };
        return (
          <div key={b.id} className={blockClass(b)} style={objectStyle(b)}>
            <ObjectBox block={b}>
              <ModuleContent block={b} site={site} navigation={navigation}>
                <div className="site-composition composition-nested">
                  <InheritedContent
                    blocks={b.children}
                    site={site}
                    navigation={navigation}
                    fields={fields}
                  />
                </div>
              </ModuleContent>
            </ObjectBox>
          </div>
        );
      })}
    </CanvasFieldTargetContext.Provider>
  );
}

type ComponentRenderProps = Parameters<DesignConfig['components'][string]['render']>[0];
type RootRenderProps = Parameters<NonNullable<NonNullable<DesignConfig['root']>['render']>>[0];
const CanvasRendererContext = createContext<{
  site: SiteDefinition;
  inherited?: SiteDefinition['templates'][number];
  navigation: SiteDefinition['navigation'];
  navigationTypes: string[];
  contentTypes: string[];
  mode: 'design' | 'content' | 'advanced';
} | null>(null);
// Config fields can change with the selected property tab. Render component identities must not:
// replacing a render function remounts native text inputs and loses their caret and typing history.
const canvasRenderers = Object.fromEntries(
  capabilityKinds.map((kind) => [
    kind,
    function CanvasComponent({ children: Children, ...props }: ComponentRenderProps) {
      const { site, navigation, contentTypes } = useContext(CanvasRendererContext)!;
      return (
        <CanvasModule {...props} kind={kind} site={site} navigation={navigation}>
          {canContain(kind) &&
            (!['hero', 'markdown', 'quote', 'callout'].includes(kind) ||
              props.settings.composedContent) && (
              <Children
                allow={contentTypes}
                collisionAxis="dynamic"
                className="site-composition composition-nested"
              />
            )}
        </CanvasModule>
      );
    },
  ]),
) as Record<SiteBlock['kind'], DesignConfig['components'][string]['render']>;
function CanvasRoot({
  top: Top,
  left: Left,
  right: Right,
  bottom: Bottom,
  navigationStyle,
  composition,
  footerStyle,
}: RootRenderProps) {
  const { site, inherited, navigation, navigationTypes, mode } = useContext(CanvasRendererContext)!;

  const effective = {
    ...site,
    navigation,
    theme: {
      ...site.theme,
      footerStyle:
        !footerStyle || footerStyle === 'inherit'
          ? inherited?.footerStyle && inherited.footerStyle !== 'inherit'
            ? inherited.footerStyle
            : site.theme.footerStyle
          : footerStyle,
      navigationStyle:
        navigationStyle === 'inherit'
          ? inherited?.navigationStyle && inherited.navigationStyle !== 'inherit'
            ? inherited.navigationStyle
            : site.theme.navigationStyle
          : navigationStyle,
    },
  };
  const chromeMenu = useContext(MenuContext);
  const live = usePuck<DesignConfig>().appState.data.root.props;
  Object.assign(effective, {
    name: live?.siteName ?? effective.name,
    description: live?.siteDescription ?? effective.description,
    logoUrl: live && 'siteLogoUrl' in live ? live.siteLogoUrl : effective.logoUrl,
    footer: live?.siteFooter ?? effective.footer,
  });
  const edge = (position: DockEdge, Content: typeof Top) => (
    <div className={`frame-drop frame-drop-${position}`}>
      <span className="frame-drop-label">{position} navigation · snap here</span>
      <Content
        allow={navigationTypes}
        minEmptyHeight={position === 'left' || position === 'right' ? 180 : 44}
        data-frame-edge={position}
        aria-label={`Drop ${position} navigation`}
      />
    </div>
  );
  return (
    <CanvasFrameEvents site={site} inherited={inherited?.blocks}>
      <SiteFrame
        site={{ ...siteChrome(effective), rules: [] }}
        base={siteBase(site.id, true)}
        onSelectChrome={(part) => chromeMenu.open({ id: '@' + part, x: 0, y: 0 })}
      >
        <PageSurface
          editing={mode === 'design'}
          top={edge('top', Top)}
          left={edge('left', Left)}
          right={edge('right', Right)}
          bottom={edge('bottom', Bottom)}
        >
          {inherited && inherited.blocks.length > 0 && (
            <div className="inherited-design">
              <span>Shared page template: {inherited.name}</span>
              <a
                data-editor-link="true"
                href={
                  '/studio/sites?' +
                  new URLSearchParams({
                    site: site.id,
                    tool: 'templates',
                    template: inherited.id,
                  })
                }
                target="_blank"
                rel="noreferrer"
              >
                Edit shared template ↗
              </a>
              <InheritedContent blocks={inherited.blocks} site={site} navigation={navigation} />
            </div>
          )}
          <div
            className={`canvas-composition composition-${composition === 'inherit' ? inherited?.composition || 'stack' : composition}`}
          >
            <DropZone zone="default-zone" disallow={['navigation']} />
          </div>
        </PageSurface>
      </SiteFrame>
    </CanvasFrameEvents>
  );
}

const noInlineFields: CanvasFieldTarget = () => null;
const directInlineFields: CanvasFieldTarget = (id) => ({ id });
const canvasPlugins: Plugin[] = [];
const canvasIframe = { enabled: true };
const canvasDnd = { behavior: 'static' as const, enableDragHandle: true };
const canvasOverrides = {
  componentOverlay: ContextOverlay,
  actionBar: CanvasActionBar,
  fields: CanvasFields,
};
export default function VisualCanvas({
  site: siteAtEntry,
  blocks: blocksAtEntry,
  title,
  scopeNotice,
  onStep,
  pageId,
  blockPageId = pageId,
  focusId,
  focusIntent,
  onPageChange,
  documentDirty = false,
  onApply,
  onClose,
  onSave,
  onRename,
  fileActions,
  onEditLayout,
  onAdvanced,
  onAppearance,
  recoveryKey,
  templateId = '',
  frame: frameAtEntry = { navigationStyle: 'inherit', composition: 'inherit' },
  editingTemplate = false,
  mode: requestedMode = 'design',
}: {
  site: SiteDefinition;
  blocks: SiteBlock[];
  title: string;
  scopeNotice?: string;
  onStep?: (step: 'pages' | 'design' | 'content' | 'review', result: CanvasResult) => void;
  pageId?: string;
  blockPageId?: string;
  focusId?: string;
  focusIntent?: SelectionIntent;
  onPageChange?: (pageId: string, result: CanvasResult) => void;
  documentDirty?: boolean;
  onApply: (result: CanvasResult) => void;
  onClose: () => void;
  onSave?: (result: CanvasResult) => Promise<void>;
  onRename?: (name: string) => void;
  fileActions?: CanvasFileActions;
  onEditLayout?: (result: CanvasResult) => void;
  onAdvanced?: (result: CanvasResult) => void;
  onAppearance?: (result: CanvasResult) => void;
  recoveryKey?: string;
  templateId?: string;
  frame?: PageFrame;
  editingTemplate?: boolean;
  mode?: 'design' | 'content' | 'advanced';
}) {
  const [templateMode, setTemplateMode] = useState<'design' | 'advanced'>('design');
  const mode = editingTemplate ? templateMode : requestedMode;
  // A save updates the server checkpoint, not the live editor tree or its native caret/history.
  // The parent keys this session by document, page and editing mode.
  const [{ site, blocks, frame, needsConversion }] = useState(() => {
    const lowered = componentHeader(
      blocksAtEntry,
      siteAtEntry,
      frameAtEntry,
      templateId,
      editingTemplate,
      pageId,
    );
    return {
      site: siteAtEntry,
      blocks: editablePageGroups(
        lowered.blocks,
        siteAtEntry,
        frameAtEntry.navigation || siteAtEntry.navigation,
      ),
      frame: lowered.frame,
      needsConversion:
        JSON.stringify(lowered.blocks) !== JSON.stringify(blocksAtEntry) ||
        JSON.stringify(lowered.frame) !== JSON.stringify(frameAtEntry),
    };
  });
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.querySelector<HTMLElement>('.design-toolbar h1')?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = before;
    };
  }, []);
  const initial = useMemo(() => {
    const data = toCanvas(blocks, frame),
      page = site.pages.find((p) => p.id === pageId);
    if (!editingTemplate && page)
      Object.assign(data.root.props!, { pageName: page.title, pageDescription: page.description });
    Object.assign(data.root.props!, {
      editingPageId: editingTemplate ? undefined : blockPageId,
      metadataPageId: pageId,
      siteName: site.name,
      siteDescription: site.description,
      siteLogoUrl: site.logoUrl || null,
      siteFooter: site.footer,
      pagePresentation: page?.presentation,
    });
    return data;
  }, [blocks, frame, site, pageId, blockPageId, editingTemplate]);
  const historyEntry = useMemo(() => structuredClone(initial), [initial]);
  const [, recordCanvas, canvasEdits] = useEditHistory(historyEntry);
  const restoringHistory = useRef(false);
  const keyboard = useRef<((event: CanvasEditorEvent) => void) | null>(null);
  const library = useMemo(() => {
    const items = libraryForSite(site);
    return site.id === studioInterfaceId
      ? items.filter((i) =>
          [
            'interface-frame',
            'interface-part',
            'heading',
            'markdown',
            'quote',
            'callout',
            'divider',
            'instance',
          ].includes(i.kind),
        )
      : items;
  }, [site]);
  const [structureChoice, setStructureView] = useState(() => {
    try {
      return (
        mode === 'design' &&
        !editingTemplate &&
        localStorage.getItem('in-between:canvas-structure') !== 'false'
      );
    } catch {
      return mode === 'design' && !editingTemplate;
    }
  });
  const structure = mode === 'content' ? false : structureChoice;
  const [propertyChoice, setPropertyChoice] = useState<{ mode: typeof mode; scope: PropertyScope }>(
    { mode, scope: mode === 'design' && structure ? 'layout' : 'content' },
  );
  const propertyScope = propertyChoice.mode === mode ? propertyChoice.scope : 'content';
  const setPropertyScope = useCallback(
    (scope: PropertyScope) => setPropertyChoice({ mode, scope }),
    [mode],
  );
  const setStructure = useCallback(
    (value: boolean) => {
      setStructureView(value);
      setPropertyScope(value ? 'layout' : 'content');
      try {
        localStorage.setItem('in-between:canvas-structure', String(value));
      } catch {}
    },
    [setPropertyScope],
  );
  const [navigationIntent, setNavigationIntent] = useState(false);
  const [promoted, setPromoted] = useState('');
  const [multi, setMulti] = useState<string[]>([]);
  const [menu, setMenu] = useState<MenuState | null>(null),
    [error, setError] = useState('');
  const menuContext = useMemo(() => ({ open: setMenu, close: () => setMenu(null) }), []);
  const inherited = site.templates.find((t) => t.id === templateId);
  const navigation =
    frame.navigation ?? (inherited?.navigation.length ? inherited.navigation : site.navigation);
  const rendererContext = useMemo(() => {
    const types = [
      ...library.map((item) => ({ type: item.type, kind: item.kind })),
      ...capabilityKinds.map((kind) => ({ type: kind, kind })),
    ];
    return {
      site,
      inherited,
      navigation,
      mode,
      navigationTypes: [
        ...new Set(
          types
            .filter((item) => ['navigation', 'layout'].includes(item.kind))
            .map((item) => item.type),
        ),
      ],
      contentTypes: [
        ...new Set(types.filter((item) => item.kind !== 'navigation').map((item) => item.type)),
      ],
    };
  }, [site, inherited, navigation, mode, library]);
  const config = useMemo<DesignConfig>(() => {
    // Saved documents use canonical kinds; palette presets are insertion aliases.
    const definitions = [
      ...library,
      ...capabilityKinds
        .filter((kind) => !library.some((entry) => entry.type === kind))
        .map((kind) => ({ type: kind, kind, ...capabilities[kind], make: () => newBlock(kind) })),
    ];
    const components: DesignConfig['components'] = {};
    for (const entry of definitions) {
      const { id: _id, kind: _kind, ...defaults } = entry.make();
      void _id;
      void _kind;
      const kind = entry.kind;
      components[entry.type] = {
        label: entry.name,
        resolvePermissions: (data, { parent }) => {
          const background =
            mode === 'content' &&
            layoutBackground({ kind, settings: data.props.settings }, parent?.props.id) &&
            promoted !== data.props.id;
          return {
            drag: !background,
            delete: !background,
            duplicate: !background,
            insert: kind !== 'navigation' || mode !== 'content',
            edit: true,
          };
        },
        defaultProps: { ...defaults, children: encodeCanvasBlocks(defaults.children) },
        fields: {
          title: { type: 'text', label: kind === 'layout' ? 'Section name' : 'Title' },
          text: {
            type: 'textarea',
            label: 'Text / Markdown',
            visible: !['layout', 'navigation'].includes(kind),
          },
          href: {
            type: 'custom',
            key: kind + ':href',
            label:
              kind === 'page-embed'
                ? 'Page to display'
                : kind === 'embed'
                  ? 'Media source'
                  : kind === 'webpage'
                    ? 'Website to display'
                    : 'Link',
            visible: ['hero', 'links', 'button', 'embed', 'page-embed', 'webpage'].includes(kind),
            render: ({ value, onChange }) => (
              <CanvasLinkField site={site} value={String(value || '')} onChange={onChange} />
            ),
          },
          imageUrl: {
            type: 'custom',
            key: kind + ':image',
            label: 'Photograph / poster',
            visible: ['hero', 'image', 'product', 'video', 'game', 'links', 'button'].includes(
              kind,
            ),
            render: ({ value, onChange }) => (
              <CanvasImageField
                siteId={site.id}
                value={value as string | null}
                onChange={onChange}
              />
            ),
          },
          collectionId: {
            type: 'select',
            label: 'Content section',
            visible: kind === 'collection',
            options: [
              { label: 'Choose section', value: '' },
              ...site.collections.map((c) => ({ label: c.name, value: c.id })),
            ],
          },
          feature: {
            type: 'select',
            label: 'Application feature',
            visible: kind === 'feature',
            options: ['home', 'journal', 'collections', 'observatory', 'palace', 'about'].map(
              (v) => ({ label: v, value: v }),
            ),
          },
          layout: {
            type: 'select',
            label: 'Presentation',
            visible: ['hero', 'collection', 'navigation', 'records'].includes(kind),
            options: [
              {
                label:
                  kind === 'navigation'
                    ? 'Horizontal links'
                    : kind === 'records'
                      ? 'Columns / cards'
                      : 'Split / cards',
                value: 'grid',
              },
              {
                label:
                  kind === 'navigation'
                    ? 'Vertical links'
                    : kind === 'records'
                      ? 'Tier rows / list'
                      : 'Text / list',
                value: 'list',
              },
            ],
          },
          settings: {
            type: 'custom',
            key: kind + ':settings',
            label: 'Component settings',
            visible: true,
            render: ({ value, onChange }) => (
              <CanvasSettings
                site={site}
                siteId={site.id}
                kind={kind}
                value={value as ModuleSettings}
                navigation={navigation}
                onChange={onChange}
              />
            ),
          },
          children: { type: 'slot', visible: false },
        },
        resolveFields: (_data, { fields }) =>
          Object.fromEntries(
            Object.entries(fields).filter(
              ([key]) =>
                key === 'children' ||
                componentPropertyFields(kind, 'content').includes(key) ||
                componentPropertyFields(kind, 'layout').includes(key),
            ),
          ) as typeof fields,
        render: canvasRenderers[kind],
        resolveData: (data, { trigger }) => {
          if (trigger !== 'insert') return data;
          const children = fromCanvas({ root: { props: {} }, content: data.props.children || [] });
          return {
            ...data,
            props: {
              ...data.props,
              children: encodeCanvasBlocks(freshBlocks(children)),
              settings: {
                ...data.props.settings,
                authoringLayer: layerForInsertion(kind, mode),
                ...(kind === 'call' ? { callRoom: 'room-' + data.props.id } : {}),
              },
            },
          };
        },
      };
    }
    return {
      components,
      root: {
        defaultProps: {
          top: [],
          left: [],
          right: [],
          bottom: [],
          navigationStyle: frame.navigationStyle,
          composition: frame.composition,
          footerStyle: frame.footerStyle,
          navigation: frame.navigation,
        },
        fields: {
          footerStyle: {
            type: 'select',
            options: ['inherit', 'standard', 'none'].map((value) => ({ label: value, value })),
          },
          top: { type: 'slot' },
          left: { type: 'slot' },
          right: { type: 'slot' },
          bottom: { type: 'slot' },
          navigationStyle: {
            type: 'select',
            options: ['inherit', ...navigationStyles].map((value) => ({ label: value, value })),
          },
          composition: {
            type: 'select',
            options: ['inherit', 'stack', 'magazine', 'dashboard'].map((value) => ({
              label: value,
              value,
            })),
          },
        },
        render: CanvasRoot,
      },
    };
  }, [
    library,
    site,
    navigation,
    frame.navigationStyle,
    frame.composition,
    frame.footerStyle,
    frame.navigation,
    mode,
    promoted,
  ]);
  function apply(
    data: Data,
    presetBlocks?: SiteBlock[],
    scope: 'page' | 'section' | 'linked' = 'section',
  ) {
    try {
      const name = presetBlocks
        ? window.prompt('Name this reusable template', title + ' preset')
        : null;
      if (presetBlocks && !name) return;
      if (name && (name.trim().length < 1 || name.trim().length > 100))
        throw Error('Use a template name from 1 to 100 characters');
      const result: CanvasResult = {
        blocks: fromCanvas(data),
        frame: canvasFrame(data),
        ...pageInformation(data, pageId, editingTemplate),
      };
      if (presetBlocks && scope === 'linked') {
        result.snippet = captureSnippet(presetBlocks[0], name!.trim());
      } else if (presetBlocks) {
        const id = 'template-' + crypto.randomUUID();
        result.preset =
          scope === 'page'
            ? capturePagePreset(
                site,
                { blocks: result.blocks, frame: result.frame, templateId },
                name!.trim(),
                id,
              )
            : {
                id,
                name: name!.trim(),
                blocks: freshBlocks(presetBlocks),
                navigationStyle: 'inherit',
                composition: 'stack',
                navigation: [],
              };
      }
      onApply(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invalid page design');
    }
  }
  return (
    <section className="visual-workshop design-workshop" aria-label="Visual page editor">
      <CanvasViewContext.Provider
        value={{
          structure,
          editable: mode !== 'design',

          navigationIntent,
          setNavigationIntent,
          contentOnly: mode === 'content',
          setStructure,
          propertyScope,
          setPropertyScope,
          promoted,
          setPromoted,
          multi,
          setMulti,
        }}
      >
        <MenuContext.Provider value={menuContext}>
          <CanvasEventsContext.Provider value={keyboard}>
            {error && (
              <p role="alert" className="design-error">
                {error}
              </p>
            )}
            <CanvasRendererContext.Provider value={rendererContext}>
              <CanvasFieldTargetContext.Provider value={directInlineFields}>
                <CanvasIntentProvider>
                  <Puck
                    config={config}
                    data={initial}
                    onAction={(action, state) => {
                      if (restoringHistory.current || action.recordHistory === false) return;
                      if (
                        action.recordHistory === true ||
                        !['set', 'setData', 'setUi', 'registerZone', 'unregisterZone'].includes(
                          action.type,
                        )
                      )
                        // The adapter owns its mutable tree; history owns independent document values.
                        recordCanvas(structuredClone(state.data));
                    }}
                    iframe={canvasIframe}
                    plugins={canvasPlugins}
                    height="100%"
                    dnd={canvasDnd}
                    overrides={canvasOverrides}
                  >
                    <Workbench
                      onTemplateModeChange={setTemplateMode}
                      title={title}
                      documentName={siteAtEntry.name}
                      onRename={onRename}
                      fileActions={fileActions}
                      scopeNotice={scopeNotice}
                      onStep={onStep}
                      pageId={pageId}
                      focusId={focusId}
                      focusIntent={focusIntent}
                      onPageChange={onPageChange}
                      documentDirty={documentDirty}
                      needsConversion={needsConversion}
                      library={library}
                      initial={initial}
                      documentHistory={{
                        canUndo: canvasEdits.canUndo,
                        canRedo: canvasEdits.canRedo,
                        restore: (direction, applyHistory) => {
                          const snapshot = canvasEdits.step(direction);
                          restoringHistory.current = true;
                          try {
                            applyHistory(structuredClone(snapshot));
                          } finally {
                            restoringHistory.current = false;
                          }
                        },
                      }}
                      onApply={apply}
                      onClose={onClose}
                      menu={menu}
                      closeMenu={() => setMenu(null)}
                      editingTemplate={editingTemplate}
                      onSave={onSave}
                      onEditLayout={onEditLayout}
                      onAdvanced={onAdvanced}
                      onAppearance={onAppearance}
                      recoveryKey={recoveryKey}
                      mode={mode}
                      site={site}
                    />
                  </Puck>
                </CanvasIntentProvider>
              </CanvasFieldTargetContext.Provider>
            </CanvasRendererContext.Provider>
          </CanvasEventsContext.Provider>
        </MenuContext.Provider>
      </CanvasViewContext.Provider>
    </section>
  );
}

function Workbench({
  title,
  documentName,
  onRename,
  fileActions,
  scopeNotice,
  onStep,
  pageId,
  focusId,
  focusIntent,
  onPageChange,
  documentDirty,
  needsConversion,
  library,
  initial,
  documentHistory,
  onApply,
  onClose,
  menu,
  closeMenu,
  editingTemplate,
  onTemplateModeChange,
  onSave,
  onEditLayout,
  onAdvanced,
  onAppearance,
  recoveryKey,
  site,
  mode,
}: {
  title: string;
  documentName: string;
  onRename?: (name: string) => void;
  fileActions?: CanvasFileActions;
  scopeNotice?: string;
  onStep?: (step: 'pages' | 'design' | 'content' | 'review', result: CanvasResult) => void;
  pageId?: string;
  focusId?: string;
  focusIntent?: SelectionIntent;
  onPageChange?: (pageId: string, result: CanvasResult) => void;
  documentDirty: boolean;
  needsConversion: boolean;
  library: LibraryItem[];
  initial: Data;
  documentHistory: CanvasDocumentHistory;
  onApply: (d: Data, preset?: SiteBlock[], scope?: 'page' | 'section' | 'linked') => void;
  onClose: () => void;
  menu: MenuState | null;
  closeMenu: () => void;
  editingTemplate: boolean;
  onTemplateModeChange: (mode: 'design' | 'advanced') => void;
  onSave?: (result: CanvasResult) => Promise<void>;
  onEditLayout?: (result: CanvasResult) => void;
  onAdvanced?: (result: CanvasResult) => void;
  onAppearance?: (result: CanvasResult) => void;
  recoveryKey?: string;
  site: SiteDefinition;
  mode: 'design' | 'content' | 'advanced';
}) {
  const api = usePuck<DesignConfig>(),
    getPuck = useGetPuck();
  const restoreSelection = useEffectEvent(() => {
    if (focusIntent?.chrome) {
      setChromePanel(focusIntent.chrome);
      setInspector(true);
      getPuck().dispatch({ type: 'setUi', ui: { itemSelector: null }, recordHistory: false });
      return;
    }
    if (!focusId) return;
    const current = getPuck(),
      selector = current.getSelectorForId(focusId);
    if (selector) {
      setPromoted(focusId);
      current.dispatch({ type: 'setUi', ui: { itemSelector: selector }, recordHistory: false });
      if (focusIntent?.property) {
        setPendingProperty(focusIntent.property);
        setPropertyScope('content');
        setInspector(true);
      }
      const focusField = focusIntent?.field;
      if (focusField && mode === 'content') {
        pendingCaret.current = focusIntent?.caret;
        const node = current.getItemById(focusId);
        if (
          node &&
          canCompose({
            kind: libraryKind(node.type),
            settings: node.props.settings,
            title: node.props.title,
            text: node.props.text,
          })
        )
          action('compose-' + focusField, focusId);
        else if (node?.props.settings.composedContent) {
          const child = (node.props.children as Slot | undefined)?.find((item) =>
            focusField === 'title'
              ? libraryKind(item.type) === 'heading'
              : libraryKind(item.type) === 'markdown' && !item.props.title,
          );
          if (child?.props.id)
            setPendingInline({ id: child.props.id, field: focusField, caret: focusIntent?.caret });
        } else if (node && libraryKind(node.type) !== 'instance')
          setPendingInline({ id: focusId, field: focusField, caret: focusIntent?.caret });
      }
    }
  });
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) restoreSelection();
    });
    return () => {
      active = false;
    };
  }, [focusId, focusIntent]);
  const interfaceTheme = useStudioTheme(site.id === studioInterfaceId);
  const insertionIntent = useCanvasIntent();
  const [baseline, setBaseline] = useState(initial);
  const [conversionDone, setConversionDone] = useState(false);
  const [chromePanel, setChromePanel] = useState<'page' | 'header' | 'footer'>('page');
  const [pendingProperty, setPendingProperty] = useState<string | null>(null);
  const pendingCaret = useRef<number | undefined>(undefined);
  const [pendingInline, setPendingInline] = useState<{
    id: string;
    field: 'title' | 'text';
    caret?: number;
  } | null>(null);
  const [pendingPlacement, setPendingPlacement] = useState<{
    id: string;
    kind?: SiteBlock['kind'];
    field?: 'text';
    caret?: number;
    content?: boolean;
  }>();
  const menuContext = useContext(MenuContext);
  const {
    structure,
    setStructure,
    setNavigationIntent,
    propertyScope,
    setPropertyScope,
    promoted,
    setPromoted,
    multi,
    setMulti,
  } = useContext(CanvasViewContext);
  const permissionScope = useRef({ promoted: '', mode });
  useEffect(() => {
    const before = permissionScope.current;
    permissionScope.current = { promoted, mode };
    const frame = requestAnimationFrame(() => {
      const current = getPuck();
      if (before.mode !== mode) current.refreshPermissions();
      else
        for (const id of new Set([before.promoted, promoted])) {
          const item = id && current.getItemById(id);
          if (item) current.refreshPermissions({ item });
        }
    });
    return () => cancelAnimationFrame(frame);
  }, [promoted, mode, getPuck]);
  const [panel, setPanel] = useState(
      mode === 'content' || site.id === studioInterfaceId ? 'components' : 'layouts',
    ),
    [category, setCategory] = useState(mode === 'content' ? 'writing' : 'structure'),
    [query, setQuery] = useState(''),
    [persistentInspector, setPersistentInspector] = useState(() => window.innerWidth >= 681),
    [inspector, setInspector] = useState(true),
    [device, setDevice] = useState(() => (window.innerWidth < 680 ? 390 : 1120)),
    [available, setAvailable] = useState(700),
    [viewportHeight, setViewportHeight] = useState(700),
    [saving, setSaving] = useState(false),
    [saveError, setSaveError] = useState(''),
    [clipboardNotice, setClipboardNotice] = useState(''),
    [recover, setRecover] = useState<null | { base: string; data: Data }>(() =>
      readRecovery(recoveryKey),
    ),
    [keepRecovery, setKeepRecovery] = useState(() => !!readRecovery(recoveryKey)),
    [recoveryNotice, setRecoveryNotice] = useState('');
  const [mediaCommit, setMediaCommit] = useState<{
    apply: Parameters<MediaCommit>[0];
    resolve: () => void;
    reject: (error: unknown) => void;
  } | null>(null);
  const media = useCanvasMedia(
    site.id,
    (apply) => new Promise<void>((resolve, reject) => setMediaCommit({ apply, resolve, reject })),
  );
  const [insertTarget, setInsertTarget] = useState<InsertTarget>({ position: 'inside' });
  const [objectMenu, setObjectMenu] = useState<'insert' | 'link' | null>(null);
  const insertOpen = objectMenu === 'insert';
  const setInsertOpen = (open: boolean) => setObjectMenu(open ? 'insert' : null);
  const workbench = useRef<HTMLDivElement>(null);
  const libraryDockId = useId(),
    mobileLibraryTrigger = useRef<HTMLButtonElement>(null);
  const [mobileLibraryOpen, setMobileLibraryOpen] = useState(false);
  useEffect(() => {
    const close = () => {
      if (innerWidth > 680) setMobileLibraryOpen(false);
    };
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, []);
  function closeMobileLibrary() {
    setMobileLibraryOpen(false);
    mobileLibraryTrigger.current?.focus({ preventScroll: true });
  }
  useDismissibleMenus(workbench, '.design-more-actions, .document-file-menu');
  const savePending = useRef(false);
  const [historyCommands, setHistoryCommands] = useState<
    ('undo' | 'redo' | { action: string; id: string } | { apply: () => void; key?: string })[]
  >([]);
  const [saveRequested, setSaveRequested] = useState(false);
  const clipboard = useBuilderPaste(
    (packet) => {
      if (packet.format === 'in-between-component') {
        pasteComponent(packet);
        setClipboardNotice('Pasted the last builder copy; the system clipboard was unavailable.');
      }
    },
    site.id + ':' + recoveryKey,
  );
  const viewport = useRef<HTMLDivElement>(null),
    menuElement = useRef<HTMLDivElement>(null);
  const explicitDevice = useRef(false);
  useEffect(() => {
    const query = matchMedia('(min-width: 681px)');
    const update = () => {
      // Resizing changes the dock's presentation, not the selected editor or its pending upload.
      if (!query.matches && getPuck().selectedItem) setInspector(true);
      setPersistentInspector(query.matches);
    };
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [getPuck]);
  useEffect(() => {
    const narrow = window.matchMedia('(max-width: 680px)');
    const change = () => {
      if (!explicitDevice.current) setDevice(narrow.matches ? 390 : 1120);
    };
    narrow.addEventListener('change', change);
    return () => narrow.removeEventListener('change', change);
  }, [getPuck]);
  const persistRecovery = useCallback(
    (data: Data) => {
      if (!recoveryKey || !keepRecovery || recover) return;
      try {
        const item = JSON.stringify({
          base: JSON.stringify(baseline),
          data,
          expires: Date.now() + 7 * 86400000,
        });
        if (item.length > 1800000) throw Error('Recovery limit exceeded');
        localStorage.setItem(recoveryKey, item);
        setRecoveryNotice('Copy saved');
      } catch {
        setRecoveryNotice('Browser storage unavailable; download your design');
      }
    },
    [recoveryKey, keepRecovery, recover, baseline],
  );
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      setAvailable(Math.max(250, entries[0].contentRect.width - 32));
      setViewportHeight(entries[0].contentRect.height);
      const workspace = el.closest<HTMLElement>('.design-workspace');
      if (workspace)
        workspace.style.setProperty(
          '--canvas-toolbar-height',
          `${Math.max(0, el.getBoundingClientRect().top - workspace.getBoundingClientRect().top)}px`,
        );
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const selectMenu = useEffectEvent((menu: MenuState) => {
    focusDock('properties');
    insertionIntent.resolve();
    if (menu.id === '@header' || menu.id === '@footer') {
      if (!panelReady()) {
        closeMenu();
        return;
      }
      setChromePanel(menu.id === '@header' ? 'header' : 'footer');
      getPuck().dispatch({ type: 'setUi', ui: { itemSelector: null }, recordHistory: false });
      setInspector(true);
      closeMenu();
      if (mode === 'design')
        changeMode('content', '', { chrome: menu.id === '@header' ? 'header' : 'footer' });
      return;
    }
    setPromoted(menu.id);
    if (mode === 'design' && onStep) {
      changeMode('content', menu.id);
      return;
    }
    const current = getPuck(),
      selector = current.getSelectorForId(menu.id);
    if (selector)
      current.dispatch({ type: 'setUi', ui: { itemSelector: selector }, recordHistory: false });
    menuElement.current?.querySelector<HTMLButtonElement>('button')?.focus();
  });
  useEffect(() => {
    let active = true;
    if (menu)
      queueMicrotask(() => {
        if (active) selectMenu(menu);
      });
    return () => {
      active = false;
    };
  }, [menu]);
  useEffect(() => {
    const flush = () => persistRecovery(getPuck().appState.data);
    const visibility = () => {
      if (document.hidden) flush();
    };
    window.addEventListener('beforeunload', flush);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('beforeunload', flush);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', visibility);
    };
  });
  useEffect(() => {
    if (!recoveryKey || !keepRecovery || recover) return;
    const timer = setTimeout(() => {
      if (JSON.stringify(api.appState.data) !== JSON.stringify(baseline))
        persistRecovery(api.appState.data);
    }, 800);
    return () => clearTimeout(timer);
  }, [api.appState.data, recoveryKey, keepRecovery, recover, baseline, persistRecovery]);
  function hasChanges() {
    try {
      return (
        JSON.stringify(fromCanvas(getPuck().appState.data)) !==
          JSON.stringify(fromCanvas(baseline)) ||
        JSON.stringify(canvasFrame(getPuck().appState.data)) !==
          JSON.stringify(canvasFrame(baseline)) ||
        JSON.stringify(pageInformation(getPuck().appState.data, pageId, editingTemplate)) !==
          JSON.stringify(pageInformation(baseline, pageId, editingTemplate))
      );
    } catch {
      return true;
    }
  }
  useUnsavedChanges(hasChanges(), saving || media.busy);
  function snapshot(): CanvasResult {
    return {
      blocks: fromCanvas(getPuck().appState.data),
      frame: canvasFrame(getPuck().appState.data),
      selectedId: getPuck().selectedItem?.props.id,
      ...pageInformation(getPuck().appState.data, pageId, editingTemplate),
    };
  }
  function panelReady() {
    const pending = pendingEditorWork(workbench.current || document);
    if (pending.busy) {
      setSaveError('Wait for the current save, upload or recording to finish.');
      return false;
    }
    if (pending.dirty) {
      setSaveError('Save or cancel changes in the open editor before continuing.');
      return false;
    }
    setSaveError('');
    return true;
  }
  function close() {
    const pending = pendingEditorWork(workbench.current || document);
    if (pending.busy) {
      setSaveError('Wait for the current save, upload or recording to finish.');
      return;
    }
    if (
      (!hasChanges() && !pending.dirty) ||
      window.confirm('Discard unapplied design and text changes?')
    ) {
      persistRecovery(getPuck().appState.data);
      embeddedWork(workbench.current || document, true);
      onClose();
    }
  }
  function rootChange(patch: Partial<Root>) {
    const data = getPuck().appState.data;
    api.dispatch({
      type: 'replaceRoot',
      root: {
        ...data.root,
        props: { ...data.root.props, ...patch, title: data.root.props?.title },
      },
    });
  }
  function interfaceLayout(layout: 'standard' | 'sidebar-right' | 'compact') {
    const transform = (blocks: SiteBlock[]): SiteBlock[] =>
      blocks.map((b) => ({
        ...b,
        settings:
          b.kind === 'interface-frame' ? { ...b.settings, interfaceLayout: layout } : b.settings,
        children: transform(b.children),
      }));
    const data = getPuck().appState.data;
    api.dispatch({
      type: 'setData',
      data: replaceCanvasBlocks(data, transform(fromCanvas(data))),
      recordHistory: true,
    });
  }
  function chooseLayout(id: string) {
    if (
      !window.confirm(
        'Replace the editable page regions with this preset? This change saves automatically. Use Undo to restore the previous layout.',
      )
    )
      return;
    const preset = layoutPresets.find((p) => p.id === id)!.build();
    const lowered = componentHeader(
      preset.blocks,
      site,
      preset.frame,
      site.pages.find((p) => p.id === pageId)?.templateId,
      editingTemplate,
      pageId,
    );
    preset.frame = lowered.frame;
    preset.blocks = editablePageGroups(
      lowered.blocks,
      site,
      canvasFrame(getPuck().appState.data).navigation || site.navigation,
    );
    api.dispatch({
      type: 'setData',
      data: replaceCanvasBlocks(getPuck().appState.data, preset.blocks, preset.frame),
      recordHistory: true,
    });
    setPanel('components');
    setMobileLibraryOpen(false);
  }
  function commitObject(
    block: SiteBlock | undefined,
    id: string | undefined,
    location: InsertTarget,
    fromQueue = false,
  ) {
    const liveWriting =
      location.writing &&
      block &&
      walkBlocks(fromCanvas(getPuck().appState.data)).find(
        (b) => (b.id === block.id || b.id === location.id) && b.kind === 'markdown',
      );
    if (location.writing && block?.kind === 'markdown' && !block.text && !liveWriting) {
      setHistoryCommands((commands) =>
        commands.filter(
          (command) =>
            typeof command === 'string' ||
            !('key' in command) ||
            command.key !== 'writing:' + location.id,
        ),
      );
      return;
    }
    if (media.busy) {
      setSaveError('Finish the upload before moving or adding objects.');
      return;
    }
    if (!panelReady()) return;
    if (!fromQueue && (saving || !historySettled())) {
      const key = location.writing && location.id ? 'writing:' + location.id : undefined;
      setHistoryCommands((commands) => [
        ...commands.filter(
          (command) =>
            !key || typeof command === 'string' || !('key' in command) || command.key !== key,
        ),
        { key, apply: () => commitObject(block, id, location, true) },
      ]);
      return;
    }
    try {
      const current = getPuck(),
        blocks = fromCanvas(current.appState.data);
      let item = block ? blockSchema.parse(block) : walkBlocks(blocks).find((b) => b.id === id);
      if (item?.kind === 'navigation')
        item = editablePageGroups(
          [item],
          site,
          canvasFrame(getPuck().appState.data).navigation || site.navigation,
        )[0];
      if (!item) throw Error('This object is no longer available.');
      if (location.dock && canDockGroup(item, site)) {
        item.settings.navigationEdge = location.dock;
        item.settings.directoryMode = 'links';
        location = { position: 'inside' };
      } else if (isPageDock(item)) item.settings.navigationEdge = 'flow';
      if (location.link && block?.kind === 'page-embed' && location.id) {
        modifyObject(
          {
            settings: { clickable: true, linkHref: block.href, linkPageId: block.settings.pageId },
          },
          true,
          location.id,
        );
        insertionIntent.resolve();
        if (mode === 'design') changeMode('content', location.id);
        setInsertOpen(false);
        return;
      }
      const provisional = insertionIntent.pending.current;
      let scope = provisional ? provisional.scope : current.selectedItem?.props.id;
      if (provisional && location.id) {
        for (
          let ancestor: string | undefined = location.id;
          ancestor && ancestor !== 'root';
          ancestor = current.getSelectorForId(ancestor)?.zone?.split(':')[0]
        )
          if (
            ancestor === provisional.id &&
            (location.id !== provisional.id || location.position === 'inside')
          ) {
            scope = provisional.id;
            break;
          }
      }
      const anchor = location.id ? walkBlocks(blocks).find((b) => b.id === location.id) : undefined;
      const filledBox =
        !!anchor &&
        !!anchor.settings.magicBox &&
        ['markdown', 'heading', 'quote', 'image', 'audio', 'video', 'page-embed'].includes(
          item.kind,
        );
      if (
        anchor?.settings.siteHeader &&
        item.kind === 'page-embed' &&
        location.position === 'inside'
      ) {
        const menu = anchor.children.find((b) => b.settings.directoryMode === 'links');
        if (menu) location = { ...location, id: menu.id };
      }
      if (item.kind === 'page-embed' && location.position === 'inside') {
        const menu = walkBlocks(blocks).find((b) => b.id === location.id);
        if (menu && pageGroupInfo(menu, site)?.mode === 'links') {
          const target = site.pages.find((p) => p.id === item!.settings.pageId);
          if (target)
            item = {
              ...newBlock('markdown'),
              text: target.title,
              settings: { clickable: true, linkPageId: target.id, linkHref: target.path },
            };
        }
      }
      const next = placeObject(blocks, item, location, !block);
      if (location.writing && walkBlocks(next).some((b) => b.id === item.id))
        insertionIntent.adoptText(item.id);
      const selectedId = walkBlocks(next).some((b) => b.id === item.id)
        ? item.id
        : location.id || item.id;
      if (anchor && location.position === 'inside' && !acceptsObject(anchor) && !canCompose(anchor))
        scope =
          walkBlocks(next).find((b) => b.children.some((child) => child.id === selectedId))?.id ||
          scope;
      for (const group of walkBlocks(next)) {
        const info = pageGroupInfo(group, site);
        if (info && !group.settings.directoryMode) {
          group.settings.directoryMode = info.mode;
          group.settings.parentPath = info.parentPath;
        }
      }
      const candidate = replaceCanvasBlocks(current.appState.data, next);
      const checked = structuredClone(site);
      const page = checked.pages.find(
        (p) => p.id === current.appState.data.root.props?.editingPageId,
      );
      if (page) page.blocks = next;
      else checked.pages[0].blocks = next;
      siteSchema.parse(checked);
      if (multi.length) setMulti([]);
      if (JSON.stringify(candidate) !== JSON.stringify(current.appState.data))
        api.dispatch({ type: 'setData', data: candidate, recordHistory: true });
      setSaveError('');
      setSaveFailed(false);
      setInsertOpen(false);
      if (block && !location.writing && !filledBox) insertionIntent.propose(selectedId, scope);
      else insertionIntent.resolve();
      setPendingPlacement({
        id: selectedId,
        content: filledBox && !location.writing,
        kind: walkBlocks(next).find((b) => b.id === selectedId)?.kind,
        ...(location.writing ? { content: true } : {}),
      });
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not place the object.');
    }
  }
  const completeContentPlacement = useEffectEvent(
    (placement: NonNullable<typeof pendingPlacement>) => {
      if (mode === 'design')
        changeMode(
          'content',
          placement.id,
          placement.field ? { field: placement.field, caret: placement.caret } : undefined,
          true,
        );
      else if (placement.field) setPendingInline({ ...placement, field: placement.field });
    },
  );
  useEffect(() => {
    if (!pendingPlacement || (pendingPlacement.content && media.busy)) return;
    const frame = requestAnimationFrame(() => {
      const current = getPuck(),
        selector = current.getSelectorForId(pendingPlacement.id);
      if (!selector) return;
      const item = current.getItemById(pendingPlacement.id);
      if (!item || (pendingPlacement.kind && libraryKind(item.type) !== pendingPlacement.kind))
        return;
      if (pendingPlacement.field && libraryKind(item.type) !== 'markdown') return;
      setPromoted(pendingPlacement.id);
      current.dispatch({ type: 'setUi', ui: { itemSelector: selector }, recordHistory: false });
      showLanding(viewport.current, pendingPlacement.id, true);
      if (pendingPlacement.content || pendingPlacement.field)
        completeContentPlacement(pendingPlacement);
      setPendingPlacement(undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [pendingPlacement, api, getPuck, setPromoted, media.busy]);
  function historySettled() {
    const current = getPuck();
    return (
      !historyCommands.length &&
      JSON.stringify(current.history.histories[current.history.index]?.state?.data) ===
        JSON.stringify(current.appState.data)
    );
  }
  function refreshLinks(id: string, fromQueue = false, itemMode?: 'links' | 'previews') {
    if (!panelReady() || media.busy) return;
    if (!fromQueue && (saving || !historySettled())) {
      setHistoryCommands((commands) => [
        ...commands,
        { apply: () => refreshLinks(id, true, itemMode) },
      ]);
      return;
    }
    try {
      const current = getPuck();
      const source = structuredClone(site);
      const metadata = pageInformation(current.appState.data, pageId, editingTemplate).pageInfo;
      const namedPage = metadata && source.pages.find((p) => p.id === metadata.id);
      if (namedPage && metadata)
        Object.assign(namedPage, { title: metadata.title, description: metadata.description });
      const update = (items: SiteBlock[]): SiteBlock[] =>
        items.map((b) =>
          b.id === id
            ? refreshPageGroup(
                itemMode
                  ? {
                      ...b,
                      settings: {
                        ...b.settings,
                        directoryMode: itemMode,
                        ...(itemMode === 'previews' ? { navigationEdge: undefined } : {}),
                      },
                    }
                  : b,
                source,
              )
            : { ...b, children: update(b.children) },
        );
      const next = update(fromCanvas(current.appState.data));
      if (editingTemplate) next.forEach((b) => blockSchema.parse(b));
      else {
        const owner =
          source.pages.find((p) => p.id === current.appState.data.root.props?.editingPageId) ||
          source.pages.find((p) => p.id === pageId) ||
          source.pages[0];
        owner.blocks = next;
        siteSchema.parse(source);
      }
      const data = replaceCanvasBlocks(current.appState.data, next);
      if (JSON.stringify(data) !== JSON.stringify(current.appState.data))
        current.dispatch({ type: 'setData', data, recordHistory: true });
      setSaveError('');
      setPendingPlacement({ id });
      if (needsConversion && !conversionDone) setSaveRequested(true);
      setClipboardNotice('Page links refreshed. Changes save automatically.');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not refresh these page links.');
    }
  }
  function modifyObject(patch: ObjectPatch, fromQueue = false, requestedId?: string) {
    if (!panelReady() || media.busy) return;
    if (!fromQueue && (saving || !historySettled())) {
      const id = requestedId || getPuck().selectedItem?.props.id;
      if (id)
        setHistoryCommands((commands) => [
          ...commands,
          { apply: () => modifyObject(patch, true, id) },
        ]);
      return;
    }
    const current = getPuck(),
      item = requestedId
        ? current.getSelectorForId(requestedId)
          ? current.getItemById(requestedId)
          : undefined
        : current.selectedItem,
      selector = item && current.getSelectorForId(item.props.id);
    if (item && selector && selector.index >= 0)
      current.dispatch({
        type: 'replace',
        destinationZone: selector.zone || 'root:default-zone',
        destinationIndex: selector.index,
        data: {
          ...item,
          props: {
            ...item.props,
            ...patch,
            settings: { ...item.props.settings, ...patch.settings },
          },
        },
      });
  }
  function insert(entry: LibraryItem) {
    const selected = getPuck().selectedItem;
    const block = entry.make();
    if (block.kind === 'navigation') block.settings.navigationEdge ||= 'top';
    commitObject(
      block,
      undefined,
      entry.kind === 'navigation'
        ? { position: 'inside' }
        : insertionPoint(
            selected ? { ...selected.props, kind: libraryKind(selected.type) } : undefined,
          ),
    );
    setMobileLibraryOpen(false);
  }
  function pickedBlocks() {
    const current = getPuck(),
      all = walkBlocks(fromCanvas(current.appState.data));
    const ids = selectionRoots(
      multi.length ? multi : current.selectedItem ? [current.selectedItem.props.id] : [],
      (id) => current.getSelectorForId(id)?.zone?.split(':')[0],
    );
    return ids.map((id) => all.find((b) => b.id === id)).filter((b): b is SiteBlock => !!b);
  }
  function pickedBlock() {
    const selected = pickedBlocks();
    return selected.length === 1
      ? selected[0]
      : selected.length
        ? {
            ...newBlock('layout'),
            title: 'Selection',
            settings: { columns: 1 as const },
            children: selected,
          }
        : undefined;
  }
  function copyComponent() {
    const block = pickedBlock();
    if (!block) return null;
    const packet = { format: 'in-between-component' as const, siteId: site.id, block };
    rememberBuilderClipboard(packet);
    setClipboardNotice('Selection copied, including its nested content.');
    return JSON.stringify(packet);
  }
  function pasteComponent(packet: { siteId: string; block: SiteBlock; cut?: boolean }) {
    if (packet.siteId !== site.id) {
      setClipboardNotice(
        'Use File → Merge when copying components and entry sources between documents.',
      );
      return;
    }
    const original = blockSchema.parse(packet.block);
    const liveIds = new Set(walkBlocks(fromCanvas(getPuck().appState.data)).map((b) => b.id));
    const copy =
      packet.cut && !walkBlocks([original]).some((b) => liveIds.has(b.id))
        ? structuredClone(original)
        : freshBlocks([original])[0];
    if (mode === 'content') copy.settings.authoringLayer = 'content';
    const selected = getPuck().selectedItem;
    commitObject(
      copy,
      undefined,
      insertionPoint(
        selected ? { ...selected.props, kind: libraryKind(selected.type) } : undefined,
      ),
    );
    setClipboardNotice('Component pasted.');
  }
  function cutComponent() {
    if (media.busy || !panelReady()) return null;
    const chosen = pickedBlocks(),
      block = pickedBlock(),
      current = getPuck();
    if (
      !block ||
      chosen.some((b) => !current.getPermissions({ item: current.getItemById(b.id)! }).delete)
    )
      return null;
    const packet = { format: 'in-between-component' as const, siteId: site.id, block, cut: true },
      payload = JSON.stringify(packet);
    if (payload.length > 900000) {
      setClipboardNotice('This selection is too large to cut. Copy its document instead.');
      return null;
    }
    rememberBuilderClipboard(packet);
    void writeBuilderClipboard(payload);
    const apply = () => {
      const api = getPuck();
      let blocks = fromCanvas(api.appState.data);
      const all = walkBlocks(blocks);
      if (
        chosen.some((b) => JSON.stringify(all.find((c) => c.id === b.id)) !== JSON.stringify(b))
      ) {
        setClipboardNotice(
          'The selection changed; cut cancelled. Its copied snapshot is still available.',
        );
        return;
      }
      chosen.forEach((b) => {
        blocks = removeObject(blocks, b.id);
      });
      setMulti([]);
      workbench.current?.focus({ preventScroll: true });
      api.dispatch({
        type: 'setData',
        data: replaceCanvasBlocks(api.appState.data, blocks),
        recordHistory: true,
      });
      setClipboardNotice('Selection cut. Choose its destination and paste.');
    };
    if (saving || !historySettled()) setHistoryCommands((commands) => [...commands, { apply }]);
    else apply();
    return payload;
  }
  function copyToClipboard() {
    const payload = copyComponent();
    if (payload)
      void writeBuilderClipboard(payload).then((ok) => {
        if (!ok)
          setClipboardNotice(
            'Copied inside this builder. Use Paste copied component from Actions.',
          );
      });
  }
  function target(requestedId?: string) {
    const current = getPuck();
    const id = requestedId || menu?.id || current.selectedItem?.props.id;
    if (!id) return null;
    const selector = current.getSelectorForId(id);
    const node = current.getItemById(id);
    return selector && selector.index >= 0 && node ? { current, id, selector, node } : null;
  }
  function action(name: string, requestedId?: string, fromQueue = false) {
    if (media.busy) return;
    if (name === 'delete' && multi.length > 1) {
      const chosen = pickedBlocks();
      const current = getPuck();
      if (chosen.some((b) => !current.getPermissions({ item: current.getItemById(b.id)! }).delete))
        return;
      const apply = () => {
        const api = getPuck();
        let blocks = fromCanvas(api.appState.data);
        for (const b of chosen)
          if (walkBlocks(blocks).some((c) => c.id === b.id)) blocks = removeObject(blocks, b.id);
        api.dispatch({
          type: 'setData',
          data: replaceCanvasBlocks(api.appState.data, blocks),
          recordHistory: true,
        });
        setMulti([]);
      };
      if (saving || !historySettled()) setHistoryCommands((commands) => [...commands, { apply }]);
      else apply();
      closeMenu();
      return;
    }
    const t = target(requestedId);
    if (!t) return;
    if (
      mode === 'content' &&
      name !== 'configure' &&
      !name.startsWith('snap-') &&
      layoutBackground(
        { kind: libraryKind(t.node.type), settings: t.node.props.settings },
        t.selector.zone?.split(':')[0],
      ) &&
      promoted !== t.id
    )
      return;
    const structural =
      ['duplicate', 'delete', 'up', 'down', 'detach'].includes(name) ||
      name.startsWith('compose-') ||
      name.startsWith('turn-') ||
      name.startsWith('snap-');
    if (
      structural &&
      !fromQueue &&
      (saving ||
        historyCommands.length ||
        JSON.stringify(t.current.history.histories[t.current.history.index]?.state?.data) !==
          JSON.stringify(t.current.appState.data))
    ) {
      setHistoryCommands((commands) => [...commands, { action: name, id: t.id }]);
      closeMenu();
      return;
    }
    const { selector, node, current } = t;
    const zone = selector.zone || 'root:default-zone';
    if (name.startsWith('compose-')) {
      const block = fromCanvas({
        root: { props: {} },
        content: [{ ...node, props: { ...node.props, id: t.id } }],
      })[0];
      const composed = composeContent(block);
      if (composed.block === block) return;
      const field = name.slice(8) as 'title' | 'text';
      api.dispatch({
        type: 'replace',
        destinationZone: zone,
        destinationIndex: selector.index,
        data: {
          ...encodeCanvasBlocks([composed.block])[0],
          props: { ...encodeCanvasBlocks([composed.block])[0].props, id: composed.block.id },
        },
      });
      if (composed.fields[field])
        setPendingInline({
          id: composed.fields[field]!,
          field: field === 'title' ? 'title' : 'text',
          caret: pendingCaret.current,
        });
      return;
    }
    if (name === 'configure') {
      if (mode === 'design' && onStep) {
        changeMode('content', t.id);
        return;
      }
      setInspector(true);
      setTimeout(
        () =>
          document
            .querySelector<HTMLElement>('.design-inspector input,.design-inspector textarea')
            ?.focus(),
        0,
      );
    }
    if (
      (name === 'duplicate' || name === 'delete') &&
      (!fromQueue || current.selectedItem?.props.id === t.id)
    )
      workbench.current?.focus({ preventScroll: true });
    if (name === 'duplicate')
      api.dispatch({ type: 'duplicate', sourceZone: zone, sourceIndex: selector.index });
    if (name === 'delete')
      api.dispatch({
        type: 'setData',
        data: replaceCanvasBlocks(
          current.appState.data,
          removeObject(fromCanvas(current.appState.data), t.id),
        ),
        recordHistory: true,
      });
    if (name === 'up' || name === 'down') {
      const [parent, key] = zone.split(':');
      const contents =
        parent === 'root'
          ? key === 'default-zone'
            ? current.appState.data.content
            : current.appState.data.root.props?.[key]
          : current.getItemById(parent)?.props[key];
      const index = selector.index + (name === 'up' ? -1 : 1);
      if (index >= 0 && Array.isArray(contents) && index < contents.length)
        api.dispatch({
          type: 'reorder',
          sourceIndex: selector.index,
          destinationIndex: index,
          destinationZone: zone,
        });
    }
    if (name.startsWith('turn-')) {
      const kind = name.slice(5) as SiteBlock['kind'];
      api.dispatch({
        type: 'replace',
        destinationZone: zone,
        destinationIndex: selector.index,
        data: { ...node, type: kind, props: { ...node.props, children: [] } },
      });
    }
    if (name === 'detach') {
      const block = fromCanvas({ root: { props: {} }, content: [node] })[0];
      const detached = detachInstance(site, block);
      const oldId = detached.id;
      detached.id = block.id;
      for (const child of walkBlocks([detached]))
        if (child.settings.targetId === oldId) child.settings.targetId = block.id;
      api.dispatch({
        type: 'replace',
        destinationZone: zone,
        destinationIndex: selector.index,
        data: {
          ...encodeCanvasBlocks([detached])[0],
          props: { ...encodeCanvasBlocks([detached])[0].props, id: block.id },
        },
      });
    }
    if (name === 'preset' || name === 'linked') {
      const block = fromCanvas({ root: { props: {} }, content: [node] });
      onApply(current.appState.data, block, name === 'linked' ? 'linked' : 'section');
    }
    if (name.startsWith('snap-')) {
      const edge = name.slice(5) as 'flow' | DockEdge;
      const blocks = fromCanvas(current.appState.data);
      const visit = (items: SiteBlock[]): SiteBlock[] =>
        items.map((b) =>
          b.id === t.id
            ? {
                ...b,
                settings: {
                  ...b.settings,
                  navigationEdge: edge,
                  ...(edge !== 'flow' ? { directoryMode: 'links' as const } : {}),
                },
              }
            : { ...b, children: visit(b.children) },
        );
      current.dispatch({
        type: 'setData',
        data: replaceCanvasBlocks(current.appState.data, visit(blocks)),
        recordHistory: true,
      });
      setPendingPlacement({ id: t.id });
    }
    if (!fromQueue) closeMenu();
  }
  const historyReady =
    JSON.stringify(api.history.histories[api.history.index]?.state?.data) ===
    JSON.stringify(api.appState.data);
  const resolveMediaIntent = useEffectEvent(() => {
    insertionIntent.resolve();
    insertionIntent.endWriter();
  });
  useEffect(() => {
    if (!mediaCommit || !historyReady || historyCommands.length || saving) return;
    const frame = requestAnimationFrame(() => {
      try {
        const result = mediaCommit.apply(getPuck().appState.data);
        getPuck().dispatch({ type: 'setData', data: result.data, recordHistory: true });
        setPendingPlacement({
          id: result.selectedId,
          content: true,
          kind: walkBlocks(fromCanvas(result.data)).find((b) => b.id === result.selectedId)?.kind,
        });
        resolveMediaIntent();
        mediaCommit.resolve();
      } catch (e) {
        mediaCommit.reject(e);
      }
      setMediaCommit(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [mediaCommit, historyReady, historyCommands.length, saving, getPuck]);
  const executeHistoryCommand = useEffectEvent((command: (typeof historyCommands)[number]) => {
    const current = getPuck();
    if (command === 'undo' || command === 'redo') {
      const selectedId = insertionIntent.pending.current
        ? insertionIntent.pending.current.scope
        : current.selectedItem?.props.id;
      insertionIntent.resolve();
      insertionIntent.endWriter();
      documentHistory.restore(command, (data) => {
        current.dispatch({ type: 'setData', data, recordHistory: true });
        const survives =
          selectedId && walkBlocks(fromCanvas(data)).some((b) => b.id === selectedId);
        const selector = survives ? getPuck().getSelectorForId(selectedId) : null;
        getPuck().dispatch({
          type: 'setUi',
          ui: { itemSelector: selector || null },
          recordHistory: false,
        });
      });
    } else if ('apply' in command) command.apply();
    else action(command.action, command.id, true);
  });
  useEffect(() => {
    if (!historyCommands.length || !historyReady || saving) return;
    const frame = requestAnimationFrame(() => {
      executeHistoryCommand(historyCommands[0]);
      setHistoryCommands((commands) => commands.slice(1));
    });
    return () => cancelAnimationFrame(frame);
  }, [historyCommands, historyReady, saving, getPuck]);
  const saveLatest = useEffectEvent(saveChanges);
  // Puck.Fields is a slot: its React ancestry bypasses Workbench even though its DOM is inside
  // the inspector. Stop the library's document hotkeys at the DOM boundary as well.
  const inspectorKey = useEffectEvent((event: KeyboardEvent) => {
    if (!(event.target as HTMLElement).closest('.design-inspector') || !textTarget(event.target))
      return;
    if ((event.target as HTMLElement).closest('dialog')) return;
    if (modifierKey(event, 'c') || modifierKey(event, 'x')) clearBuilderClipboard();
    const key = event.key.toLowerCase();
    const historyShortcut =
      (event.ctrlKey || event.metaKey) && !event.altKey && ['z', 'y'].includes(key);
    const saveShortcut =
      (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && key === 's';
    if (!historyShortcut && !saveShortcut) return;
    // Puck's document listener also handles already-prevented and composing
    // history keys. Capture this boundary before those unscoped handlers while
    // leaving browser typing history and ordinary field/editor key events intact.
    event.stopImmediatePropagation();
    if (event.defaultPrevented || event.isComposing) return;
    const direction = historyKey(event);
    if (direction) {
      if (nativeUndoTarget(event.target)) breakTextGroup();
      else {
        event.preventDefault();
        clipboard.flush();
        if (!event.repeat) setHistoryCommands((commands) => [...commands, direction]);
      }
    }
    if (modifierKey(event, 's')) {
      event.preventDefault();
      clipboard.flush();
      if (!event.repeat) saveChanges();
    }
  });
  useEffect(() => {
    const root = workbench.current;
    if (!root) return;
    const key = (event: KeyboardEvent) => inspectorKey(event);
    const doc = root.ownerDocument;
    const scopedKey = (event: KeyboardEvent) => {
      if (
        root.contains(event.target as Node) ||
        event.target === doc.body ||
        event.target === doc.documentElement
      )
        key(event);
    };
    doc.addEventListener('keydown', scopedKey, true);
    return () => doc.removeEventListener('keydown', scopedKey, true);
  }, []);
  useEffect(() => {
    if (!saveRequested || historyCommands.length || saving) return;
    const frame = requestAnimationFrame(() => {
      setSaveRequested(false);
      saveLatest();
    });
    return () => cancelAnimationFrame(frame);
  }, [saveRequested, historyCommands.length, saving]);
  const [autosaveRetry, setAutosaveRetry] = useState(0);
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => {
    const online = () => {
      setSaveFailed(false);
      setSaveError('');
    };
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, []);
  const automaticSave = useEffectEvent(() => {
    if (
      site.id === studioInterfaceId ||
      !onSave ||
      saving ||
      savePending.current ||
      saveFailed ||
      recover ||
      (!hasChanges() && !documentDirty) ||
      historyCommands.length
    )
      return;
    const state = pendingEditorWork(workbench.current || document);
    if (!state.dirty && !state.busy) saveChanges();
    else setAutosaveRetry((v) => v + 1);
  });
  useEffect(() => {
    const timer = setTimeout(() => automaticSave(), 1500);
    return () => clearTimeout(timer);
  }, [
    api.appState.data,
    saving,
    saveError,
    recover,
    historyCommands.length,
    autosaveRetry,
    saveFailed,
    documentDirty,
  ]);
  function saveChanges() {
    if (savePending.current || saving) return;
    if (historyCommands.length) {
      setSaveRequested(true);
      return;
    }
    if (!onSave) {
      setSaveError('Apply this design to the workshop before saving the website.');
      return;
    }
    if (!panelReady()) return;
    if (!hasChanges() && !documentDirty && (!needsConversion || conversionDone)) return;
    savePending.current = true;
    setSaving(true);
    setSaveFailed(false);
    setSaveError('');
    closeMenu();
    // Dictation controls are portalled to the owner document's body, outside Workbench.
    const roots: ParentNode[] = [document];
    workbench.current?.querySelectorAll('iframe').forEach((frame) => {
      try {
        if (frame.contentDocument) roots.push(frame.contentDocument);
      } catch {}
    });
    requestAnimationFrame(() => {
      if (roots.some((root) => root.querySelector('.dictation-control.is-open'))) {
        setSaveError('Finish or close dictation before saving.');
        setSaving(false);
        savePending.current = false;
        return;
      }
      void (async () => {
        try {
          const savedData = structuredClone(getPuck().appState.data);
          await onSave({
            blocks: fromCanvas(savedData),
            frame: canvasFrame(savedData),
            ...pageInformation(savedData, pageId, editingTemplate),
          });
          setBaseline(savedData);
          setConversionDone(true);
          if (recoveryKey) {
            try {
              if (JSON.stringify(getPuck().appState.data) === JSON.stringify(savedData))
                localStorage.removeItem(recoveryKey);
              else persistRecovery(getPuck().appState.data);
            } catch {}
          }
        } catch (error) {
          setSaveFailed(true);
          persistRecovery(getPuck().appState.data);
          setSaveError(
            error instanceof Error ? error.message : 'Saving failed; your design remains here.',
          );
        } finally {
          setSaving(false);
          savePending.current = false;
        }
      })();
    });
  }
  function finishEditor() {
    if (!panelReady()) return;
    if (hasChanges()) onApply(getPuck().appState.data);
    else onClose();
  }
  function copyEvent(event: ClipboardEvent) {
    if (textTarget(event.target) || selectedText(event.target)) {
      clearBuilderClipboard();
      return;
    }
    if (!event.clipboardData) return;
    const payload = copyComponent();
    if (payload) {
      event.preventDefault();
      event.clipboardData.setData('text/plain', payload);
    }
  }
  function cutEvent(event: ClipboardEvent) {
    if (textTarget(event.target) || selectedText(event.target)) {
      clearBuilderClipboard();
      return;
    }
    const payload = cutComponent();
    if (payload) {
      event.preventDefault();
      event.clipboardData?.setData('text/plain', payload);
    }
  }
  function pasteEvent(event: ClipboardEvent) {
    clipboard.cancel();
    if (textTarget(event.target) || !event.clipboardData) return;
    const raw = event.clipboardData.getData('text/plain');
    if (raw.length > 900000) return;
    try {
      const data = JSON.parse(raw);
      if (data.format === 'in-between-component') {
        event.preventDefault();
        pasteComponent({
          siteId: data.siteId,
          block: blockSchema.parse(data.block),
          cut: data.cut === true,
        });
      }
    } catch (error) {
      setClipboardNotice(
        error instanceof SyntaxError
          ? 'This clipboard does not contain a builder component.'
          : error instanceof Error
            ? 'Could not paste: ' + error.message
            : 'Could not paste this component.',
      );
    }
  }
  const selected = api.selectedItem;
  const keyboard = useContext(CanvasEventsContext);
  const frameEvent = useEffectEvent((event: CanvasEditorEvent) => {
    if (event.type === 'keydown') editorKey(event as KeyboardEvent);
    else if (event.type === 'copy') copyEvent(event as ClipboardEvent);
    else if (event.type === 'paste') pasteEvent(event as ClipboardEvent);
    else cutEvent(event as ClipboardEvent);
  });
  useEffect(() => {
    const route = (event: CanvasEditorEvent) => frameEvent(event);
    keyboard.current = route;
    return () => {
      if (keyboard.current === route) keyboard.current = null;
    };
  }, [keyboard]);
  function requestHistory(direction: 'undo' | 'redo') {
    workbench.current?.querySelector('.design-more-actions')?.removeAttribute('open');
    workbench.current?.focus({ preventScroll: true });
    setHistoryCommands((commands) => [...commands, direction]);
  }
  function editorKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement).closest('dialog')) return;
    // The menu owns dismissal and focus restoration before the canvas changes selection.
    if (e.key === 'Escape' && (e.target as HTMLElement).closest('[role="menu"]')) return;
    if (textTarget(e.target)) e.stopPropagation();
    if (e.defaultPrevented || e.isComposing) return;
    const direction = historyKey(e);
    if (!textTarget(e.target) && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
      const doc = viewport.current?.querySelector('iframe')?.contentDocument;
      const id = insertionIntent.pending.current?.id || getPuck().selectedItem?.props.id;
      const area =
        id &&
        doc?.querySelector<HTMLElement>(
          '.magic-box-writing[data-writing-for="' +
            CSS.escape(id) +
            '"], .magic-box-writing[data-writing-text="' +
            CSS.escape(id) +
            '"]',
        );
      if (area && !area.matches(':disabled')) {
        e.preventDefault();
        e.stopPropagation();
        insertNativeText(area, e.key);
        return;
      }
    }
    if (modifierKey(e, 'x') && !textTarget(e.target) && !selectedText(e.target)) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) cutComponent();
      return;
    }
    if (media.busy) {
      if (
        direction ||
        modifierKey(e, 's') ||
        modifierKey(e, 'd') ||
        modifierKey(e, 'v') ||
        e.key === 'Delete' ||
        e.key === 'Backspace'
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }
    if (direction) {
      e.stopPropagation();
      if (nativeUndoTarget(e.target)) {
        breakTextGroup();
        return;
      }
      e.preventDefault();
      clipboard.flush();
      if (!e.repeat) setHistoryCommands((commands) => [...commands, direction]);
      return;
    }
    if (modifierKey(e, 's')) {
      e.preventDefault();
      e.stopPropagation();
      clipboard.flush();
      if (!e.repeat) saveChanges();
      return;
    }
    if (e.key === 'Escape') closeMenu();
    if (!textTarget(e.target)) {
      if (modifierKey(e, 'c') && !selectedText(e.target)) copyToClipboard();
      if (modifierKey(e, 'v')) clipboard.schedule();
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        e.stopPropagation();
        if (selected && !e.repeat) action('delete');
      }
      if (modifierKey(e, 'd')) {
        e.preventDefault();
        e.stopPropagation();
        if (selected && !e.repeat) action('duplicate');
      }
    }

    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !textTarget(e.target)) {
      e.preventDefault();
      e.stopPropagation();
      setInsertTarget(
        insertionPoint(
          selected ? { ...selected.props, kind: libraryKind(selected.type) } : undefined,
        ),
      );
      setObjectMenu('insert');
    }
    if (
      !textTarget(e.target) &&
      ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') &&
      selected
    ) {
      e.preventDefault();
      const trigger = workbench.current?.querySelector<HTMLButtonElement>(
        '.component-actions-trigger',
      );
      if (trigger && !trigger.closest('[inert]')) trigger.click();
      else {
        const bounds = viewport.current?.getBoundingClientRect();
        menuContextOpen({
          id: selected.props.id,
          x: (bounds?.left || 0) + 16,
          y: (bounds?.top || 0) + 16,
        });
      }
    }
  }

  // Native library drags, media and corner-dock insertions share the same feedback.
  const dragStart = useRef<Data | null>(null);
  useEffect(() => {
    if (api.appState.ui.isDragging) {
      dragStart.current ??= getPuck().appState.data;
      return;
    }
    const before = dragStart.current;
    if (!before) return;
    dragStart.current = null;
    const frame = requestAnimationFrame(() => {
      const current = getPuck();
      const id = current.selectedItem?.props.id;
      if (id && current.appState.data !== before) showLanding(viewport.current, id);
    });
    return () => cancelAnimationFrame(frame);
  }, [api.appState.ui.isDragging, getPuck]);
  const selectedKind = selected ? libraryKind(selected.type) : null;
  const selectedGroupInfo = selected
    ? pageGroupInfo(fromCanvas({ root: { props: {} }, content: [selected] })[0], site)
    : undefined;
  const selectionId = selected?.props.id;
  const containingId = selectionId && api.getSelectorForId(selectionId)?.zone?.split(':')[0];
  const inspectorVisible = mode !== 'design' && inspector;
  const libraryPresence = { mounted: library.length > 0, closing: false };
  const inspectorPresence = { mounted: true, closing: false };
  const [dockFocus, setDockFocus] = useState<{
    mode: string;
    selectionId?: string;
    dock: 'library' | 'properties' | 'canvas';
  }>();
  const focusedDock =
    dockFocus?.mode === mode && dockFocus.selectionId === selectionId
      ? dockFocus.dock
      : mode === 'design'
        ? 'library'
        : inspectorVisible
          ? 'properties'
          : 'canvas';
  function focusDock(dock: 'library' | 'properties' | 'canvas') {
    setDockFocus({ mode, selectionId, dock });
  }
  const [pendingModeChange, setPendingModeChange] = useState<{
    next: 'design' | 'content';
    id?: string;
    intent?: SelectionIntent;
    quiet?: boolean;
  }>();
  function changeMode(
    next: 'design' | 'content',
    id?: string,
    intent?: SelectionIntent,
    quiet = false,
  ) {
    if (!panelReady()) return;
    if (saving) {
      setPendingModeChange({ next, id, intent, quiet });
      return;
    }
    if (editingTemplate) {
      closeMenu();
      setMobileLibraryOpen(false);
      setPropertyScope(next === 'content' ? 'content' : 'layout');
      setInspector(next === 'content' && !(quiet && innerWidth <= 680));
      if (next === 'content') setStructure(false);
      onTemplateModeChange(next === 'content' ? 'advanced' : 'design');
      const selector = id && getPuck().getSelectorForId(id);
      if (selector)
        getPuck().dispatch({ type: 'setUi', ui: { itemSelector: selector }, recordHistory: false });
      if (id && intent?.field) setPendingInline({ id, field: intent.field, caret: intent.caret });
      if (intent?.property) setPendingProperty(intent.property);
      return;
    }
    if (!onStep) return;
    closeMenu();
    setInspector(next === 'content' && !(quiet && innerWidth <= 680));
    setMobileLibraryOpen(false);
    onStep(next, {
      ...snapshot(),
      selectedId: id === undefined ? getPuck().selectedItem?.props.id : id || undefined,
      selectedIntent: intent,
    });
  }
  const removeWritingObject = useEffectEvent((id: string) => action('delete', id));
  useEffect(() => {
    insertionIntent.remove.current = (id) => removeWritingObject(id);
    return () => {
      insertionIntent.remove.current = () => {};
    };
  }, [insertionIntent.remove]);
  const enterContent = useEffectEvent((id: string) => {
    if (mode === 'design') changeMode('content', id, undefined, true);
  });
  useEffect(() => {
    insertionIntent.content.current = (id) => enterContent(id);
    return () => {
      insertionIntent.content.current = () => {};
    };
  }, [insertionIntent.content]);
  const resumeModeChange = useEffectEvent(() => {
    if (!pendingModeChange) return;
    setPendingModeChange(undefined);
    changeMode(
      pendingModeChange.next,
      pendingModeChange.id,
      pendingModeChange.intent,
      pendingModeChange.quiet,
    );
  });
  useEffect(() => {
    if (!pendingModeChange || saving) return;
    const frame = requestAnimationFrame(() => resumeModeChange());
    return () => cancelAnimationFrame(frame);
  }, [pendingModeChange, saving]);
  const revealProperty = useEffectEvent(() => {
    workbench.current
      ?.querySelector<HTMLElement>('[data-property-field="' + pendingProperty + '"]')
      ?.scrollIntoView({ block: 'nearest' });
    setPendingProperty(null);
  });
  useEffect(() => {
    if (!pendingProperty || mode === 'design') return;
    const frame = requestAnimationFrame(() => revealProperty());
    return () => cancelAnimationFrame(frame);
  }, [pendingProperty, mode, selectionId]);
  const openPendingInline = useEffectEvent(() => {
    if (!pendingInline || !getPuck().getItemById(pendingInline.id)) return;
    setStructure(false);
    if (mode === 'design') {
      changeMode('content', pendingInline.id);
      return;
    }
    const selector = getPuck().getSelectorForId(pendingInline.id);
    if (selector)
      getPuck().dispatch({ type: 'setUi', ui: { itemSelector: selector }, recordHistory: false });
  });
  useEffect(() => {
    if (!pendingInline) return;
    const frame = requestAnimationFrame(() => openPendingInline());
    return () => cancelAnimationFrame(frame);
  }, [pendingInline, mode, api.appState.data]);
  const resetPropertyScope = useEffectEvent(() => {
    if (selectionId && !api.appState.ui.isDragging)
      setPropertyScope(
        ['layout', 'interface-frame', 'navigation'].includes(selectedKind || '')
          ? 'layout'
          : 'content',
      );
  });
  useEffect(() => {
    resetPropertyScope();
    workbench.current
      ?.querySelector('.design-inspector')
      ?.scrollTo({ top: 0, behavior: 'instant' });
  }, [selectionId, selectedKind, api.appState.ui.isDragging]);
  useEffect(() => {
    workbench.current?.querySelector('.design-library')?.scrollTo({ top: 0, behavior: 'instant' });
  }, [panel, category, query]);
  function closeInspector() {
    focusDock('canvas');
    setInspector(false);
    // Restore focus before another shortcut can arrive after the close button unmounts.
    workbench.current?.focus({ preventScroll: true });
  }
  const scale = Math.min(1, available / device);
  const frameHeight = Math.max(180, (viewportHeight - 16) / scale);
  const root = api.appState.data.root.props;
  const shown = library.filter(
    (i) =>
      (mode !== 'content' || i.kind !== 'navigation') &&
      (i.category === 'saved' ||
        (![
          'hero',
          'markdown',
          'heading',
          'quote',
          'callout',
          'links',
          'image',
          'video',
          'audio',
          'embed',
          'page-embed',
          'webpage',
          'divider',
          'button',
        ].includes(i.kind) &&
          i.type !== 'layout')) &&
      (panel === 'saved'
        ? i.category === 'saved'
        : i.category !== 'saved' && (!!query || i.category === category)) &&
      (!query || (i.name + ' ' + i.description).toLowerCase().includes(query.toLowerCase())),
  );
  const menuButtons = (
    <>
      <button role="menuitem" onClick={() => action('configure')}>
        Configure component
      </button>
      {containingId && containingId !== 'root' && (
        <button
          role="menuitem"
          onClick={() => {
            const current = getPuck(),
              selector = current.getSelectorForId(containingId);
            if (selector) {
              current.dispatch({
                type: 'setUi',
                ui: { itemSelector: selector },
                recordHistory: false,
              });
              setInspector(true);
              requestAnimationFrame(() => workbench.current?.focus({ preventScroll: true }));
            }
            closeMenu();
          }}
        >
          Select containing section
        </button>
      )}
      <button
        role="menuitem"
        onClick={() => {
          copyToClipboard();
          closeMenu();
        }}
      >
        Copy component
      </button>
      <button
        role="menuitem"
        disabled={readBuilderClipboard()?.format !== 'in-between-component'}
        onClick={() => {
          const packet = readBuilderClipboard();
          if (packet?.format === 'in-between-component') pasteComponent(packet);
          closeMenu();
        }}
      >
        Paste copied component
      </button>
      <button role="menuitem" disabled={!historyReady} onClick={() => action('duplicate')}>
        Duplicate
      </button>
      <button role="menuitem" disabled={!historyReady} onClick={() => action('up')}>
        Move earlier
      </button>
      <button role="menuitem" disabled={!historyReady} onClick={() => action('down')}>
        Move later
      </button>
      {(selectedKind === 'navigation' ||
        selectedGroupInfo?.dockable ||
        selected?.props.settings.siteHeader) && (
        <>
          <hr />
          {[...dockEdges, 'flow'].map((edge) => (
            <button
              key={edge}
              role="menuitem"
              disabled={!historyReady}
              onClick={() => action('snap-' + edge)}
            >
              {edge === 'flow' ? 'Put in page flow' : 'Snap to ' + edge + ' edge'}
            </button>
          ))}
        </>
      )}
      {selectedKind &&
        !selected?.props.settings.composedContent &&
        ['markdown', 'heading', 'quote', 'callout'].includes(selectedKind) && (
          <>
            <hr />
            {(['markdown', 'heading', 'quote', 'callout'] as const)
              .filter((k) => k !== selectedKind)
              .map((kind) => (
                <button
                  role="menuitem"
                  key={kind}
                  disabled={!historyReady}
                  onClick={() => action('turn-' + kind)}
                >
                  Turn into {capabilities[kind].name.toLowerCase()}
                </button>
              ))}
          </>
        )}
      <hr />
      <button role="menuitem" onClick={() => action('linked')}>
        Save as linked component
      </button>
      {selectedKind === 'instance' && (
        <button role="menuitem" disabled={!historyReady} onClick={() => action('detach')}>
          Detach independent copy
        </button>
      )}
      <button role="menuitem" onClick={() => action('preset')}>
        Save as reusable section
      </button>
      <button role="menuitem" className="danger" onClick={() => action('delete')}>
        Remove component
      </button>
    </>
  );
  const canvasWorkbench = (
    <CanvasMediaContext.Provider value={media.events}>
      <CanvasSelectionContext.Provider
        value={(id, options = {}) => {
          setObjectMenu(null);
          if (!panelReady()) return false;
          insertionIntent.resolve();
          if (
            insertionIntent.writer &&
            id !== insertionIntent.writer.id &&
            id !== insertionIntent.writer.textId
          )
            insertionIntent.endWriter();
          const current = getPuck();
          if (!options.field) {
            const doc = viewport.current?.querySelector('iframe')?.contentDocument;
            const active = doc?.activeElement as HTMLElement | null;
            if (active && nativeUndoTarget(active)) active.blur();
            doc?.getSelection()?.removeAllRanges();
          }
          if (options.promote) setPromoted(id);
          const node = current.getItemById(id);
          const selectedId = options.direct
            ? id
            : nextCanvasSelection(
                id,
                current.selectedItem?.props.id,
                (item) => current.getSelectorForId(item)?.zone?.split(':')[0],
              );
          if (
            options.property &&
            selectedId === id &&
            node &&
            ['hero', 'image', 'video', 'product', 'game', 'links', 'button'].includes(
              libraryKind(node.type),
            )
          ) {
            const selector = current.getSelectorForId(id);
            if (!selector) return false;
            current.dispatch({
              type: 'setUi',
              ui: { itemSelector: selector },
              recordHistory: false,
            });
            setPropertyScope('content');
            setInspector(true);
            setPendingProperty(options.property);
            if (mode === 'design') changeMode('content', id, { property: options.property });
            return false;
          }
          if (
            mode === 'design' &&
            current.selectedItem?.props.id === id &&
            !options.field &&
            !options.property &&
            !options.promote &&
            node &&
            canCompose({
              kind: libraryKind(node.type),
              settings: node.props.settings,
              title: node.props.title,
              text: node.props.text,
            })
          ) {
            changeMode('content', id, { field: 'title' });
            return false;
          }
          if (
            mode === 'design' &&
            current.selectedItem?.props.id === id &&
            !options.field &&
            !options.property &&
            !options.promote &&
            node &&
            !hasContentSlot({ kind: libraryKind(node.type), settings: node.props.settings })
          ) {
            changeMode('content', id);
            return false;
          }
          if (
            options.field &&
            node &&
            canCompose({
              kind: libraryKind(node.type),
              settings: node.props.settings,
              title: node.props.title,
              text: node.props.text,
            }) &&
            (current.selectedItem?.props.id === id || options.direct)
          ) {
            if (mode === 'design')
              changeMode('content', id, { field: options.field, caret: options.caret });
            else {
              pendingCaret.current = options.caret;
              action('compose-' + options.field, id);
            }
            return false;
          }
          if (!selectedId) return false;
          if (mode === 'content') {
            setPromoted(selectedId);
            setInspector(true);
          }
          const selector = current.getSelectorForId(selectedId);
          if (!selector) return false;
          if (options.promote && node && libraryKind(node.type) === 'navigation') {
            setPropertyScope('content');
            setInspector(true);
            if (mode === 'design') changeMode('content', id);
          }
          if (
            mode === 'design' &&
            options.field &&
            selectedId === id &&
            node &&
            !canCompose({
              kind: libraryKind(node.type),
              settings: node.props.settings,
              title: node.props.title,
              text: node.props.text,
            })
          ) {
            changeMode('content', id, { field: options.field, caret: options.caret });
            return false;
          }
          const previous = current.selectedItem?.props.id;
          current.dispatch({
            type: 'setUi',
            ui: { itemSelector: selector },
            recordHistory: false,
          });
          if (
            mode === 'design' &&
            previous &&
            selectedId !== previous &&
            (options.field || current.getSelectorForId(selectedId)?.zone?.split(':')[0] !== 'root')
          )
            changeMode('content', selectedId);
          return (
            selectedId === id &&
            !(
              node &&
              canCompose({
                kind: libraryKind(node.type),
                settings: node.props.settings,
                title: node.props.title,
                text: node.props.text,
              })
            )
          );
        }}
      >
        <InlineEditingContext.Provider
          value={() => {
            if (!panelReady()) return false;
            setPropertyScope('content');
            if (!persistentInspector) setInspector(false);
            return true;
          }}
        >
          <div
            ref={workbench}
            style={interfaceTheme}
            tabIndex={-1}
            className={
              'design-workbench editor-mode-' +
              mode +
              (editingTemplate ? ' template-design-workbench' : '')
            }
            aria-busy={saving}
            onCopy={(event) => copyEvent(event.nativeEvent)}
            onCut={(event) => cutEvent(event.nativeEvent)}
            onPaste={(event) => pasteEvent(event.nativeEvent)}
            onKeyDownCapture={(event) => {
              if (
                mobileLibraryOpen &&
                event.key === 'Escape' &&
                !event.nativeEvent.isComposing &&
                !(event.target as HTMLElement).closest('dialog')
              ) {
                event.preventDefault();
                event.stopPropagation();
                closeMobileLibrary();
                return;
              }
              if (!textTarget(event.target)) editorKey(event.nativeEvent);
            }}
            onKeyDown={(event) => {
              if (textTarget(event.target)) editorKey(event.nativeEvent);
            }}
          >
            <StudioSurface surface="canvas" builtin={site.id === studioInterfaceId}>
              <StudioBinding name="canvas-commands">
                {' '}
                <EditorCommandBar
                  workflow={
                    onStep &&
                    !editingTemplate && (
                      <EditorStageNav
                        active={mode === 'content' ? 'content' : 'design'}
                        disabled={saving}
                        interfaceEditor={site.id === studioInterfaceId}
                        onSelect={(step) => {
                          if (step === 'design' || step === 'content') changeMode(step);
                          else if (panelReady()) onStep(step, snapshot());
                        }}
                      />
                    )
                  }
                  identity={
                    <>
                      <DocumentsLink
                        aria-label="Back to document library"
                        title="Documents"
                        saveBeforeReturn={
                          site.id !== studioInterfaceId && onSave && !media.busy && !recover
                            ? {
                                pending: hasChanges() || documentDirty || saving,
                                failed: saveFailed || !!saveError,
                                flush: saveChanges,
                              }
                            : undefined
                        }
                      >
                        <ArrowLeft size={18} aria-hidden="true" />
                      </DocumentsLink>
                      <DocumentTitle
                        name={String(root?.siteName ?? documentName)}
                        onChange={(name) => {
                          rootChange({ siteName: name });
                          onRename?.(name);
                        }}
                        disabled={saving}
                      />
                    </>
                  }
                >
                  <div className="device-toolbar compact-device-toolbar">
                    <div className="canvas-page-context" data-template={editingTemplate}>
                      <h1 tabIndex={-1} className={onPageChange ? 'sr-only' : undefined}>
                        {title}
                      </h1>
                      {onPageChange && (
                        <label className="canvas-page-picker">
                          <span>Current page</span>
                          <select
                            value={pageId}
                            disabled={saving}
                            onChange={(e) => {
                              if (panelReady()) onPageChange(e.target.value, snapshot());
                            }}
                          >
                            {site.pages.map((page) => (
                              <option key={page.id} value={page.id}>
                                {page.id === pageId
                                  ? String(root?.pageName || page.title)
                                  : page.title}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {!editingTemplate && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            if (!panelReady()) return;
                            setChromePanel('page');
                            api.dispatch({
                              type: 'setUi',
                              ui: { itemSelector: null },
                              recordHistory: false,
                            });
                            if (mode === 'design') changeMode('content', '');
                            else setInspector(true);
                            requestAnimationFrame(() =>
                              workbench.current
                                ?.querySelector('.design-inspector')
                                ?.scrollTo({ top: 0, behavior: 'instant' }),
                            );
                          }}
                          aria-label="Page properties"
                          title="Page properties"
                        >
                          <Settings2 size={17} aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    <PageReferenceMenu
                      site={site}
                      onInsert={(block, target) => commitObject(block, undefined, target)}
                    />
                    <ObjectRibbon
                      key={api.selectedItem?.props.id || 'page'}
                      site={site}
                      canvas={viewport}
                      panels={
                        mode +
                        ':' +
                        inspectorPresence.mounted +
                        ':' +
                        libraryPresence.mounted +
                        ':' +
                        mobileLibraryOpen
                      }
                      library={library}
                      open={insertOpen}
                      linkOpen={objectMenu === 'link'}
                      setLinkOpen={(open) => setObjectMenu(open ? 'link' : null)}
                      target={insertTarget}
                      onClose={() => setInsertOpen(false)}
                      onOpen={(target) => {
                        if (innerWidth <= 680) setInspector(false);
                        setInsertTarget(target);
                        setInsertOpen(true);
                      }}
                      onInsert={(block, target) => commitObject(block, undefined, target)}
                      onModify={modifyObject}
                      onRefreshLinks={refreshLinks}
                      onDock={(edge) => action('snap-' + edge)}
                      busy={media.busy}
                    />
                    <details className="canvas-view-menu">
                      <summary>View</summary>
                      <div>
                        {mode !== 'content' ? (
                          <div
                            className="canvas-view-toggle"
                            role="group"
                            aria-label="Page display"
                          >
                            <span>View:</span>
                            <button aria-pressed={structure} onClick={() => setStructure(true)}>
                              Structure
                            </button>
                            <button aria-pressed={!structure} onClick={() => setStructure(false)}>
                              Page content
                            </button>
                          </div>
                        ) : null}
                        <div aria-label="Canvas viewport">
                          {(
                            [
                              [1120, 'Desktop', Monitor],
                              [768, 'Tablet', Tablet],
                              [390, 'Mobile', Smartphone],
                            ] as const
                          ).map(([width, label, Icon]) => (
                            <button
                              key={String(width)}
                              aria-label={String(label)}
                              title={String(label)}
                              aria-pressed={device === width}
                              onClick={() => {
                                explicitDevice.current = true;
                                setDevice(Number(width));
                              }}
                            >
                              <Icon size={17} aria-hidden="true" />
                            </button>
                          ))}
                        </div>
                        <button
                          onClick={() => {
                            if (mode === 'design') changeMode('content');
                            else if (inspectorVisible) closeInspector();
                            else setInspector(true);
                          }}
                          aria-expanded={inspectorVisible}
                          aria-label="Properties"
                          title="Properties"
                        >
                          <PanelRight size={17} aria-hidden="true" />
                        </button>
                      </div>
                    </details>
                  </div>
                  <small className="canvas-save-state" role="status" aria-label="Draft save status">
                    {saving
                      ? 'Saving…'
                      : saveFailed
                        ? 'Not saved'
                        : hasChanges() || documentDirty
                          ? site.id === studioInterfaceId
                            ? 'Unsaved changes'
                            : 'Waiting to save…'
                          : 'All changes saved'}
                  </small>
                  {fileActions?.({
                    dirty: hasChanges() || documentDirty,
                    busy: saving,
                    onAppearance: onAppearance
                      ? () => {
                          if (!saving && panelReady()) onAppearance(snapshot());
                        }
                      : undefined,
                  })}

                  {mode === 'content' && onEditLayout && !onStep && (
                    <button
                      disabled={saving}
                      onClick={() => {
                        if (panelReady()) onEditLayout(snapshot());
                      }}
                    >
                      Edit layout
                    </button>
                  )}
                  <button
                    aria-label="↶ Undo"
                    title="Undo canvas edit"
                    onClick={() => requestHistory('undo')}
                    disabled={saving || !historyReady || !documentHistory.canUndo}
                  >
                    ↶ <span className="sr-only">Undo</span>
                  </button>
                  <button
                    aria-label="↷ Redo"
                    title="Redo canvas edit"
                    onClick={() => requestHistory('redo')}
                    disabled={saving || !historyReady || !documentHistory.canRedo}
                  >
                    ↷ <span className="sr-only">Redo</span>
                  </button>
                  <KeyboardHelp compact />
                  {onSave && (site.id === studioInterfaceId || !!saveError) && (
                    <button
                      className="design-primary"
                      aria-label="Save draft"
                      disabled={
                        saving || historyCommands.length > 0 || (!hasChanges() && !documentDirty)
                      }
                      onClick={saveChanges}
                    >
                      {saving ? 'Saving…' : 'Save'}
                    </button>
                  )}
                  {!editingTemplate && (
                    <a
                      className="design-preview"
                      aria-label={
                        site.id === studioInterfaceId
                          ? 'Try & activate ↗'
                          : 'Preview saved changes ↗'
                      }
                      href={
                        site.id === studioInterfaceId
                          ? '/studio/interface'
                          : siteBase(site.id, true) +
                            (site.pages.find((p) => p.id === pageId)?.path || '/')
                      }
                      target="_blank"
                      rel="noreferrer"
                      title="Shows saved changes. Wait for All changes saved to see your latest edits."
                    >
                      <ExternalLink size={17} aria-hidden="true" />
                    </a>
                  )}
                  {editingTemplate && (
                    <button disabled={saving} onClick={finishEditor}>
                      Done
                    </button>
                  )}
                  <details className="design-more-actions">
                    <summary role="button" aria-label="Page actions" title="Page actions">
                      <MoreHorizontal size={18} aria-hidden="true" />
                    </summary>
                    <div
                      className="design-menu-panel"
                      onClickCapture={(event) => {
                        if (
                          !(event.target as Element).closest(
                            'button[aria-label="Keyboard shortcuts"]',
                          )
                        )
                          return;
                        const menu = event.currentTarget.closest('details');
                        if (menu) {
                          menu.open = false;
                          menu
                            .querySelector<HTMLElement>(':scope > summary')
                            ?.focus({ preventScroll: true });
                        }
                      }}
                    >
                      <div className="compact-canvas-menu">
                        <button
                          disabled={saving || !historyReady || !documentHistory.canUndo}
                          onClick={() => requestHistory('undo')}
                        >
                          Undo canvas edit
                        </button>
                        <button
                          disabled={saving || !historyReady || !documentHistory.canRedo}
                          onClick={() => requestHistory('redo')}
                        >
                          Redo canvas edit
                        </button>
                        {selected?.props.settings.sizing && (
                          <button onClick={() => modifyObject({ settings: { sizing: undefined } })}>
                            Reset selected object size
                          </button>
                        )}
                        {!editingTemplate && (
                          <a
                            href={
                              siteBase(site.id, true) +
                              (site.pages.find((p) => p.id === pageId)?.path || '/')
                            }
                            target="_blank"
                            rel="noreferrer"
                          >
                            Preview saved changes ↗
                          </a>
                        )}
                        <KeyboardHelp />
                      </div>
                      <div className="design-help">
                        {site.id === studioInterfaceId
                          ? 'Arrange workspace frames and working panels. Save, then choose Try & activate to use the real interface.'
                          : mode === 'content'
                            ? 'Click text to type directly. Select a picture or component for its properties.'
                            : panel === 'layouts'
                              ? 'Choose the page shape. Next, add components.'
                              : 'Drag components into the frame. Open Content, or right-click a component, to edit its properties.'}
                      </div>

                      <button disabled={saving} onClick={finishEditor}>
                        Close page editor
                      </button>
                      {mode !== 'advanced' && onAdvanced && (
                        <button
                          disabled={saving}
                          onClick={() => {
                            if (panelReady()) onAdvanced(snapshot());
                          }}
                        >
                          Customise this page’s layout…
                        </button>
                      )}
                      <button disabled={saving} onClick={close}>
                        Discard canvas changes…
                      </button>
                      <small>
                        Returning normally keeps changes in your private document draft.
                      </small>
                      <details className="canvas-recovery">
                        <summary>
                          Browser recovery {recoveryNotice && '· ' + recoveryNotice}
                        </summary>
                        <label className="inline">
                          <input
                            type="checkbox"
                            checked={keepRecovery}
                            onChange={(e) => {
                              setKeepRecovery(e.target.checked);
                              if (!e.target.checked && recoveryKey) {
                                localStorage.removeItem(recoveryKey);
                                setRecover(null);
                              }
                            }}
                          />
                          Keep a private recovery copy on this browser for up to seven days
                        </label>
                        <p>
                          Use on a trusted device. Copies include page content and are separate from
                          saved server drafts.
                        </p>
                      </details>
                    </div>
                  </details>
                </EditorCommandBar>
              </StudioBinding>
              <StudioBinding name="canvas-workflow">{null}</StudioBinding>
              <StudioBinding name="canvas-notices">
                {' '}
                {scopeNotice && <small className="canvas-scope">{scopeNotice}</small>}
                {media.feedback}
                {clipboardNotice && (
                  <p role="status" className="design-help">
                    {clipboardNotice}
                  </p>
                )}
                {saveError && (
                  <div role="alert" className="design-error">
                    {saveError}{' '}
                    <button
                      onClick={() =>
                        download('unsaved-page.json', {
                          format: 'in-between-canvas-recovery',
                          schemaVersion: 1,
                          data: getPuck().appState.data,
                        })
                      }
                    >
                      Download unsaved design
                    </button>
                  </div>
                )}
                {recover && (
                  <div className="notice">
                    <p>
                      A recoverable design exists.{' '}
                      {recover.base !== JSON.stringify(baseline)
                        ? 'The saved design has changed; download the copy to reconcile it.'
                        : 'Restore it only if you want to replace the current canvas.'}
                    </p>
                    <button
                      disabled={recover.base !== JSON.stringify(baseline)}
                      onClick={() => {
                        api.dispatch({
                          type: 'setData',
                          data: recover.data,
                          recordHistory: true,
                        });
                        setRecover(null);
                      }}
                    >
                      Restore browser copy
                    </button>
                    <button onClick={() => download('recovered-page.json', recover.data)}>
                      Download recovery copy
                    </button>
                    <button
                      onClick={() => {
                        if (recoveryKey) localStorage.removeItem(recoveryKey);
                        setRecover(null);
                      }}
                    >
                      Discard recovery copy
                    </button>
                  </div>
                )}
              </StudioBinding>
              <StudioBinding name="canvas-library">
                {' '}
                {libraryPresence.mounted && (
                  <>
                    <aside
                      className="design-library"
                      data-focused={focusedDock === 'library'}
                      onPointerEnter={() => focusDock('library')}
                      onFocusCapture={() => focusDock('library')}
                      inert={libraryPresence.closing}
                      data-closing={libraryPresence.closing || undefined}
                      id={libraryDockId}
                      data-mobile-open={mobileLibraryOpen}
                      aria-label="Component dock"
                      onKeyDownCapture={(e) => {
                        if (e.key === 'Escape' && mobileLibraryOpen) {
                          e.preventDefault();
                          e.stopPropagation();
                          closeMobileLibrary();
                        }
                      }}
                    >
                      <div className="design-steps" role="tablist" aria-label="Design workflow">
                        {[
                          ['layouts', 'Page shape'],
                          ['components', 'Presets'],
                        ].map(([id, label]) => (
                          <button
                            key={id}
                            role="tab"
                            aria-selected={
                              panel === id || (id === 'components' && panel === 'saved')
                            }
                            onClick={() => setPanel(id)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      {panel === 'layouts' ? (
                        <>
                          <p>
                            {site.id === studioInterfaceId
                              ? 'Choose a panel arrangement. Existing panels and their content are preserved.'
                              : 'Pick a frame. Change its menus and boxes afterward.'}
                          </p>
                          <div className="layout-gallery">
                            {site.id === studioInterfaceId
                              ? (['standard', 'sidebar-right', 'compact'] as const)
                                  .filter(
                                    (layout) =>
                                      layout !== 'sidebar-right' ||
                                      ['documents', 'canvas'].includes(
                                        site.pages.find((p) => p.id === pageId)?.blocks[0]?.settings
                                          .interfaceFrame || '',
                                      ),
                                  )
                                  .map((layout) => (
                                    <button
                                      key={layout}
                                      aria-pressed={
                                        (fromCanvas(api.appState.data)[0]?.settings
                                          .interfaceLayout || 'standard') === layout
                                      }
                                      onClick={() => interfaceLayout(layout)}
                                    >
                                      {
                                        {
                                          standard: 'Standard workspace',
                                          'sidebar-right': 'Panels on the right',
                                          compact: 'Compact commands',
                                        }[layout]
                                      }
                                    </button>
                                  ))
                              : layoutPresets.map((p) => (
                                  <LayoutPresetCard key={p.id} preset={p} onChoose={chooseLayout} />
                                ))}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="actions">
                            <button
                              aria-pressed={panel === 'saved'}
                              onClick={() => setPanel(panel === 'saved' ? 'components' : 'saved')}
                            >
                              Reuse sections
                            </button>
                          </div>
                          <label className="design-search">
                            Search components
                            <input
                              value={query}
                              onChange={(e) => setQuery(e.target.value)}
                              placeholder="Text, navigation, video…"
                            />
                          </label>
                          {panel !== 'saved' && (
                            <label className="dock-category-picker">
                              Component category
                              <select
                                value={category}
                                onChange={(e) => setCategory(e.target.value)}
                              >
                                {dockCategories
                                  .filter((c) => library.some((item) => item.category === c.id))
                                  .map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {site.id === studioInterfaceId && c.id === 'tools'
                                        ? 'Workspace panels'
                                        : c.name}
                                    </option>
                                  ))}
                              </select>
                            </label>
                          )}
                          <div className="canvas-preset-list">
                            {shown.map((entry) => (
                              <div
                                className="dock-component"
                                data-navigation-palette={
                                  entry.kind === 'navigation' ? 'true' : undefined
                                }
                                onPointerDownCapture={() =>
                                  setNavigationIntent(entry.kind === 'navigation')
                                }
                                key={entry.type}
                              >
                                <button
                                  className="dock-drag-card"
                                  draggable
                                  disabled={media.busy}
                                  aria-label={'Drag ' + entry.name}
                                  onClick={() => insert(entry)}
                                  onDragStart={(event) => {
                                    startObjectDrag(event.dataTransfer, site.id, entry.make());
                                  }}
                                >
                                  <span aria-hidden="true">{entry.symbol}</span>
                                  <span>
                                    <strong>{entry.name}</strong>
                                    <small>{entry.description}</small>
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  className="dock-add"
                                  aria-label={'Add ' + entry.name}
                                  title="Add to selected section, or end of page"
                                  onClick={() => insert(entry)}
                                >
                                  +
                                </button>
                                {applicationExamples[entry.type] && (
                                  <ApplicationTemplateAction
                                    path={applicationExamples[entry.type]}
                                  />
                                )}
                              </div>
                            ))}
                          </div>
                          {!shown.length && (
                            <p>
                              No matching components. Save a section as a template to reuse it here.
                            </p>
                          )}
                        </>
                      )}
                      {panel === 'layouts' && (
                        <button className="design-next" onClick={() => setPanel('components')}>
                          Next: add components →
                        </button>
                      )}
                      <details className="design-outline">
                        <summary>Page outline · reorder regions</summary>
                        <Puck.Outline />
                      </details>
                    </aside>
                  </>
                )}
              </StudioBinding>
              <StudioBinding name="canvas-page">
                {' '}
                <div className="design-canvas-column">
                  <div className="design-viewport" ref={viewport}>
                    <div
                      className="browser-frame-size"
                      style={{ width: device * scale, height: frameHeight * scale }}
                    >
                      <div
                        className="browser-frame"
                        style={
                          {
                            width: device,
                            height: frameHeight,
                            '--canvas-frame-height': frameHeight + 'px',
                            transform: `scale(${scale})`,
                          } as CSSProperties
                        }
                      >
                        <div className="browser-address">
                          <span>● ● ●</span>
                          <span>
                            {structure
                              ? 'Structure · content hidden'
                              : title + ' · responsive preview'}
                          </span>
                        </div>
                        <InlineRequestContext.Provider
                          value={{ request: pendingInline, done: () => setPendingInline(null) }}
                        >
                          <Puck.Preview />
                        </InlineRequestContext.Provider>
                      </div>
                    </div>
                  </div>
                </div>
              </StudioBinding>
              <StudioBinding name="canvas-properties">
                {' '}
                {inspectorPresence.mounted && (
                  <aside
                    className="design-inspector"
                    data-focused={focusedDock === 'properties'}
                    onPointerEnter={() => focusDock('properties')}
                    onFocusCapture={() => focusDock('properties')}
                    inert={inspectorPresence.closing}
                    data-closing={inspectorPresence.closing || undefined}
                    aria-label="Design inspector"
                    tabIndex={-1}
                    data-persistent={persistentInspector}
                  >
                    <header className="inspector-header">
                      <h2>
                        {multi.length > 1
                          ? `${multi.length} objects selected`
                          : selected
                            ? library.find((i) => i.type === selected.type)?.name ||
                              (selectedKind
                                ? capabilities[selectedKind].name
                                : 'Component properties')
                            : inspector
                              ? chromePanel === 'header'
                                ? 'Website header'
                                : chromePanel === 'footer'
                                  ? 'Website footer'
                                  : 'Page properties'
                              : 'Properties'}
                      </h2>
                      <button
                        type="button"
                        aria-label="Return to canvas"
                        title="Return to canvas"
                        onClick={closeInspector}
                      >
                        <ArrowLeft size={17} aria-hidden="true" />
                      </button>
                      {selected && (
                        <div
                          className="property-scope-tabs"
                          role="group"
                          aria-label="Component properties"
                        >
                          {(['content', 'layout'] as const).map((scope) => (
                            <button
                              key={scope}
                              aria-pressed={propertyScope === scope}
                              onClick={() => {
                                if (!panelReady()) return;
                                setPropertyScope(scope);
                                if (scope === 'content' && structure) setStructure(false);
                                requestAnimationFrame(() =>
                                  workbench.current
                                    ?.querySelector('.design-inspector')
                                    ?.scrollTo({ top: 0, behavior: 'instant' }),
                                );
                              }}
                            >
                              {scope === 'content' ? 'Content & behavior' : 'Layout & style'}
                            </button>
                          ))}
                        </div>
                      )}
                    </header>
                    <CanvasScopeTrail
                      onSelect={(id) => {
                        if (!panelReady()) return;
                        setMulti([]);
                        insertionIntent.resolve();
                        insertionIntent.endWriter();
                        const current = getPuck(),
                          selector = id ? current.getSelectorForId(id) : null;
                        setPromoted(id || '');
                        current.dispatch({
                          type: 'setUi',
                          ui: { itemSelector: selector || null },
                          recordHistory: false,
                        });
                      }}
                    />
                    {selected?.props.settings.siteHeader && (
                      <button type="button" onClick={() => refreshLinks(selected.props.id)}>
                        Refresh from pages
                      </button>
                    )}
                    {multi.length <= 1 && selectedGroupInfo && selected && (
                      <div className="form-grid page-link-source-controls">
                        <strong>Page source</strong>
                        <label>
                          Items
                          <select
                            aria-label="Page group items"
                            value={selectedGroupInfo.mode}
                            onChange={(e) => {
                              const mode = e.target.value as 'links' | 'previews';
                              refreshLinks(selected.props.id, false, mode);
                            }}
                          >
                            <option value="links">Editable links</option>
                            <option value="previews">Embedded page tiles</option>
                          </select>
                        </label>
                        <label>
                          Pages to include
                          <select
                            value={selectedGroupInfo.parentPath}
                            onChange={(e) =>
                              modifyObject({ settings: { parentPath: e.target.value } })
                            }
                          >
                            <option value="/">Whole website</option>
                            {site.pages
                              .filter((p) => p.path !== '/')
                              .map((p) => (
                                <option key={p.id} value={p.path}>
                                  Inside {p.title}
                                </option>
                              ))}
                          </select>
                        </label>
                        <button type="button" onClick={() => refreshLinks(selected.props.id)}>
                          Refresh from pages
                        </button>
                        <small>
                          Refresh regenerates page labels and adds or removes items. Matching
                          pictures and custom layouts are retained.
                        </small>
                      </div>
                    )}
                    {multi.length > 1 ? (
                      <p>
                        Resize the outer frame to scale selected contents together. Click without
                        Shift to edit one object.
                      </p>
                    ) : selected ? (
                      <>
                        <div className="inspector-selection">
                          <button
                            className="component-actions-trigger"
                            aria-haspopup="menu"
                            onClick={(e) => {
                              const b = e.currentTarget.getBoundingClientRect();
                              menuContextOpen({
                                id: selected.props.id,
                                x: b.left,
                                y: b.bottom,
                              });
                            }}
                          >
                            Actions ⋯
                          </button>
                        </div>

                        {selectedKind &&
                          [
                            'hero',
                            'markdown',
                            'heading',
                            'quote',
                            'callout',
                            'links',
                            'button',
                          ].includes(selectedKind) && (
                            <button
                              className="canvas-writing-shortcut"
                              onClick={() => {
                                if (!panelReady()) return;
                                setStructure(false);
                                const id = selected.props.id;
                                requestAnimationFrame(() => {
                                  const frame =
                                    viewport.current?.querySelector('iframe')?.contentDocument;
                                  const component = frame?.querySelector(
                                    `[data-canvas-component="${CSS.escape(id)}"]`,
                                  );
                                  const trigger = component?.querySelector<HTMLElement>(
                                    '[data-inline-field] [role=button]',
                                  );
                                  trigger?.scrollIntoView({
                                    block: 'nearest',
                                    behavior: 'instant',
                                  });
                                  trigger?.click();
                                });
                              }}
                            >
                              Edit text on the page
                            </button>
                          )}
                        {selected.props.settings?.resourceId && (
                          <a
                            className="button outline"
                            target="_blank"
                            rel="noreferrer"
                            href={
                              '/studio/write?' +
                              new URLSearchParams({
                                site: site.id,
                                source: selected.props.settings.resourceId,
                              })
                            }
                          >
                            Open this section’s entry editor ↗
                          </a>
                        )}
                        {selectedKind &&
                        componentPropertyFields(selectedKind, propertyScope).length === 0 ? (
                          <p>
                            This container has no writing of its own. Select text inside it, or
                            choose Layout &amp; style.
                          </p>
                        ) : (
                          <Puck.Fields key={selectionId + ':' + selectedKind} />
                        )}
                        {selected.props.settings.composedContent && (
                          <p>
                            Title and writing are separate objects inside this section. Select them
                            on the page to edit, move or copy them.
                          </p>
                        )}
                        <p className="inspector-note">
                          You can also right-click the component in the frame. Shift+F10 opens
                          Actions.
                        </p>
                      </>
                    ) : inspector ? (
                      <>
                        {chromePanel !== 'page' && (
                          <div className="form-grid">
                            <p>
                              Website name, description, image and footer text are shared across
                              pages. Menu choices below apply to this page.
                            </p>
                            <label>
                              Website name
                              <input
                                maxLength={100}
                                value={String(root?.siteName || '')}
                                onChange={(e) => rootChange({ siteName: e.target.value })}
                              />
                            </label>
                            {chromePanel === 'header' ? (
                              <>
                                <label>
                                  Website description
                                  <textarea
                                    maxLength={500}
                                    value={String(root?.siteDescription || '')}
                                    onChange={(e) =>
                                      rootChange({ siteDescription: e.target.value })
                                    }
                                  />
                                </label>
                                <ModuleImagePicker
                                  siteId={site.id}
                                  value={root?.siteLogoUrl as string | null}
                                  onChange={(value) => rootChange({ siteLogoUrl: value })}
                                />
                              </>
                            ) : (
                              <label>
                                Footer text
                                <textarea
                                  maxLength={500}
                                  value={String(root?.siteFooter || '')}
                                  onChange={(e) => rootChange({ siteFooter: e.target.value })}
                                />
                              </label>
                            )}
                          </div>
                        )}
                        {chromePanel === 'page' && !editingTemplate && (
                          <>
                            <label>
                              Page name
                              <input
                                value={String(root?.pageName || '')}
                                maxLength={180}
                                onChange={(e) => rootChange({ pageName: e.target.value })}
                              />
                            </label>
                            <label>
                              Page description
                              <textarea
                                value={String(root?.pageDescription || '')}
                                maxLength={500}
                                onChange={(e) => rootChange({ pageDescription: e.target.value })}
                              />
                            </label>
                            <p>
                              Names appear in the page list and browser tab. On-page headings are
                              edited directly in the canvas.
                            </p>
                          </>
                        )}
                        {chromePanel === 'page' && !editingTemplate && pageId && (
                          <PagePresentationEditor
                            site={site}
                            page={{
                              ...site.pages.find((p) => p.id === pageId)!,
                              presentation:
                                root?.pagePresentation as SiteDefinition['pages'][number]['presentation'],
                            }}
                            onChange={(value) => rootChange({ pagePresentation: value })}
                          />
                        )}
                        {onAppearance && (
                          <button
                            onClick={() => {
                              if (!saving && panelReady()) onAppearance(snapshot());
                            }}
                          >
                            {site.id === studioInterfaceId ? 'Editor' : 'Website'} colors &amp;
                            fonts…
                          </button>
                        )}
                        {chromePanel !== 'footer' &&
                          !walkBlocks(fromCanvas(api.appState.data)).some(
                            (b) => b.settings.siteHeader,
                          ) && (
                            <>
                              <label>
                                Website menu
                                <select
                                  value={String(root?.navigationStyle || 'inherit')}
                                  onChange={(e) =>
                                    rootChange({
                                      navigationStyle: e.target
                                        .value as PageFrame['navigationStyle'],
                                    })
                                  }
                                >
                                  {['inherit', ...navigationStyles].map((v) => (
                                    <option key={v} value={v}>
                                      {
                                        {
                                          inherit: 'Use template / website menu',
                                          none: 'No global menu — use docked menus',
                                          top: 'Top navigation',
                                          sidebar: 'Left sidebar',
                                          'sidebar-right': 'Right sidebar',
                                          bottom: 'Bottom navigation',
                                          minimal: 'Collapsible global menu',
                                        }[v]
                                      }
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <details>
                                <summary>Menu links</summary>
                                <NavigationLinksEditor
                                  site={site}
                                  value={root?.navigation}
                                  defaults={
                                    site.templates.find(
                                      (t) =>
                                        t.id ===
                                        site.pages.find((p) => p.id === pageId)?.templateId,
                                    )?.navigation.length
                                      ? site.templates.find(
                                          (t) =>
                                            t.id ===
                                            site.pages.find((p) => p.id === pageId)?.templateId,
                                        )!.navigation
                                      : site.navigation
                                  }
                                  onChange={(navigation) => rootChange({ navigation })}
                                />
                              </details>
                            </>
                          )}
                        {chromePanel !== 'header' && (
                          <>
                            <label>
                              Page footer
                              <select
                                value={String(root?.footerStyle || 'inherit')}
                                onChange={(e) =>
                                  rootChange({
                                    footerStyle: e.target.value as PageFrame['footerStyle'],
                                  })
                                }
                              >
                                <option value="inherit">Use template / website footer</option>
                                <option value="standard">Standard footer</option>
                                <option value="none">No footer — design your own</option>
                              </select>
                            </label>
                          </>
                        )}
                        {chromePanel === 'page' && (
                          <>
                            <label>
                              Content arrangement
                              <select
                                value={String(root?.composition || 'inherit')}
                                onChange={(e) =>
                                  rootChange({
                                    composition: e.target.value as PageFrame['composition'],
                                  })
                                }
                              >
                                <option value="inherit">Use template arrangement</option>
                                <option value="stack">Vertical scrolling</option>
                                <option value="magazine">Magazine</option>
                                <option value="dashboard">Dashboard grid</option>
                              </select>
                            </label>
                            {mode !== 'content' && (
                              <button onClick={() => setPanel('layouts')}>
                                Choose a layout preset
                              </button>
                            )}
                            <button
                              onClick={() => {
                                if (panelReady())
                                  onApply(
                                    getPuck().appState.data,
                                    fromCanvas(getPuck().appState.data),
                                    'page',
                                  );
                              }}
                            >
                              Save page as reusable template
                            </button>
                          </>
                        )}
                      </>
                    ) : (
                      <div className="inspector-empty">
                        <p>
                          Select a component to see its properties. Click again to enter a group, or
                          click text to write.
                        </p>
                      </div>
                    )}
                  </aside>
                )}
              </StudioBinding>
            </StudioSurface>{' '}
            {menu && !saving && mode !== 'design' && (
              <>
                <div className="design-menu-dismiss" onPointerDown={closeMenu} />
                <div
                  ref={menuElement}
                  role="menu"
                  aria-label="Component actions"
                  className="design-context-menu"
                  style={{
                    left: Math.max(8, Math.min(menu.x, window.innerWidth - 264)),
                    top: Math.max(
                      8,
                      Math.min(menu.y, window.innerHeight - Math.min(500, window.innerHeight - 16)),
                    ),
                    maxHeight: Math.min(500, window.innerHeight - 16),
                    overflowY: 'auto',
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' || e.key === 'Tab') {
                      e.preventDefault();
                      e.stopPropagation();
                      e.nativeEvent.stopImmediatePropagation();
                      closeMenu();
                      const trigger =
                        workbench.current?.querySelector<HTMLButtonElement>(
                          '.component-actions-trigger',
                        ) || null;
                      const available = trigger && !trigger.closest('[inert]') ? trigger : null;
                      if (e.key === 'Tab') focusOutsideMenu(available, e.shiftKey);
                      else
                        requestAnimationFrame(() => {
                          const restored = workbench.current?.querySelector<HTMLButtonElement>(
                            '.component-actions-trigger',
                          );
                          window.focus();
                          (restored || workbench.current)?.focus({ preventScroll: true });
                        });
                    }
                    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
                      e.preventDefault();
                      const buttons = Array.from(
                        e.currentTarget.querySelectorAll<HTMLButtonElement>(
                          'button:not(:disabled)',
                        ),
                      );
                      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
                      buttons[
                        e.key === 'Home'
                          ? 0
                          : e.key === 'End'
                            ? buttons.length - 1
                            : (index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) %
                              buttons.length
                      ]?.focus();
                    }
                  }}
                >
                  {menuButtons}
                </div>
              </>
            )}
          </div>
        </InlineEditingContext.Provider>
      </CanvasSelectionContext.Provider>
    </CanvasMediaContext.Provider>
  );
  return (
    <CanvasResizeContext.Provider
      value={{
        start: () => !media.busy && panelReady(),
        select: (id) => {
          const current = getPuck(),
            selector = current.getSelectorForId(id);
          if (selector) {
            setPromoted(id);
            current.dispatch({
              type: 'setUi',
              ui: { itemSelector: selector },
              recordHistory: false,
            });
          }
        },
        move: (id, wrapPosition) =>
          modifyObject({ settings: { wrapPosition, textWrap: 'tight' } }, false, id),
        selected: multi,
        sizeOf: (id) => getPuck().getItemById(id)?.props.settings?.sizing,
        commit: (id, sizing, related, wrapPosition) => {
          const apply = () => {
            const current = getPuck();
            const changes = { ...related, [id]: sizing };
            const visit = (items: SiteBlock[]): SiteBlock[] =>
              items.map((b) => ({
                ...b,
                settings:
                  b.id in changes
                    ? {
                        ...b.settings,
                        sizing: changes[b.id],
                        ...(b.id === id && wrapPosition ? { wrapPosition } : {}),
                      }
                    : b.settings,
                children: visit(b.children),
              }));
            current.dispatch({
              type: 'setData',
              data: replaceCanvasBlocks(
                current.appState.data,
                visit(fromCanvas(current.appState.data)),
              ),
              recordHistory: true,
            });
            setPendingPlacement({ id });
          };
          if (saving || !historySettled())
            setHistoryCommands((commands) => [...commands, { apply }]);
          else apply();
        },
      }}
    >
      <CanvasObjectCommitContext.Provider value={commitObject}>
        <CanvasInsertContext.Provider
          value={{
            siteId: site.id,
            dismiss: () => setObjectMenu(null),
          }}
        >
          {canvasWorkbench}
        </CanvasInsertContext.Provider>
      </CanvasObjectCommitContext.Provider>
    </CanvasResizeContext.Provider>
  );
  function menuContextOpen(value: MenuState) {
    menuContext.open(value);
  }
}

function CanvasImageField({
  siteId,
  value,
  onChange,
}: {
  siteId: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const get = useGetPuck();
  return (
    <ModuleImagePicker
      siteId={siteId}
      value={value}
      onChange={(url) => {
        const current = get(),
          item = current.selectedItem;
        if (url && item && ['links', 'button'].includes(libraryKind(item.type))) {
          const result = placeCanvasMedia(
            current.appState.data,
            { id: item.props.id, position: 'replace' },
            [{ kind: 'image', url, name: 'Image' }],
          );
          current.dispatch({ type: 'setData', data: result.data, recordHistory: true });
        } else onChange(url);
      }}
    />
  );
}
function CanvasLinkField({
  site,
  value,
  onChange,
}: {
  site: SiteDefinition;
  value: string;
  onChange: (value: string) => void;
}) {
  const api = usePuck<DesignConfig>(),
    get = useGetPuck();
  const selected = api.selectedItem;
  const kind = selected && libraryKind(selected.type);
  if (kind === 'embed' || kind === 'webpage')
    return (
      <label>
        HTTPS media or webpage address
        <input value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
    );
  return (
    <SiteLinkPicker
      site={site}
      value={
        selected?.props.settings?.embedSite &&
        kind !== 'page-embed' &&
        value.startsWith('/sites/' + selected.props.settings.embedSite)
          ? value.slice(('/sites/' + selected.props.settings.embedSite).length) || '/'
          : value
      }
      pageId={selected?.props.settings?.pageId}
      allowWebsites
      targetSite={selected?.props.settings?.embedSite}
      onChange={(href, pageId, targetSite) => {
        const current = get(),
          item = current.selectedItem,
          selector = item && current.getSelectorForId(item.props.id);
        if (!item || !selector) {
          onChange(href);
          return;
        }
        const settings = { ...item.props.settings };
        if (targetSite && targetSite !== site.id) {
          settings.embedSite = targetSite;
          if (kind !== 'page-embed' && href.startsWith('/'))
            href = '/sites/' + targetSite + (href === '/' ? '' : href);
        } else delete settings.embedSite;
        if (pageId) {
          settings.pageId = pageId;
          if (kind === 'page-embed') settings.embedSite = site.id;
        } else delete settings.pageId;
        api.dispatch({
          type: 'replace',
          destinationZone: selector.zone || 'root:default-zone',
          destinationIndex: selector.index,
          data: { ...item, props: { ...item.props, href, settings } },
        });
      }}
    />
  );
}
function CanvasFields({ fields }: { fields: Partial<Record<string, ReactNode>> }) {
  const { propertyScope } = useContext(CanvasViewContext);
  const api = usePuck<DesignConfig>();
  const kind = api.selectedItem && libraryKind(api.selectedItem.type);
  const allowed = kind ? componentPropertyFields(kind, propertyScope) : [];
  return (
    <>
      {Object.entries(fields)
        .filter(([key]) => key !== 'children')
        .map(([key, field]) => (
          <div
            key={key}
            className="canvas-property"
            data-property-field={key}
            hidden={
              !allowed.includes(key) ||
              (!!api.selectedItem?.props.settings.textStyle &&
                ['title', 'text'].includes(key) &&
                key !== textField({ ...api.selectedItem.props, kind: kind! })) ||
              (!!api.selectedItem?.props.settings.composedContent &&
                ['title', 'text'].includes(key))
            }
          >
            {field}
          </div>
        ))}
    </>
  );
}
function CanvasSettings(props: React.ComponentProps<typeof ModuleSettingsEditor>) {
  const { propertyScope } = useContext(CanvasViewContext);
  const api = usePuck<DesignConfig>();
  let targets: { id: string; title: string }[] = [];
  try {
    targets = addressableBlocks(fromCanvas(api.appState.data))
      .filter((b) => b.kind !== 'button')
      .map((b) => ({ id: b.id, title: b.title || capabilities[b.kind].name }));
  } catch {}
  return (
    <ModuleSettingsEditor
      {...props}
      contentOnly={propertyScope === 'content'}
      layoutOnly={propertyScope === 'layout'}
      appearanceExpanded={propertyScope === 'layout'}
      targets={targets}
      navigation={api.appState.data.root.props?.navigation ?? props.navigation}
    />
  );
}

function pageInformation(
  data: Data,
  id?: string,
  editingTemplate = false,
): Pick<CanvasResult, 'pageInfo' | 'siteInfo' | 'presentation'> {
  const root = data.root.props;
  const info =
    typeof root?.siteName === 'string'
      ? {
          siteInfo: {
            name: root.siteName,
            description: String(root.siteDescription || ''),
            logoUrl: (root.siteLogoUrl as string | null) || undefined,
            footer: String(root.siteFooter || ''),
          },
        }
      : {};
  if (!id || editingTemplate || typeof root?.pageName !== 'string') return info;
  return {
    ...info,
    presentation: root.pagePresentation as SiteDefinition['pages'][number]['presentation'],
    pageInfo: {
      id,
      title: root.pageName,
      description: String(root.pageDescription || ''),
    },
  };
}
function readRecovery(key?: string): null | { base: string; data: Data } {
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const item = JSON.parse(raw);
    if (
      !Number.isFinite(item.expires) ||
      item.expires < Date.now() ||
      typeof item.base !== 'string'
    ) {
      localStorage.removeItem(key);
      return null;
    }
    fromCanvas(item.data);
    canvasFrame(item.data);
    return item;
  } catch {
    return null;
  }
}
