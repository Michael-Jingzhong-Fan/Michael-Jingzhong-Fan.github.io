'use client';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from 'react';
import { Puck, Drawer, useGetPuck, usePuck, type Config, type Slot } from '@puckeditor/core';
import '@puckeditor/core/no-external.css';
import { SiteFrame } from './site-frame';
import { PageSurface } from './page-surface';
import {
  siteChrome,
  siteBase,
  type SiteBlock,
  type SiteDefinition,
  type PageFrame,
} from '@/lib/site-builder';
import { navigationStyles, type ModuleSettings, type DockEdge } from '@/lib/site-modules';
import {
  capturePagePreset,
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
  fromCanvas,
  canvasFrame,
  encodeCanvasBlocks,
  type CanvasData as Data,
} from '@/lib/visual-adapter';
import { SitePrimitive } from './site-primitives';
import { ModuleSettingsEditor, ModuleImagePicker } from './module-settings';

type Props = Omit<SiteBlock, 'kind' | 'children' | 'id'> & { children: Slot };
type Components = Record<string, Props>;
type DesignConfig = Config<{ components: Components; root: Root }>;
type Root = {
  top: Slot;
  left: Slot;
  right: Slot;
  bottom: Slot;
  navigationStyle: PageFrame['navigationStyle'];
  composition: PageFrame['composition'];
};
export type CanvasResult = {
  blocks: SiteBlock[];
  frame: PageFrame;
  preset?: SiteDefinition['templates'][number];
};
type MenuState = { id: string; x: number; y: number };
const MenuContext = createContext({
  open: (_menu: MenuState) => {
    void _menu;
  },
  close: () => {},
});
function CanvasFrameEvents({ children }: { children: ReactNode }) {
  const menu = useContext(MenuContext);
  const root = usePuck<DesignConfig>().appState.data.root.props;
  const left = Array.isArray(root?.left) && root.left.length > 0;
  const right = Array.isArray(root?.right) && root.right.length > 0;
  return (
    <div
      className={`canvas-page ${left ? '' : 'empty-edge-left'} ${right ? '' : 'empty-edge-right'}`}
      style={
        {
          '--surface-left-size': left ? '220px' : '42px',
          '--surface-right-size': right ? '220px' : '42px',
        } as CSSProperties
      }
      onClickCapture={(e) => {
        if ((e.target as HTMLElement).closest('a')) e.preventDefault();
      }}
      onContextMenuCapture={(e) => {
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
          id,
          x: (bounds?.left || 0) + e.clientX * scale,
          y: (bounds?.top || 0) + e.clientY * scale,
        });
      }}
    >
      {children}
    </div>
  );
}
function ContextOverlay({ children, componentId }: { children: ReactNode; componentId: string }) {
  const menu = useContext(MenuContext);
  function open(e: React.MouseEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    const frame = e.currentTarget.ownerDocument.defaultView
      ?.frameElement as HTMLIFrameElement | null;
    const bounds = frame?.getBoundingClientRect();
    const scale = bounds && frame ? bounds.width / frame.offsetWidth : 1;
    menu.open({
      id: componentId,
      x: (bounds?.left || 0) + e.clientX * scale,
      y: (bounds?.top || 0) + e.clientY * scale,
    });
  }
  return (
    <div
      className="canvas-component-overlay"
      data-canvas-component={componentId}
      onContextMenu={open}
    >
      {children}
    </div>
  );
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
  if (block.kind === 'layout')
    return (
      <section
        className={`module-layout module-columns-${block.settings.columns || 2} gap-${block.settings.gap || 'medium'} ratio-${block.settings.ratio || 'even'} module-width-${block.settings.width || 'wide'}`}
      >
        {children}
      </section>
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
  return (
    <SitePrimitive
      block={block}
      name={site.name}
      base={siteBase(site.id, true)}
      navigation={navigation}
      editing
    />
  );
}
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
  const api = usePuck<DesignConfig>();
  const zone = api.getSelectorForId(props.id)?.zone;
  const edge = zone?.startsWith('root:') ? zone.slice(5) : '';
  const settings =
    kind === 'navigation'
      ? {
          ...props.settings,
          navigationEdge: dockEdges.includes(edge as DockEdge)
            ? (edge as DockEdge)
            : ('flow' as const),
        }
      : props.settings;
  return (
    <div className="canvas-module" data-canvas-component={props.id}>
      <ModuleContent
        block={{ ...props, settings, kind, children: [] }}
        site={site}
        navigation={navigation}
      >
        {children}
      </ModuleContent>
    </div>
  );
}
function InheritedContent({
  blocks,
  site,
  navigation,
}: {
  blocks: SiteBlock[];
  site: SiteDefinition;
  navigation: SiteDefinition['navigation'];
}) {
  return (
    <>
      {blocks.map((b) => (
        <ModuleContent key={b.id} block={b} site={site} navigation={navigation}>
          <div className="site-composition composition-nested">
            <InheritedContent blocks={b.children} site={site} navigation={navigation} />
          </div>
        </ModuleContent>
      ))}
    </>
  );
}
export default function VisualCanvas({
  site,
  blocks,
  title,
  onApply,
  onClose,
  templateId = '',
  frame = { navigationStyle: 'inherit', composition: 'inherit' },
  editingTemplate = false,
}: {
  site: SiteDefinition;
  blocks: SiteBlock[];
  title: string;
  onApply: (result: CanvasResult) => void;
  onClose: () => void;
  templateId?: string;
  frame?: PageFrame;
  editingTemplate?: boolean;
}) {
  const initial = useMemo(() => toCanvas(blocks, frame), [blocks, frame]);
  const library = useMemo(() => libraryForSite(site), [site]);
  const [menu, setMenu] = useState<MenuState | null>(null),
    [error, setError] = useState('');
  const menuContext = useMemo(() => ({ open: setMenu, close: () => setMenu(null) }), []);
  const inherited = site.templates.find((t) => t.id === templateId);
  const navigation = inherited?.navigation.length ? inherited.navigation : site.navigation;
  const config = useMemo<DesignConfig>(() => {
    const components: DesignConfig['components'] = {};
    for (const entry of library) {
      const { id: _id, kind: _kind, ...defaults } = entry.make();
      void _id;
      void _kind;
      const kind = entry.kind;
      components[entry.type] = {
        label: entry.name,
        defaultProps: { ...defaults, children: encodeCanvasBlocks(defaults.children) },
        fields: {
          title: { type: 'text', label: 'Title' },
          text: {
            type: 'textarea',
            label: 'Text / Markdown',
            visible: !['layout', 'navigation'].includes(kind),
          },
          href: { type: 'text', label: 'Link', visible: ['hero', 'links'].includes(kind) },
          imageUrl: {
            type: 'custom',
            label: 'Photograph / poster',
            visible: ['hero', 'image', 'product', 'video'].includes(kind),
            render: ({ value, onChange }) => (
              <ModuleImagePicker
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
            visible: ['hero', 'collection', 'navigation'].includes(kind),
            options: [
              {
                label: kind === 'navigation' ? 'Horizontal links' : 'Split / cards',
                value: 'grid',
              },
              { label: kind === 'navigation' ? 'Vertical links' : 'Text / list', value: 'list' },
            ],
          },
          settings: {
            type: 'custom',
            label: 'Component settings',
            visible: ['layout', 'navigation', 'video', 'spreadsheet', 'call', 'product'].includes(
              kind,
            ),
            render: ({ value, onChange }) => (
              <ModuleSettingsEditor
                siteId={site.id}
                kind={kind}
                value={value as ModuleSettings}
                onChange={onChange}
              />
            ),
          },
          children: { type: 'slot', visible: false },
        },
        render: ({ children: Children, ...props }) => (
          <CanvasModule {...props} kind={kind} site={site} navigation={navigation}>
            {kind === 'layout' && <Children className="site-composition composition-nested" />}
          </CanvasModule>
        ),
        resolveData: (data, { trigger }) => {
          if (trigger !== 'insert') return data;
          const children = fromCanvas({ root: { props: {} }, content: data.props.children || [] });
          return {
            ...data,
            props: {
              ...data.props,
              children: encodeCanvasBlocks(freshBlocks(children)),
              settings:
                kind === 'call'
                  ? { ...data.props.settings, callRoom: 'room-' + data.props.id }
                  : data.props.settings,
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
        },
        fields: {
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
        render: ({
          top: Top,
          left: Left,
          right: Right,
          bottom: Bottom,
          navigationStyle,
          composition,
          children,
        }) => {
          const effective = {
            ...site,
            navigation,
            theme: {
              ...site.theme,
              navigationStyle:
                navigationStyle === 'inherit'
                  ? inherited?.navigationStyle && inherited.navigationStyle !== 'inherit'
                    ? inherited.navigationStyle
                    : site.theme.navigationStyle
                  : navigationStyle,
            },
          };
          const edge = (position: DockEdge, Content: typeof Top) => (
            <div className={`frame-drop frame-drop-${position}`}>
              <span className="frame-drop-label">{position} navigation · snap here</span>
              <Content
                allow={library.filter((i) => i.kind === 'navigation').map((i) => i.type)}
                minEmptyHeight={position === 'left' || position === 'right' ? 180 : 44}
                data-frame-edge={position}
                aria-label={`Drop ${position} navigation`}
              />
            </div>
          );
          return (
            <CanvasFrameEvents>
              <SiteFrame
                site={{ ...siteChrome(effective), rules: [] }}
                base={siteBase(site.id, true)}
              >
                <PageSurface
                  editing
                  top={edge('top', Top)}
                  left={edge('left', Left)}
                  right={edge('right', Right)}
                  bottom={edge('bottom', Bottom)}
                >
                  {inherited && inherited.blocks.length > 0 && (
                    <div className="inherited-design">
                      <span>Shared template: {inherited.name} · edit in Templates</span>
                      <InheritedContent
                        blocks={inherited.blocks}
                        site={site}
                        navigation={navigation}
                      />
                    </div>
                  )}
                  <div
                    className={`canvas-composition composition-${composition === 'inherit' ? inherited?.composition || 'stack' : composition}`}
                  >
                    {children}
                  </div>
                </PageSurface>
              </SiteFrame>
            </CanvasFrameEvents>
          );
        },
      },
    };
  }, [library, site, navigation, inherited, frame.navigationStyle, frame.composition]);
  function apply(data: Data, presetBlocks?: SiteBlock[], scope: 'page' | 'section' = 'section') {
    try {
      const name = presetBlocks
        ? window.prompt('Name this reusable template', title + ' preset')
        : null;
      if (presetBlocks && !name) return;
      if (name && (name.trim().length < 1 || name.trim().length > 100))
        throw Error('Use a template name from 1 to 100 characters');
      const result: CanvasResult = { blocks: fromCanvas(data), frame: canvasFrame(data) };
      if (presetBlocks) {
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
      <MenuContext.Provider value={menuContext}>
        {error && (
          <p role="alert" className="design-error">
            {error}
          </p>
        )}
        <Puck
          config={config}
          data={initial}
          iframe={{ enabled: true }}
          height="auto"
          dnd={{ behavior: 'static', enableDragHandle: true }}
          overrides={{ componentOverlay: ContextOverlay }}
        >
          <Workbench
            title={title}
            library={library}
            initial={initial}
            onApply={apply}
            onClose={onClose}
            menu={menu}
            closeMenu={() => setMenu(null)}
            editingTemplate={editingTemplate}
          />
        </Puck>
      </MenuContext.Provider>
    </section>
  );
}

function Workbench({
  title,
  library,
  initial,
  onApply,
  onClose,
  menu,
  closeMenu,
  editingTemplate,
}: {
  title: string;
  library: LibraryItem[];
  initial: Data;
  onApply: (d: Data, preset?: SiteBlock[], scope?: 'page' | 'section') => void;
  onClose: () => void;
  menu: MenuState | null;
  closeMenu: () => void;
  editingTemplate: boolean;
}) {
  const api = usePuck<DesignConfig>(),
    getPuck = useGetPuck();
  const menuContext = useContext(MenuContext);
  const [panel, setPanel] = useState('layouts'),
    [category, setCategory] = useState('structure'),
    [query, setQuery] = useState(''),
    [inspector, setInspector] = useState(true),
    [device, setDevice] = useState(() => (window.innerWidth < 680 ? 390 : 1120)),
    [available, setAvailable] = useState(700);
  const viewport = useRef<HTMLDivElement>(null),
    menuElement = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) =>
      setAvailable(Math.max(250, entries[0].contentRect.width - 32)),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!menu) return;
    const current = getPuck(),
      selector = current.getSelectorForId(menu.id);
    if (selector) current.dispatch({ type: 'setUi', ui: { itemSelector: selector } });
    menuElement.current?.querySelector<HTMLButtonElement>('button')?.focus();
  }, [menu, getPuck]);
  useEffect(() => {
    const prevent = (e: BeforeUnloadEvent) => {
      if (hasChanges()) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  });
  function hasChanges() {
    try {
      return (
        JSON.stringify(fromCanvas(getPuck().appState.data)) !==
          JSON.stringify(fromCanvas(initial)) ||
        JSON.stringify(canvasFrame(getPuck().appState.data)) !==
          JSON.stringify(canvasFrame(initial))
      );
    } catch {
      return true;
    }
  }
  function close() {
    if (!hasChanges() || window.confirm('Discard unapplied design changes?')) onClose();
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
  function chooseLayout(id: string) {
    if (
      !window.confirm(
        'Replace the editable page regions with this preset? Your current design is kept until you apply and save.',
      )
    )
      return;
    const preset = layoutPresets.find((p) => p.id === id)!.build();
    api.dispatch({
      type: 'setData',
      data: toCanvas(preset.blocks, preset.frame),
      recordHistory: true,
    });
    setPanel('components');
  }
  function insert(entry: LibraryItem) {
    const current = getPuck();
    const selected = current.selectedItem;
    const zone =
      selected && libraryKind(selected.type) === 'layout'
        ? selected.props.id + ':children'
        : 'root:default-zone';
    const count =
      zone === 'root:default-zone'
        ? current.appState.data.content.length
        : selected?.props.children?.length || 0;
    const id = 'part-' + crypto.randomUUID();
    api.dispatch({
      type: 'insert',
      id,
      componentType: entry.type,
      destinationZone: zone,
      destinationIndex: count,
    });
    api.resolveDataById(id, 'insert');
  }
  function target() {
    const current = getPuck();
    const id = menu?.id || current.selectedItem?.props.id;
    if (!id) return null;
    const selector = current.getSelectorForId(id);
    const node = current.getItemById(id);
    return selector && node ? { current, id, selector, node } : null;
  }
  function action(name: string) {
    const t = target();
    if (!t) return;
    const { selector, node, current } = t;
    const zone = selector.zone || 'root:default-zone';
    if (name === 'configure') {
      setInspector(true);
      setTimeout(
        () =>
          document
            .querySelector<HTMLElement>('.design-inspector input,.design-inspector textarea')
            ?.focus(),
        0,
      );
    }
    if (name === 'duplicate')
      api.dispatch({ type: 'duplicate', sourceZone: zone, sourceIndex: selector.index });
    if (name === 'delete') api.dispatch({ type: 'remove', zone, index: selector.index });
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
    if (name === 'preset') {
      const block = fromCanvas({ root: { props: {} }, content: [node] });
      onApply(current.appState.data, block);
    }
    if (name.startsWith('snap-')) {
      const edge = name.slice(5);
      const destination = edge === 'flow' ? 'root:default-zone' : 'root:' + edge;
      const existing =
        edge === 'flow' ? current.appState.data.content : current.appState.data.root.props?.[edge];
      if (zone !== destination)
        api.dispatch({
          type: 'move',
          sourceIndex: selector.index,
          sourceZone: zone,
          destinationZone: destination,
          destinationIndex: Array.isArray(existing) ? existing.length : 0,
        });
    }
    closeMenu();
  }
  const historyReady =
    JSON.stringify(api.history.histories[api.history.index]?.state?.data) ===
    JSON.stringify(api.appState.data);
  const selected = api.selectedItem;
  const selectedKind = selected ? libraryKind(selected.type) : null;
  const scale = Math.min(1, available / device);
  const root = api.appState.data.root.props;
  const shown = library.filter(
    (i) =>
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
      <button role="menuitem" disabled={!historyReady} onClick={() => action('duplicate')}>
        Duplicate
      </button>
      <button role="menuitem" disabled={!historyReady} onClick={() => action('up')}>
        Move earlier
      </button>
      <button role="menuitem" disabled={!historyReady} onClick={() => action('down')}>
        Move later
      </button>
      {selectedKind === 'navigation' && (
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
      <hr />
      <button role="menuitem" onClick={() => action('preset')}>
        Save as reusable section
      </button>
      <button role="menuitem" className="danger" onClick={() => action('delete')}>
        Remove component
      </button>
    </>
  );
  return (
    <div
      className="design-workbench"
      onKeyDown={(e) => {
        if (e.key === 'Escape') closeMenu();
        if (e.shiftKey && e.key === 'F10' && selected) {
          e.preventDefault();
          document.querySelector<HTMLButtonElement>('.component-actions-trigger')?.click();
        }
      }}
    >
      <header className="design-toolbar">
        <div>
          <span className="eyebrow">{editingTemplate ? 'TEMPLATE DESIGNER' : 'PAGE DESIGNER'}</span>
          <h1>{title}</h1>
        </div>
        <div className="design-toolbar-actions">
          <button
            onClick={() => api.history.back()}
            disabled={!api.history.hasPast || !historyReady}
          >
            ↶ Undo
          </button>
          <button
            onClick={() => api.history.forward()}
            disabled={!api.history.hasFuture || !historyReady}
          >
            ↷ Redo
          </button>
          <button onClick={close}>Return to workshop</button>
          <button className="design-primary" onClick={() => onApply(getPuck().appState.data)}>
            Apply canvas to site draft
          </button>
        </div>
      </header>
      <div className="design-help">
        Choose a layout → drag components into the frame → right-click to configure, duplicate or
        snap. Apply updates a private draft.
      </div>
      <div className="design-workspace">
        <aside className="design-library" aria-label="Component dock">
          <div className="design-steps" role="tablist" aria-label="Design workflow">
            {[
              ['layouts', '1 · Layout'],
              ['components', '2 · Add'],
              ['saved', '3 · Reuse'],
            ].map(([id, label]) => (
              <button key={id} role="tab" aria-selected={panel === id} onClick={() => setPanel(id)}>
                {label}
              </button>
            ))}
          </div>
          {panel === 'layouts' ? (
            <>
              <h2>Start with the shape</h2>
              <p>Pick a frame. Change its menus and boxes afterward.</p>
              <div className="layout-gallery">
                {layoutPresets.map((p) => (
                  <button key={p.id} className="layout-preset" onClick={() => chooseLayout(p.id)}>
                    <span className={'layout-diagram diagram-' + p.diagram} aria-hidden="true">
                      <i />
                      <i />
                      <i />
                      <i />
                    </span>
                    <strong>{p.name}</strong>
                    <small>{p.description}</small>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <h2>{panel === 'saved' ? 'Your reusable sections' : 'Drag a component'}</h2>
              <label className="design-search">
                Search components
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Text, navigation, video…"
                />
              </label>
              {panel !== 'saved' && (
                <div className="dock-categories">
                  {dockCategories.map((c) => (
                    <button
                      key={c.id}
                      aria-pressed={category === c.id}
                      onClick={() => setCategory(c.id)}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              )}
              <p>
                {panel === 'saved'
                  ? 'Build a design, then save it as a reusable template or section.'
                  : dockCategories.find((c) => c.id === category)?.hint}
              </p>
              <Drawer>
                {shown.map((entry, i) => (
                  <div className="dock-component" key={entry.type}>
                    <Drawer.Item name={entry.type} index={i} label={entry.name}>
                      {() => (
                        <div className="dock-drag-card">
                          <span aria-hidden="true">{entry.symbol}</span>
                          <div>
                            <strong>{entry.name}</strong>
                            <small>{entry.description}</small>
                          </div>
                          <span aria-hidden="true">⠿</span>
                        </div>
                      )}
                    </Drawer.Item>
                    <button
                      type="button"
                      className="dock-add"
                      aria-label={'Add ' + entry.name}
                      title="Add to selected section, or end of page"
                      onClick={() => insert(entry)}
                    >
                      +
                    </button>
                  </div>
                ))}
              </Drawer>
              {!shown.length && (
                <p>No matching components. Save a section as a template to reuse it here.</p>
              )}
            </>
          )}
          <details className="design-outline">
            <summary>Page outline · reorder regions</summary>
            <Puck.Outline />
          </details>
        </aside>
        <div className="design-canvas-column">
          <div className="device-toolbar">
            <span>Page frame</span>
            <div aria-label="Canvas viewport">
              {[
                [1120, 'Desktop'],
                [768, 'Tablet'],
                [390, 'Mobile'],
              ].map(([width, label]) => (
                <button
                  key={width}
                  aria-pressed={device === width}
                  onClick={() => setDevice(Number(width))}
                >
                  {label}
                </button>
              ))}
            </div>
            <button onClick={() => setInspector((v) => !v)} aria-expanded={inspector}>
              Inspector
            </button>
          </div>
          <div className="design-viewport" ref={viewport}>
            <div
              className="browser-frame-size"
              style={{ width: device * scale, height: 880 * scale }}
            >
              <div
                className="browser-frame"
                style={{ width: device, height: 880, transform: `scale(${scale})` }}
              >
                <div className="browser-address">
                  <span>● ● ●</span>
                  <span>{title} · responsive preview</span>
                </div>
                <Puck.Preview />
              </div>
            </div>
          </div>
          <div className="canvas-bottom-help">
            Menus snap to labelled frame edges. Content snaps between components or inside a
            section. Use + or Actions for keyboard/touch placement.
          </div>
        </div>
        {inspector && (
          <aside className="design-inspector" aria-label="Design inspector">
            <h2>{selected ? 'Configure component' : 'Page frame'}</h2>
            {selected ? (
              <>
                <div className="inspector-selection">
                  <strong>
                    {library.find((i) => i.type === selected.type)?.name || selected.type}
                  </strong>
                  <button
                    className="component-actions-trigger"
                    aria-haspopup="menu"
                    onClick={(e) => {
                      const b = e.currentTarget.getBoundingClientRect();
                      menuContextOpen({ id: selected.props.id, x: b.left, y: b.bottom });
                    }}
                  >
                    Actions ⋯
                  </button>
                </div>
                <Puck.Fields />
                <p className="inspector-note">
                  You can also right-click the component in the frame. Shift+F10 opens Actions.
                </p>
              </>
            ) : (
              <>
                <p>
                  Start with a layout, then drag in menus and content. Click a component to select
                  it; right-click for actions.
                </p>
                <label>
                  Website menu
                  <select
                    value={String(root?.navigationStyle || 'inherit')}
                    onChange={(e) =>
                      rootChange({
                        navigationStyle: e.target.value as PageFrame['navigationStyle'],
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
                <label>
                  Content arrangement
                  <select
                    value={String(root?.composition || 'inherit')}
                    onChange={(e) =>
                      rootChange({ composition: e.target.value as PageFrame['composition'] })
                    }
                  >
                    <option value="inherit">Use template arrangement</option>
                    <option value="stack">Vertical scrolling</option>
                    <option value="magazine">Magazine</option>
                    <option value="dashboard">Dashboard grid</option>
                  </select>
                </label>
                <button onClick={() => setPanel('layouts')}>Choose a layout preset</button>
                <button
                  onClick={() =>
                    onApply(getPuck().appState.data, fromCanvas(getPuck().appState.data), 'page')
                  }
                >
                  Save page as reusable template
                </button>
              </>
            )}
          </aside>
        )}
      </div>
      {menu && (
        <>
          <div className="design-menu-dismiss" onPointerDown={closeMenu} />
          <div
            ref={menuElement}
            role="menu"
            aria-label="Component actions"
            className="design-context-menu"
            style={{
              left: Math.max(8, Math.min(menu.x, window.innerWidth - 264)),
              top: Math.max(8, Math.min(menu.y, window.innerHeight - 410)),
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' || e.key === 'Tab') {
                e.preventDefault();
                closeMenu();
              }
              if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
                e.preventDefault();
                const buttons = Array.from(
                  e.currentTarget.querySelectorAll<HTMLButtonElement>('button'),
                );
                const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
                buttons[
                  e.key === 'Home'
                    ? 0
                    : e.key === 'End'
                      ? buttons.length - 1
                      : (index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
                ]?.focus();
              }
            }}
          >
            {menuButtons}
          </div>
        </>
      )}
    </div>
  );
  function menuContextOpen(value: MenuState) {
    menuContext.open(value);
  }
}
