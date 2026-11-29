'use client';
import { useMemo, useRef, useState } from 'react';
import { SiteFrame } from './site-frame';
import { siteChrome, siteBase } from '@/lib/site-builder';
import { Puck, useGetPuck, type Config, type Data, type Slot } from '@puckeditor/core';
import '@puckeditor/core/no-external.css';
import { blockKinds, newBlock, type SiteBlock, type SiteDefinition } from '@/lib/site-builder';
import { moduleCatalog, type ModuleSettings } from '@/lib/site-modules';
import { toCanvas, fromCanvas } from '@/lib/visual-adapter';
import { SitePrimitive } from './site-primitives';
import { ModuleSettingsEditor, ModuleImagePicker } from './module-settings';
type Props = Omit<SiteBlock, 'kind' | 'children' | 'id'> & { children: Slot };
type Components = Record<SiteBlock['kind'], Props>;
function ApplyCanvasButton({ onApply }: { onApply: (data: Data) => void }) {
  // Read the editor store at click time: a cached onChange payload can miss
  // nested slot updates even while the canvas itself displays the new text.
  const getPuck = useGetPuck();
  return (
    <button type="button" onClick={() => onApply(getPuck().appState.data)}>
      Apply canvas to site draft
    </button>
  );
}
export default function VisualCanvas({
  site,
  blocks,
  title,
  onApply,
  onClose,
  templateId = '',
}: {
  site: SiteDefinition;
  blocks: SiteBlock[];
  title: string;
  onApply: (blocks: SiteBlock[]) => void;
  onClose: () => void;
  templateId?: string;
}) {
  const initial = useMemo(() => toCanvas(blocks), [blocks]);
  const [error, setError] = useState('');
  const changed = useRef(false);
  const config = useMemo<Config<Components>>(() => {
    const components = {} as Config<Components>['components'];
    for (const kind of blockKinds) {
      const { id: _id, kind: _kind, ...defaults } = newBlock(kind);
      void _id;
      void _kind;
      const descriptor = moduleCatalog.find((m) => m.kind === kind)!;
      components[kind] = {
        label: descriptor.name,
        defaultProps: { ...defaults, children: [] },
        fields: {
          title: { type: 'text', label: 'Title' },
          text: { type: 'textarea', label: 'Text / Markdown' },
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
              { label: 'Split / cards', value: 'grid' },
              { label: 'Text / list', value: 'list' },
            ],
          },
          settings: {
            type: 'custom',
            label: 'Module settings',
            visible: ['layout', 'video', 'spreadsheet', 'call', 'product'].includes(kind),
            render: ({ value, onChange }) => (
              <ModuleSettingsEditor
                siteId={site.id}
                kind={kind}
                value={value as ModuleSettings}
                onChange={onChange}
              />
            ),
          },
          children: { type: 'slot', visible: kind === 'layout' },
        },
        render: ({ children: Children, ...props }) =>
          kind === 'layout' ? (
            <section
              className={`module-layout module-columns-${props.settings.columns || 2} gap-${props.settings.gap || 'medium'} ratio-${props.settings.ratio || 'even'} module-width-${props.settings.width || 'wide'}`}
            >
              <Children className="site-composition composition-nested" />
            </section>
          ) : kind === 'feature' ? (
            <section className="panel">
              <h2>{props.feature} application</h2>
              <p>
                This live application renders in the saved private preview. Its implementation is
                shared with the existing website.
              </p>
            </section>
          ) : kind === 'collection' ? (
            <section className="panel">
              <h2>
                {site.collections.find((c) => c.id === props.collectionId)?.name ||
                  'Choose a content section'}
              </h2>
              <p>A functional searchable collection and its article pages.</p>
            </section>
          ) : (
            <SitePrimitive
              block={{ ...props, kind, children: [] }}
              name={site.name}
              navigation={site.navigation}
              editing
            />
          ),
      };
      if (kind === 'call')
        components[kind].resolveData = (data, { trigger }) =>
          trigger === 'insert'
            ? {
                ...data,
                props: {
                  ...data.props,
                  settings: { ...data.props.settings, callRoom: 'room-' + data.props.id },
                },
              }
            : data;
    }
    const preset = site.templates.find((t) => t.id === templateId);
    const effective = {
      ...site,
      navigation: preset?.navigation.length ? preset.navigation : site.navigation,
      theme: {
        ...site.theme,
        navigationStyle:
          preset && preset.navigationStyle !== 'inherit'
            ? preset.navigationStyle
            : site.theme.navigationStyle,
      },
    };
    const chrome = { ...siteChrome(effective), rules: [] };
    return {
      root: {
        render: ({ children }) => (
          <div
            className="canvas-page"
            onClickCapture={(e) => {
              if ((e.target as HTMLElement).closest('a')) e.preventDefault();
            }}
          >
            <SiteFrame site={chrome} base={siteBase(site.id, true)}>
              <div className={`canvas-composition composition-${preset?.composition || 'stack'}`}>
                {children}
              </div>
            </SiteFrame>
          </div>
        ),
      },
      components,
      categories: {
        content: {
          title: 'Writing & content',
          components: ['hero', 'markdown', 'links', 'collection'],
        },
        media: { title: 'Media', components: ['image', 'video'] },
        applications: {
          title: 'Functional modules',
          components: ['spreadsheet', 'call', 'product', 'feature'],
        },
        layout: { title: 'Layout', components: ['layout', 'navigation'] },
      },
    };
  }, [site, templateId]);
  function apply(data: Data) {
    try {
      onApply(fromCanvas(data));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invalid layout');
    }
  }
  return (
    <section className="visual-workshop" aria-label="Visual page editor">
      <div className="visual-toolbar">
        <h1>{title} · visual canvas</h1>
        <p>
          Drag modules from the library, place them inside columns, then select a module to edit its
          properties. Apply updates your unsaved site draft; it does not publish.
        </p>
        <button
          className="button outline"
          onClick={() => {
            if (!changed.current || window.confirm('Discard unapplied canvas changes?')) onClose();
          }}
        >
          Return to structured editor
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <Puck
        config={config}
        data={initial}
        height="85vh"
        iframe={{ enabled: true }}
        onChange={() => {
          changed.current = true;
        }}
        onAction={(action) => {
          if (action.type !== 'setUi') changed.current = true;
        }}
        onPublish={apply}
        overrides={{
          headerActions: () => <ApplyCanvasButton onApply={apply} />,
        }}
      />
    </section>
  );
}
