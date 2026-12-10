'use client';
import { EditorStageNav } from './editor-stage-nav';
import { ExternalLink, MoreHorizontal } from 'lucide-react';
import './builder-workflow.css';
import { confirmEmbeddedLeave } from '@/lib/embedded-work';
import builderLimits from '@/lib/builder-limits.json';
import { useCallback, useEffect, useRef, useState } from 'react';
import { correspondingSelection, correspondingContentSelection } from '@/lib/editor-selection';
import { z } from 'zod';
import dynamic from 'next/dynamic';
import { navigationStyles } from '@/lib/site-modules';
import { LayoutPicker } from './layout-picker';
import { layoutPresets, capturePagePreset } from '@/lib/page-design';
import { SectionLibrary } from './section-library';
import { DataWorkshop } from './data-workshop';
import { exportPageTemplate } from '@/lib/library-packs';
import { walkBlocks, nextSnippetVersion } from '@/lib/site-library';
import type { CanvasResult, SelectionIntent } from './visual-canvas';
import { ModuleSettingsEditor } from './module-settings';
const VisualCanvas = dynamic(() => import('./visual-canvas'), {
  ssr: false,
  loading: () => <p>Loading visual editor…</p>,
});
import Link from 'next/link';
import { DocumentsLink } from './documents-link';
import { NewPageDialog } from './new-page-dialog';
import { PageAddressDialog } from './page-address-dialog';
import { canNestDocumentPage } from '@/lib/page-creation';
import { StudioSurface, StudioBinding, useStudioTheme } from './studio-interface';
import { studioInterfaceId } from '@/lib/studio-interface';
import { request, download, ApiError } from '@/lib/api';
import { accountProfile, collaborationState, draftEdits } from '@/lib/collaboration';
import { uploadImage, uploadVideo } from '@/lib/media-upload';
import {
  siteSchema,
  templatePackSchema,
  themePackSchema,
  siteRecord,
  newBlock,
  siteBase,
  blockKinds,
  featureNames,
  type SiteDefinition,
  type SiteBlock,
} from '@/lib/site-builder';
import { useUnsavedChanges, useWorkspace } from './workspace-context';
import { useRevealEditor } from './use-reveal-editor';
import { useDismissibleMenus } from './use-dismissible-menus';
import { PagePresentationEditor } from './page-presentation-editor';
import { reconcilePagePresentations } from '@/lib/page-presentation';
import { PageFormatTools } from './page-format-tools';
import { DocumentActions } from './document-actions';
import { DocumentTitle } from './document-title';
import { movePage, removePage, renamePageLabel } from '@/lib/page-navigation';
import { PageFormatReview } from './page-format-review';
import { duplicatePage, reviewFormats, formatBase } from '@/lib/page-formats';
import { BuilderStageHeading } from './builder-stage-heading';
import { WebsitePalaceView } from './website-palace';
import { PublicationReview } from './publication-review';
import { EditorCommandBar } from './editor-command-bar';
import { stabilizePageSpace } from '@/lib/page-graph';
import { publicationReview as publicationReviewSchema } from '@/lib/publication-review';
import { useEditHistory } from './use-edit-history';
import { KeyboardHelp } from './keyboard-help';
import { historyKey, modifierKey, nativeUndoTarget, breakTextGroup } from '@/lib/editor-shortcuts';
import { sameEditedValue } from '@/lib/edit-history';
import { EditHistoryControls } from './edit-history-controls';
import { WebsitePageOutline } from './website-page-outline';
type Record = z.infer<typeof siteRecord>;
const uuid = () => crypto.randomUUID().slice(0, 8);
export function SiteWorkshop({
  initialSiteId = 'main',
  initialPage,
  initialTool = 'design',
  initialSourceId = '',
  initialTemplateId = '',
  initialEditor,
}: {
  initialSiteId?: string;
  initialPage?: string;
  initialTool?: string;
  initialSourceId?: string;
  initialTemplateId?: string;
  initialEditor?: string;
} = {}) {
  const { setScope } = useWorkspace();
  const [pageView, setPageView] = useState<'hierarchy' | 'palace' | 'graph'>('hierarchy');
  const [publicationReady, setPublicationReady] = useState(false);
  const [undoNotice, setUndoNotice] = useState('');
  const autoOpened = useRef(false);
  const stageHeading = useRef<HTMLDivElement>(null);
  const [role, setRole] = useState<'owner' | 'editor' | 'viewer'>('owner');
  const [live, setLive] = useState(false),
    [peers, setPeers] = useState<{ name: string; role: string; label: string }[]>([]),
    [remote, setRemote] = useState(false);
  const selectedId = useRef('');
  const [canvas, setCanvas] = useState<
    'page' | 'content' | 'advanced' | 'template' | 'component' | null
  >(null);
  const [componentId, setComponentId] = useState('');
  const [designPageId, setDesignPageId] = useState('');
  const [canvasFocus, setCanvasFocus] = useState<string>();
  const [canvasFocusIntent, setCanvasFocusIntent] = useState<SelectionIntent>();
  const [pageSelection, setPageSelection] = useState(0);
  const [creatingPage, setCreatingPage] = useState<{ parentId: string } | null>(null);
  const [addressPage, setAddressPage] = useState<string | null>(null);
  const [formatOptions, setFormatOptions] = useState('');
  const [formatReview, setFormatReview] = useState<{
    before: SiteDefinition;
    proposed: SiteDefinition;
    finish: (value: SiteDefinition | null) => void;
  } | null>(null);
  const [sourceDirty, setSourceDirty] = useState(false);
  const [sourceId, setSourceId] = useState(initialSourceId);
  const [signed, setSigned] = useState<boolean | null>(null),
    [key, setKey] = useState('');
  const [record, setRecord] = useState<Record | null>(null);
  const [site, setSite, siteEdits] = useEditHistory<SiteDefinition | null>(null);
  const interfaceTheme = useStudioTheme(site?.id === studioInterfaceId);
  const { reset: resetSite, checkpoint: checkpointSite } = siteEdits;
  const [tab, setTab] = useState(
      [
        'review',
        'reuse',
        'content',
        'design',
        'pages',
        'templates',
        'library',
        'data',
        'collections',
        'appearance',
        'navigation',
        'source',
        'history',
      ].includes(initialTool)
        ? initialTool
        : 'design',
    ),
    [pageIndex, setPageIndex] = useState(0),
    [templateIndex, setTemplateIndex] = useState(0),
    [collectionIndex, setCollectionIndex] = useState(0),
    [itemIndex, setItemIndex] = useState(0);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [source, setSource] = useState('');
  const [history, setHistory] = useState<
    { revision: number; createdAt: string; author?: string }[]
  >([]);
  const presetFile = useRef<HTMLInputElement>(null);
  const themeFile = useRef<HTMLInputElement>(null);
  const pending = useRef(false),
    importFile = useRef<HTMLInputElement>(null);
  const dirty = !!site && !!record && !sameEditedValue(site, record.draft);
  const choose = useCallback(
    (r: Record, preserveHistory = false) => {
      const first = !selectedId.current;
      setRecord(r);
      setUndoNotice('');
      if (preserveHistory) checkpointSite(structuredClone(r.draft));
      else resetSite(structuredClone(r.draft));
      if (selectedId.current !== r.id) {
        setSourceId(first ? initialSourceId : '');
        setPeers([]);
        setPageIndex(
          first
            ? Math.max(
                0,
                r.draft.pages.findIndex((p) => p.path === initialPage),
              )
            : 0,
        );
        setCollectionIndex(0);
        setItemIndex(0);
        setTemplateIndex(
          first
            ? Math.max(
                0,
                r.draft.templates.findIndex((t) => t.id === initialTemplateId),
              )
            : 0,
        );
      } else {
        setPageIndex((i) => Math.max(0, Math.min(i, r.draft.pages.length - 1)));
        setCollectionIndex((i) => Math.max(0, Math.min(i, r.draft.collections.length - 1)));
        setTemplateIndex((i) => Math.max(0, Math.min(i, r.draft.templates.length - 1)));
      }
      selectedId.current = r.id;
      setRemote(false);
      setHistory([]);
      setSource(JSON.stringify(r.draft, null, 2));
      setSourceDirty(false);
    },
    [initialPage, initialSourceId, initialTemplateId, resetSite, checkpointSite],
  );
  useUnsavedChanges(dirty || sourceDirty, busy);
  const selectedPath = site?.pages[pageIndex]?.path;
  const selectedTemplateId = site?.templates[templateIndex]?.id;
  const pageEditor = useRevealEditor(pageSelection, false);
  const feedbackRef = useRevealEditor(error);

  useEffect(() => {
    if (!record) return;
    setScope({ siteId: record.id, pagePath: selectedPath, sourceId });
    if (window.location.pathname === '/studio/sites') {
      const url = new URL(window.location.href);
      url.searchParams.set('site', record.id);
      url.searchParams.set('tool', tab);
      if (sourceId) url.searchParams.set('source', sourceId);
      else url.searchParams.delete('source');
      if (tab === 'templates' && selectedTemplateId)
        url.searchParams.set('template', selectedTemplateId);
      else url.searchParams.delete('template');
      if (selectedPath) url.searchParams.set('page', selectedPath);
      if (canvas === 'content' || canvas === 'advanced' || canvas === 'page')
        url.searchParams.set('editor', canvas === 'page' ? 'layout' : canvas);
      else url.searchParams.delete('editor');
      window.history.replaceState(window.history.state, '', url);
    }
  }, [record, selectedPath, selectedTemplateId, tab, sourceId, canvas, setScope]);
  const hasSite = !!site;
  const visitPage = site?.pages[pageIndex]?.id;
  const visitSite = site?.id;
  const visitMode =
    canvas === 'page'
      ? 'layout'
      : canvas === 'advanced'
        ? 'advanced'
        : canvas === 'content'
          ? 'content'
          : tab === 'review'
            ? 'review'
            : 'pages';
  useEffect(() => {
    if (!signed || !visitSite || !visitPage) return;
    const timer = setTimeout(() => {
      // Resume metadata is ancillary; a failure must never block or discard document edits.
      void request(`workspace/library/${visitSite}/visit`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pageId: visitPage, mode: visitMode }),
      }).catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [signed, visitSite, visitPage, visitMode]);
  useDismissibleMenus(
    stageHeading,
    '.builder-utility-menu, .document-file-menu',
    signed === true && hasSite && !canvas,
  );
  useEffect(() => {
    const header = stageHeading.current;
    if (!header) return;
    const observer = new ResizeObserver(() =>
      header
        .closest<HTMLElement>('.site-workshop')
        ?.style.setProperty('--builder-command-height', header.offsetHeight + 'px'),
    );
    observer.observe(header);
    return () => observer.disconnect();
  }, [hasSite, canvas]);
  useEffect(() => {
    const header = stageHeading.current;
    header?.closest('.site-workshop')?.scrollTo({ top: 0, behavior: 'instant' });
    const heading = header?.querySelector('h1');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }, [tab, canvas, hasSite]);
  useEffect(() => {
    if (
      ['content', 'advanced', 'layout'].includes(initialEditor || '') &&
      site &&
      signed &&
      role !== 'viewer' &&
      !autoOpened.current
    ) {
      autoOpened.current = true;
      setCanvas(
        initialEditor === 'layout' ? 'page' : initialEditor === 'advanced' ? 'advanced' : 'content',
      );
    }
  }, [initialEditor, site, signed, role]);
  async function load(id?: string) {
    choose(
      siteRecord.parse(await request('admin/sites/' + (id || selectedId.current || initialSiteId))),
    );
  }

  const perform = useCallback(async (fn: () => Promise<unknown>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (e) {
      setError(
        e instanceof z.ZodError
          ? e.issues
              .slice(0, 5)
              .map((i) => i.path.join('.') + ': ' + i.message)
              .join(' · ')
          : e instanceof Error
            ? e.message
            : 'Operation failed',
      );
      if (e instanceof ApiError && e.status === 401) setSigned(false);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    request('accounts/me', { signal: abort.signal })
      .then((value) => {
        if (!abort.signal.aborted) {
          const p = accountProfile.parse(value);
          setRole(p.role);
          setSigned(true);
          if (p.role === 'editor') setLive(true);
        }
      })
      .catch((e) => {
        if (!abort.signal.aborted) {
          setSigned(false);
          if (!(e instanceof ApiError && e.status === 401)) setError(e.message);
        }
      });
    return () => abort.abort();
  }, []);
  useEffect(() => {
    if (!signed) return;
    const abort = new AbortController();
    request('admin/sites/' + initialSiteId, { signal: abort.signal })
      .then((value) => {
        if (!abort.signal.aborted) choose(siteRecord.parse(value));
      })
      .catch((e) => {
        if (!abort.signal.aborted)
          setError(e instanceof Error ? e.message : 'Could not open this document');
      });
    return () => abort.abort();
  }, [signed, choose, initialSiteId]);

  const shared = useRef({ record, site, dirty, busy, sourceDirty, canvas, tab, pageIndex });
  useEffect(() => {
    shared.current = { record, site, dirty, busy, sourceDirty, canvas, tab, pageIndex };
  }, [record, site, dirty, busy, sourceDirty, canvas, tab, pageIndex]);
  const currentId = record?.id;
  useEffect(() => {
    if (!signed || !currentId || tab !== 'history') return;
    const c = new AbortController();
    void request(`admin/sites/${currentId}/versions`, { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted)
          setHistory(
            z
              .object({
                versions: z.array(
                  z.object({
                    revision: z.number(),
                    createdAt: z.string(),
                    author: z.string().optional(),
                  }),
                ),
              })
              .parse(v).versions,
          );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [signed, currentId, tab, record?.revision]);

  useEffect(() => {
    if (!signed || !currentId) return;
    let stopped = false;
    const abort = new AbortController();
    async function poll() {
      if (document.hidden) return;
      const state = shared.current;
      if (!state.record) return;
      try {
        const label = Array.from(
          state.tab + ': ' + (state.site?.pages[state.pageIndex]?.title || 'Shared draft'),
        )
          .slice(0, 180)
          .join('');
        await request(`admin/sites/${currentId}/presence`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ label }),
          signal: abort.signal,
        });
        const result = collaborationState.parse(
          await request(
            `admin/sites/${currentId}/collaboration?revision=${state.record.revision}`,
            { signal: abort.signal },
          ),
        );
        if (stopped || selectedId.current !== currentId) return;
        setPeers(result.peers);
        const latest = shared.current;
        if (result.record && latest.record && result.record.revision > latest.record.revision) {
          if (!latest.dirty && !latest.busy && !latest.sourceDirty && !latest.canvas) {
            choose(result.record);
            setNotice(
              'The saved website was refreshed with a newer layout revision. Review its pages before publishing.',
            );
          } else setRemote(true);
        }
      } catch (e) {
        if (!stopped && e instanceof ApiError && e.status === 401) setSigned(false);
      }
    }
    const timer = setInterval(() => void poll(), 2000);
    void poll();
    return () => {
      stopped = true;
      abort.abort();
      clearInterval(timer);
    };
  }, [signed, currentId, choose]);
  useEffect(() => {
    if (!live || !dirty || busy || sourceDirty || canvas || !site || !record || role === 'viewer')
      return;
    const timer = setTimeout(() => {
      const parsed = siteSchema.safeParse(site);
      if (!parsed.success) return;
      const planned = reviewFormats(record.draft, parsed.data);
      if (planned.impacts.length) {
        setNotice('Layout changes affect matching pages. Save draft to review them.');
        return;
      }
      const edits = draftEdits(record.draft, planned.site);
      if (!edits.length) {
        return;
      }
      if (edits.length > 200) {
        setNotice('This edit needs a manual Save draft because it replaces a large region.');
        return;
      }
      void perform(async () => {
        try {
          const saved = siteRecord.parse(
            await request(`admin/sites/${record.id}/collaboration`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ revision: record.revision, edits }),
            }),
          );
          choose(saved, sameEditedValue(saved.draft, planned.site));
          setNotice('Shared draft saved. Published pages are unchanged.');
        } catch (e) {
          if (e instanceof ApiError && e.status === 409) {
            setLive(false);
            setRemote(true);
          }
          throw e;
        }
      });
    }, 1200);
    return () => clearTimeout(timer);
  }, [live, dirty, busy, sourceDirty, canvas, site, record, role, perform, choose]);
  function edit(fn: (s: SiteDefinition) => void) {
    // An in-flight poll can resolve before React runs this render's effects.
    // Mark local work immediately so it cannot replace a newly typed edit.
    shared.current.dirty = true;
    setSite((current) => {
      if (!current) return current;
      const copy = structuredClone(current);
      copy.schemaVersion = 2;
      fn(copy);
      reconcilePagePresentations(copy);
      return stabilizePageSpace(current, copy);
    });
  }
  function discard() {
    return (
      confirmEmbeddedLeave() &&
      ((!dirty && !sourceDirty) || window.confirm('Discard unsaved site edits?'))
    );
  }
  async function reviewed(definition: SiteDefinition) {
    if (!record) return definition;
    const plan = reviewFormats(record.draft, definition);
    if (!plan.impacts.length) return plan.site;
    const result = await new Promise<SiteDefinition | null>((finish) =>
      setFormatReview({ before: record.draft, proposed: definition, finish }),
    );
    setFormatReview(null);
    if (!result) throw Error('Layout update cancelled. Your design is still available.');
    return result;
  }

  async function save() {
    const currentSite = siteEdits.read();
    if (!currentSite || !record) return;
    const definition = siteSchema.parse(
      await reviewed(siteSchema.parse(stabilizePageSpace(record.draft, currentSite))),
    );
    const saved = siteRecord.parse(
      await request('admin/sites/' + currentSite.id, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ revision: record.revision, definition }),
      }),
    );
    choose(saved, true);
    setNotice('Draft saved. Published pages are unchanged.');
    return saved;
  }

  async function publishWebsite() {
    if (!site || !record || sourceDirty || role !== 'owner') return;
    if (!confirmEmbeddedLeave()) return;
    if (
      !window.confirm(
        'Save and publish this website? Your current pages, layout and menus will replace the published website. Separate entry drafts remain private.',
      )
    )
      return;
    const saved = dirty ? await save() : record;
    if (!saved) return;
    try {
      const review = publicationReviewSchema.parse(
        await request(`admin/sites/${saved.id}/publication-review`),
      );
      if (review.revision !== saved.revision)
        throw Error(
          'The saved website changed during publication. Reload and review the latest revision.',
        );
      await request(`admin/sites/${saved.id}/publish`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ revision: saved.revision }),
      });
      await load(saved.id);
      setNotice('Website saved and published.');
    } catch (error) {
      throw Error(
        'Your draft is saved, but publication did not finish. ' +
          (error instanceof Error ? error.message : 'Try publishing again.'),
      );
    }
  }
  function documentHistory(direction: 'undo' | 'redo', focusOutline = false) {
    if (busy || role === 'viewer' || sourceDirty) return;
    const selected = site?.pages[pageIndex]?.id;
    const previous = siteEdits.read();
    const next = siteEdits.step(direction);
    if (!next || next === previous) {
      setUndoNotice(
        direction === 'undo' ? 'No document edits to undo.' : 'No document edits to redo.',
      );
      return;
    }
    const index = Math.max(
      0,
      next.pages.findIndex((p) => p.id === selected),
    );
    setPageIndex(index);
    if (focusOutline)
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>(`[data-page-index="${index}"]`)?.focus(),
      );
    setTemplateIndex((i) => Math.max(0, Math.min(i, next.templates.length - 1)));
    setCollectionIndex((i) => Math.max(0, Math.min(i, next.collections.length - 1)));
    setItemIndex(0);
    shared.current.dirty = !sameEditedValue(next, record?.draft);
    setSource(JSON.stringify(next, null, 2));
    setUndoNotice(
      direction === 'undo'
        ? 'Document edit undone. Save the draft to keep it.'
        : 'Document edit redone.',
    );
  }
  async function upload(file: File, set: (url: string) => void) {
    if (site) set(await uploadImage(file, site.id));
  }
  if (signed === null)
    return (
      <div className="container inner-page" role="status">
        Checking document access…
      </div>
    );
  if (!signed)
    return (
      <div className="container studio-login">
        <div className="eyebrow">DOCUMENT EDITOR</div>
        <h1>Build a space of your own.</h1>
        <p>Use your publishing key to edit websites, pages and templates.</p>
        <p>
          Invited collaborator?{' '}
          <Link href="/studio/account">Sign in with your personal account</Link>.
        </p>
        <form
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            void perform(async () => {
              await request('auth/login', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ key }),
              });
              setSigned(true);
              setRole('owner');
              setLive(false);
              setKey('');
            });
          }}
        >
          <label>
            Publishing key
            <input
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              required
              autoComplete="current-password"
            />
          </label>
          <button className="button gold" disabled={busy}>
            Sign in to editor
          </button>
        </form>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </div>
    );
  if (!site)
    return (
      <section className="container inner-page document-load-state">
        <DocumentsLink />
        <h1>{error ? 'This document couldn’t be opened' : 'Opening your document…'}</h1>
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button disabled={busy} onClick={() => void perform(() => load())}>
              Try again
            </button>
          </>
        ) : (
          <p role="status">Loading the saved draft.</p>
        )}
      </section>
    );
  const page = site?.pages[pageIndex],
    template = site?.templates[templateIndex],
    collection = site?.collections[collectionIndex],
    item = collection?.items[itemIndex];
  function openPageDesign(local = false) {
    if (!site || !page || role === 'viewer') return;
    setDesignPageId(local ? page.id : formatBase(site, page).id);
    setCanvas('page');
  }
  const templates = (
    <>
      <option value="">No template / default article</option>
      {site?.templates.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </>
  );
  const component = site?.snippets.find((s) => s.id === componentId);
  const componentVersion = component?.versions.at(-1);
  const canvasTarget =
    canvas === 'component'
      ? componentVersion && { blocks: [componentVersion.root], id: componentId }
      : canvas === 'template'
        ? template
        : canvas === 'page' && site && page
          ? site.pages.find((p) => p.id === (designPageId || formatBase(site, page).id))
          : page;
  function canvasSite(result: CanvasResult) {
    const next = structuredClone(site!);
    next.schemaVersion = 2;
    if (result.siteInfo) Object.assign(next, result.siteInfo);
    if (canvas === 'component') {
      if (!component || !componentVersion) throw Error('Component no longer exists');
      const root =
        result.blocks.length === 1
          ? result.blocks[0]
          : { ...newBlock('layout'), settings: { columns: 1 }, children: result.blocks };
      next.snippets
        .find((s) => s.id === componentId)!
        .versions.push(nextSnippetVersion(component, root, componentVersion.inputs));
    } else if (canvas === 'template') {
      Object.assign(next.templates[templateIndex], {
        blocks: result.blocks,
        navigationStyle: result.frame.navigationStyle,
        composition: result.frame.composition === 'inherit' ? 'stack' : result.frame.composition,
        footerStyle: result.frame.footerStyle,
      });
    } else {
      const index =
        canvas === 'page' ? next.pages.findIndex((p) => p.id === canvasTarget?.id) : pageIndex;
      if (index < 0) throw Error('The edited page no longer exists');
      next.pages[index].blocks = result.blocks;
      next.pages[index].frame = result.frame;
    }
    if (result.preset) next.templates.push(result.preset);
    if (result.snippet) next.snippets.push(result.snippet);
    if (result.pageInfo) {
      if (result.pageInfo.id !== page?.id)
        throw Error('The page settings belong to a different page.');
      next.pages.find((p) => p.id === result.pageInfo!.id)!.presentation = result.presentation;
      renamePageLabel(next, result.pageInfo.id, result.pageInfo.title);
      next.pages.find((p) => p.id === result.pageInfo!.id)!.description =
        result.pageInfo.description;
    }
    return reconcilePagePresentations(next);
  }
  function fileActions(disabled: boolean, onReview: () => void, onAppearance?: () => void) {
    if (role !== 'owner' || !site || !record || site.id === studioInterfaceId) return null;
    return (
      <DocumentActions
        current={record}
        documents={record ? [record] : []}
        disabled={disabled}
        onReview={onReview}
        onAppearance={
          onAppearance ||
          (() => {
            if (sourceDirty) {
              setError('Apply source edits before changing appearance.');
              setTab('source');
            } else setTab('appearance');
          })
        }
        onOpen={(saved, operation) => {
          if (operation === 'rename') {
            choose(saved, true);
            setNotice('Document name saved privately.');
            return;
          }
          choose(saved);
          setTab(operation === 'merge' ? 'pages' : 'content');
          setCanvas(operation === 'merge' ? null : 'content');
        }}
      />
    );
  }
  if (canvas && site && canvasTarget)
    return (
      <>
        <VisualCanvas
          fileActions={(state) =>
            fileActions(
              state.dirty || state.busy || sourceDirty,
              state.onReview,
              state.onAppearance,
            )
          }
          pageId={page?.id}
          focusId={canvasFocus}
          focusIntent={canvasFocusIntent}
          blockPageId={
            canvas === 'page' || canvas === 'content' || canvas === 'advanced'
              ? canvasTarget.id
              : undefined
          }
          documentDirty={dirty}
          onPageChange={
            canvas === 'page' || canvas === 'content' || canvas === 'advanced'
              ? (id, result) => {
                  const next = canvasSite(result);
                  const index = next.pages.findIndex((p) => p.id === id);
                  if (index < 0) return;
                  setSite(next);
                  setPageIndex(index);
                  setCanvasFocus(undefined);
                  setCanvasFocusIntent(undefined);
                  if (canvas === 'page') setDesignPageId(formatBase(next, next.pages[index]).id);
                }
              : undefined
          }
          scopeNotice={
            canvas === 'page' &&
            site.pages.filter((p) => formatBase(site, p).id === canvasTarget.id).length > 1
              ? `Shared layout: ${site.pages.find((p) => p.id === canvasTarget.id)?.title || page!.title} · ${site.pages.filter((p) => formatBase(site, p).id === canvasTarget.id).length} pages. Format updates are reviewed; writing here belongs to ${site.pages.find((p) => p.id === canvasTarget.id)?.title || page!.title}.`
              : undefined
          }
          onStep={(step, result) => {
            const next = canvasSite(result);
            setSite(next);
            setTab(step);
            const destination =
              step === 'design'
                ? formatBase(next, next.pages[pageIndex]).id
                : next.pages[pageIndex].id;
            setCanvasFocusIntent(result.selectedIntent);
            setCanvasFocus(
              result.selectedIntent?.field
                ? correspondingContentSelection(
                    next,
                    canvasTarget.id,
                    destination,
                    result.selectedId,
                    result.selectedIntent?.field,
                  )
                : correspondingSelection(next, canvasTarget.id, destination, result.selectedId),
            );
            if (step === 'design') {
              setDesignPageId(formatBase(next, next.pages[pageIndex]).id);
              setCanvas('page');
            } else if (step === 'content') setCanvas('content');
            else setCanvas(null);
          }}
          key={
            site.id +
            ':' +
            (canvas === 'page' || canvas === 'content' ? 'editor' : canvas) +
            ':' +
            canvasTarget.id +
            ':' +
            page?.id
          }
          mode={canvas === 'content' ? 'content' : canvas === 'advanced' ? 'advanced' : 'design'}
          site={site}
          onRename={(name) =>
            edit((s) => {
              s.name = name;
            })
          }
          blocks={canvasTarget.blocks}
          title={
            canvas === 'component'
              ? component!.name
              : canvas === 'template'
                ? template!.name
                : page!.title +
                  (canvas === 'page' && canvasTarget.id !== page!.id ? ' · shared layout' : '')
          }
          templateId={
            canvas === 'page'
              ? site.pages.find((p) => p.id === canvasTarget.id)?.templateId || ''
              : canvas === 'content' || canvas === 'advanced'
                ? page!.templateId
                : ''
          }
          editingTemplate={canvas !== 'page' && canvas !== 'content' && canvas !== 'advanced'}
          recoveryKey={`in-between:canvas:${site.id}:${canvas === 'page' || canvas === 'content' ? 'editor' : canvas}:${canvasTarget.id}`}
          frame={
            canvas === 'page'
              ? site.pages.find((p) => p.id === canvasTarget.id)!.frame
              : canvas === 'content' || canvas === 'advanced'
                ? page!.frame
                : canvas === 'template'
                  ? {
                      navigationStyle: template!.navigationStyle,
                      composition: template!.composition,
                      footerStyle: template!.footerStyle,
                    }
                  : { navigationStyle: 'none', composition: 'stack' }
          }
          onAdvanced={(result) => {
            setSite(canvasSite(result));
            setCanvas('advanced');
          }}
          onAppearance={(result) => {
            setSite(canvasSite(result));
            setCanvas(null);
            setTab('appearance');
          }}
          onEditLayout={(result) => {
            setSite(canvasSite(result));
            setDesignPageId(formatBase(site, page!).id);
            setCanvas('page');
          }}
          onClose={() => {
            setCanvas(null);
            setTab(
              canvas === 'component' ? 'library' : canvas === 'template' ? 'templates' : 'pages',
            );
          }}
          onSave={async (result) => {
            if (!record) throw Error('Reload the saved site before saving');
            const definition = siteSchema.parse(
              await reviewed(
                siteSchema.parse(stabilizePageSpace(record.draft, canvasSite(result))),
              ),
            );
            const saved = siteRecord.parse(
              await request('admin/sites/' + site.id, {
                method: 'PUT',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ revision: record.revision, definition }),
              }),
            );
            choose(saved, true);

            setNotice('Private draft saved. Your published website is unchanged.');
          }}
          onApply={(result) => {
            setSite(canvasSite(result));
            setCanvas(null);
            setTab(canvas === 'template' ? 'templates' : 'pages');
            if (result.snippet || canvas === 'component') setTab('library');
            else if (result.preset) {
              setTemplateIndex(site.templates.length);
              setTab('templates');
            }
            setNotice(
              result.preset
                ? 'Canvas applied and reusable preset added. Save draft to keep both.'
                : result.snippet
                  ? 'Linked component added to your library. Save draft to keep it.'
                  : 'Canvas applied to the local draft. Save draft to keep it.',
            );
          }}
        />
        {formatReview && <PageFormatReview {...formatReview} />}
      </>
    );
  return (
    <div
      onKeyDown={(event) => {
        if (
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          (event.target as HTMLElement).closest('dialog')
        )
          return;
        if (modifierKey(event.nativeEvent, 's')) {
          event.preventDefault();
          event.stopPropagation();
          if (!busy && !event.repeat && role !== 'viewer') {
            if (sourceDirty) setUndoNotice('Apply the source edits before saving.');
            else if (!sameEditedValue(siteEdits.read(), record?.draft)) void perform(save);
            else setUndoNotice('This website draft is already saved.');
          }
          return;
        }
        const direction = historyKey(event.nativeEvent);
        if (direction && nativeUndoTarget(event.target)) breakTextGroup();
        if (direction && !nativeUndoTarget(event.target)) {
          event.preventDefault();
          event.stopPropagation();
          event.nativeEvent.stopImmediatePropagation();
          if (!event.repeat) documentHistory(direction, true);
        }
      }}
      className={
        'container inner-page site-workshop' + (tab === 'review' ? ' builder-review-mode' : '')
      }
      style={interfaceTheme}
    >
      {formatReview && <PageFormatReview {...formatReview} />}
      {addressPage && site.pages.some((p) => p.id === addressPage) && (
        <PageAddressDialog
          site={site}
          page={site.pages.find((p) => p.id === addressPage)!}
          onClose={() => setAddressPage(null)}
          onApply={(next) => {
            edit((s) => Object.assign(s, next));
            setAddressPage(null);
            setNotice('Address and document links updated in the private draft.');
          }}
        />
      )}
      {creatingPage && (
        <NewPageDialog
          site={site}
          parentId={creatingPage.parentId}
          selectedId={page?.id}
          onClose={() => setCreatingPage(null)}
          onCreate={(next, id) => {
            edit((s) => Object.assign(s, next));
            setPageIndex(next.pages.findIndex((p) => p.id === id));
            setCreatingPage(null);
            setPageSelection((v) => v + 1);
            setNotice('Page added to the private draft. Choose Layout to design it.');
          }}
        />
      )}
      <StudioSurface surface="pages" builtin={site.id === studioInterfaceId}>
        <StudioBinding name="pages-commands">
          {' '}
          <div ref={stageHeading} className="builder-command-bar">
            {site && record && (
              <EditorStageNav
                active={
                  tab === 'pages'
                    ? 'pages'
                    : tab === 'review'
                      ? 'review'
                      : tab === 'content'
                        ? 'content'
                        : 'design'
                }
                disabled={busy}
                interfaceEditor={site.id === studioInterfaceId}
                onSelect={(id) => {
                  if (!confirmEmbeddedLeave()) return;
                  if (sourceDirty && !window.confirm('Discard unapplied source edits?')) return;
                  setSourceDirty(false);
                  setTab(id);
                  if (id === 'design') openPageDesign();
                  else if (id === 'content' && role !== 'viewer') setCanvas('content');
                }}
              />
            )}

            <EditorCommandBar
              commandsClassName="builder-actions"
              identity={
                <>
                  <DocumentsLink aria-label="Back to document library" title="Documents">
                    ←
                  </DocumentsLink>
                  <DocumentTitle
                    name={site.name}
                    disabled={busy}
                    onChange={
                      role === 'viewer'
                        ? undefined
                        : (name) =>
                            edit((s) => {
                              s.name = name;
                            })
                    }
                  />
                </>
              }
            >
              {site && record && (
                <>
                  {fileActions(dirty || busy || sourceDirty, () => {
                    if (sourceDirty) {
                      setTab('source');
                      setError('Apply the source edits before reviewing this document.');
                    } else setTab('review');
                  })}
                  <div className="actions" aria-label="Document undo history">
                    <EditHistoryControls
                      compact
                      action="document edit"
                      {...siteEdits}
                      disabled={busy || sourceDirty || role === 'viewer'}
                      step={documentHistory}
                    />
                    <KeyboardHelp compact />
                    {undoNotice && (
                      <small role="status" className="sr-only">
                        {undoNotice}
                      </small>
                    )}
                  </div>
                  <div className="builder-save-state">
                    <strong>{site.name}</strong>
                    <span>
                      {busy
                        ? 'Working…'
                        : dirty
                          ? 'Unsaved changes'
                          : record.publishedRevision === record.revision
                            ? 'Published'
                            : 'Saved private draft'}
                    </span>
                  </div>
                  <button
                    className="button outline builder-save-command"
                    aria-label="Save draft"
                    disabled={busy || !dirty || sourceDirty || role === 'viewer'}
                    onClick={() => void perform(save)}
                  >
                    Save
                  </button>
                  <a
                    className="button outline builder-preview-command"
                    aria-label={
                      site.id === studioInterfaceId ? 'Try & activate ↗' : 'Preview saved draft ↗'
                    }
                    href={
                      site.id === studioInterfaceId
                        ? '/studio/interface'
                        : siteBase(site.id, true) + (page?.path || '/')
                    }
                    target="_blank"
                    rel="noreferrer"
                    title={
                      dirty
                        ? 'Shows the last saved draft; save first to include your latest edits.'
                        : 'Open the saved draft in a new tab'
                    }
                  >
                    <ExternalLink size={17} aria-hidden="true" />
                  </a>
                </>
              )}
              <details
                className="builder-utility-menu"
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest('nav.builder-tool-groups button'))
                    event.currentTarget.open = false;
                }}
              >
                <summary role="button" aria-label="Website tools" title="Website tools">
                  <MoreHorizontal size={18} aria-hidden="true" />
                </summary>
                <div className="builder-utility-panel">
                  <div className="builder-saved-tools">
                    <strong>Saved work</strong>
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (discard()) void perform(() => load(site.id));
                      }}
                    >
                      Reload saved draft
                    </button>
                    {record?.publishedRevision && (
                      <a href={siteBase(site.id) + '/'} target="_blank" rel="noreferrer">
                        Published website ↗
                      </a>
                    )}
                  </div>
                  <div className="builder-project-controls">
                    <details className="panel collaboration-controls">
                      <summary>Sharing & collaboration</summary>
                      <strong>Workspace role: {role}</strong>
                      <Link href="/studio/account">Accounts & invitations ↗</Link>
                      <label className="inline">
                        <input
                          type="checkbox"
                          checked={live}
                          disabled={role === 'viewer'}
                          onChange={(e) => setLive(e.target.checked)}
                        />
                        Live shared drafts
                      </label>
                      <p>
                        {live
                          ? 'Valid changes save after a short pause. Different fields merge; overlapping edits require reconciliation.'
                          : 'Manual saving is enabled. Other collaborators’ saved drafts appear automatically when you have no local edits.'}
                      </p>
                      {peers.length > 0 && (
                        <p role="status">
                          Here now: {peers.map((p) => p.name + ' (' + p.label + ')').join(', ')}
                        </p>
                      )}
                      <button
                        type="button"
                        className="text-button"
                        disabled={!site}
                        onClick={() => {
                          if (site) download(site.id + '-local-draft.json', site);
                        }}
                      >
                        Download my local draft
                      </button>
                    </details>
                  </div>{' '}
                  {tab !== 'review' && (
                    <nav className="builder-tool-groups" aria-label="Site editor sections">
                      {[
                        { label: 'Pages & layout', tabs: ['navigation', 'appearance'] },
                        { label: 'Content', tabs: ['data'] },
                        {
                          label: 'Reuse',
                          tabs: [
                            'reuse',
                            ...(['templates', 'library'].includes(tab)
                              ? ['templates', 'library']
                              : []),
                          ],
                        },
                        { label: 'Advanced', tabs: ['collections', 'source', 'history'] },
                      ].map((group) => (
                        <div className="builder-tool-group" key={group.label}>
                          <strong>{group.label}</strong>
                          <div className="pills builder-tabs">
                            {group.tabs.map((t) => (
                              <button
                                key={t}
                                aria-pressed={tab === t}
                                onClick={() => {
                                  if (sourceDirty && t !== 'source') {
                                    if (!window.confirm('Discard unapplied source edits?')) return;
                                    setSourceDirty(false);
                                  }
                                  if (!confirmEmbeddedLeave()) return;
                                  setTab(t);
                                  if (t === 'source') setSource(JSON.stringify(site, null, 2));
                                }}
                              >
                                {t === 'reuse'
                                  ? 'Reuse this design'
                                  : t === 'data'
                                    ? 'Sections & apps'
                                    : t === 'design'
                                      ? 'Layout'
                                      : t === 'collections'
                                        ? 'Page collections'
                                        : t === 'source'
                                          ? 'Advanced source'
                                          : t === 'library'
                                            ? 'Reusable sections'
                                            : t === 'templates'
                                              ? 'Page templates'
                                              : t[0].toUpperCase() + t.slice(1)}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </nav>
                  )}
                </div>
              </details>
            </EditorCommandBar>
            <div className="editor-task-bar">
              <h1 tabIndex={-1}>
                {(
                  {
                    design: 'Design your pages',
                    content: 'Add and edit content',
                    pages: 'Pages & hierarchy',
                    review:
                      site.id === studioInterfaceId
                        ? 'Try & activate the interface'
                        : 'Review & publish',
                    navigation: 'Website menus',
                    appearance: 'Website appearance',
                    templates: 'Page templates',
                    library: 'Reusable sections',
                    reuse: 'Reuse this design',
                    data: 'Sections & apps',
                    collections: 'Page collections',
                    source: 'Advanced source',
                    history: 'Saved revisions',
                  } as { [key: string]: string }
                )[tab] || 'Document editor'}
              </h1>
              <div>
                {' '}
                {tab !== 'review' && (
                  <button
                    type="button"
                    className="button gold builder-next-command"
                    disabled={busy || sourceDirty || role === 'viewer'}
                    onClick={() => {
                      if (!confirmEmbeddedLeave()) return;
                      if (tab === 'pages' || tab === 'design') {
                        setDesignPageId(formatBase(site, page!).id);
                        setTab('design');
                        setCanvas('page');
                      } else if (tab === 'content') {
                        setCanvas('content');
                      } else setTab('review');
                    }}
                  >
                    {tab === 'pages'
                      ? 'Next: design pages →'
                      : tab === 'design'
                        ? 'Edit page layout →'
                        : tab === 'content'
                          ? 'Edit page content →'
                          : 'Continue to review →'}
                  </button>
                )}
                {tab === 'review' && record && site.id !== studioInterfaceId && (
                  <button
                    className="button gold builder-publish-command"
                    disabled={
                      busy ||
                      sourceDirty ||
                      role !== 'owner' ||
                      (!dirty &&
                        (!publicationReady || record.publishedRevision === record.revision))
                    }
                    title={
                      !publicationReady
                        ? 'Save current changes, check the latest revision and publish it.'
                        : 'Save and publish the current website.'
                    }
                    onClick={() => void perform(publishWebsite)}
                  >
                    Publish website
                  </button>
                )}
              </div>
            </div>
          </div>
        </StudioBinding>
        <StudioBinding name="pages-feedback">
          {' '}
          {remote && (
            <p role="status">
              A newer shared draft is available. Your unsaved changes have been kept. Save with live
              merging, export your local draft, or reload to reconcile.
            </p>
          )}
          <div ref={feedbackRef as React.RefObject<HTMLDivElement>} className="workshop-feedback">
            {' '}
            {error && (
              <p role="alert" aria-label="Site operation error" className="error">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" aria-label="Site operation" className="notice">
                {notice}
              </p>
            )}
          </div>
        </StudioBinding>
        <StudioBinding name="pages-body">
          {site.id === studioInterfaceId && (
            <div className="interface-editing-note" role="status">
              Editing the builder’s own component document. The built-in editor stays available
              while you change it.{' '}
              <Link href="/studio/interface">Try and activate the saved interface ↗</Link>
            </div>
          )}{' '}
          {site.id === studioInterfaceId && tab === 'review' && (
            <section className="panel builder-review" aria-label="Review builder interface">
              <h2>Check your saved interface</h2>
              <p>
                Save draft keeps these changes private. Try the saved revision in another tab, then
                activate it when you are ready.
              </p>
              <Link className="button gold" href="/studio/interface">
                Try & activate the saved interface →
              </Link>
              <Link className="button outline" href="/studio/recovery">
                Recovery
              </Link>
            </section>
          )}
          {site && record && (
            <>
              {sourceDirty && (
                <p role="status">
                  Source edits are not applied. Choose Apply edited source before saving or
                  previewing.
                </p>
              )}
              {tab === 'review' && record && site.id !== studioInterfaceId && (
                <section className="builder-review panel" aria-label="Review website publication">
                  <h2>Publish this website</h2>
                  <p>
                    {dirty
                      ? 'Publish website saves your latest changes and publishes them in one action. Save keeps a private draft.'
                      : record.publishedRevision === record.revision
                        ? 'This saved version is already published. Make changes in Layout or Content to update it.'
                        : 'Check the saved preview, then publish when you are ready.'}
                  </p>
                  <div className="review-state-summary" aria-label="Publication checklist">
                    <span>
                      <strong>{dirty ? 'Unsaved changes' : 'Draft saved'}</strong>
                      <small>
                        {dirty
                          ? 'Saved automatically when you publish.'
                          : 'Your work is stored privately.'}
                      </small>
                    </span>
                    <span>
                      <strong>
                        {site.pages.length} {site.pages.length === 1 ? 'page' : 'pages'}
                      </strong>
                      <small>Check the preview on desktop and mobile.</small>
                    </span>
                    <span>
                      <strong>
                        {record.publishedRevision === record.revision
                          ? 'Published'
                          : record.publishedRevision
                            ? 'An earlier version is live'
                            : 'Not published yet'}
                      </strong>
                      <small>
                        {record.publishedRevision
                          ? 'Publishing updates the saved pages and menus.'
                          : 'Visitors will see the version you publish.'}
                      </small>
                    </span>
                  </div>
                  <PublicationReview
                    siteId={site.id}
                    revision={record.revision}
                    onReady={setPublicationReady}
                    onReload={() => {
                      if (discard()) void perform(() => load(site.id));
                    }}
                  />
                  {role !== 'owner' && (
                    <p>Only the website owner can publish. You can review the saved draft.</p>
                  )}
                  <details>
                    <summary>Saved versions</summary>
                    <p>
                      Saved draft: revision {record.revision}. Published:{' '}
                      {record.publishedRevision || 'never'}.
                    </p>
                  </details>
                </section>
              )}
              <div
                className={
                  'workshop-workspace ' +
                  (tab === 'design' || tab === 'pages' || tab === 'content'
                    ? 'builder-page-workspace'
                    : '')
                }
              >
                {(tab === 'design' || tab === 'pages' || tab === 'content') && (
                  <div className="actions" aria-label="Page organisation view">
                    <button
                      aria-pressed={pageView === 'hierarchy'}
                      onClick={() => {
                        if (confirmEmbeddedLeave()) setPageView('hierarchy');
                      }}
                    >
                      Hierarchy
                    </button>
                    <button
                      aria-pressed={pageView === 'palace'}
                      onClick={() => {
                        if (confirmEmbeddedLeave()) setPageView('palace');
                      }}
                    >
                      Memory palace
                    </button>
                    <button
                      aria-pressed={pageView === 'graph'}
                      onClick={() => {
                        if (confirmEmbeddedLeave()) setPageView('graph');
                      }}
                    >
                      Connection graph
                    </button>
                  </div>
                )}
                {(tab === 'design' || tab === 'pages' || tab === 'content') &&
                  pageView !== 'hierarchy' && (
                    <WebsitePalaceView
                      key={site.id}
                      site={site}
                      view={pageView}
                      pageId={site.pages[pageIndex]?.id}
                      onPageChange={(id) => setPageIndex(site.pages.findIndex((p) => p.id === id))}
                      onAddPage={
                        site.id === studioInterfaceId
                          ? undefined
                          : (parentId) => setCreatingPage({ parentId })
                      }
                      onChange={(next) => {
                        if (!busy) edit((s) => Object.assign(s, next));
                      }}
                      onSelect={(index) => {
                        setPageIndex(index);
                        setCanvasFocus(undefined);
                        setCanvasFocusIntent(undefined);
                        setPageView('hierarchy');
                        setPageSelection((v) => v + 1);
                        setTab('content');
                        setCanvas('content');
                      }}
                      onSave={() => void perform(save)}
                      busy={busy}
                      dirty={dirty}
                      canEdit={role !== 'viewer'}
                    />
                  )}
                {(tab === 'design' || tab === 'pages' || tab === 'content') &&
                  pageView === 'hierarchy' && (
                    <WebsitePageOutline
                      site={site}
                      selected={pageIndex}
                      onSelect={(index) => {
                        setPageIndex(index);
                        setCanvasFocus(undefined);
                        setCanvasFocusIntent(undefined);
                        setPageSelection((v) => v + 1);
                      }}
                      canEdit={role !== 'viewer'}
                      onAddPage={
                        site.id === studioInterfaceId
                          ? undefined
                          : (parentId = '') => setCreatingPage({ parentId })
                      }
                      onDuplicate={(index) => {
                        if (busy) return;
                        if (site.pages.length >= builderLimits.pages) {
                          setError('This document has reached its page limit.');
                          return;
                        }
                        const copy = duplicatePage(site, site.pages[index]);
                        edit((s) => s.pages.push(copy));
                        setPageIndex(site.pages.length);
                      }}
                      onPaste={(page) => {
                        if (busy) return;
                        if (site.pages.length >= builderLimits.pages) {
                          setError('This document has reached its page limit.');
                          return;
                        }
                        const copy = duplicatePage(site, page);
                        if (!site.pages.some((p) => p.id === page.id)) delete copy.formatLink;
                        edit((s) => s.pages.push(copy));
                        setPageIndex(site.pages.length);
                      }}
                      onDelete={(index) => {
                        if (busy) return;
                        const selected = site.pages[index];
                        if (
                          selected.path === '/' ||
                          !window.confirm(
                            'Delete ' +
                              selected.title +
                              '? Direct page links will be disconnected; linked child layouts will become independent.',
                          )
                        )
                          return;
                        try {
                          edit((s) => Object.assign(s, removePage(s, selected.id)));
                          setPageIndex(0);
                        } catch (e) {
                          setError(
                            e instanceof Error ? e.message : 'The page could not be removed.',
                          );
                        }
                      }}
                      onOptions={(index) => {
                        setPageIndex(index);
                        setCanvasFocus(undefined);
                        setCanvasFocusIntent(undefined);
                        setTab('pages');
                        setFormatOptions(site.pages[index].id);
                        setPageSelection((v) => v + 1);
                      }}
                      managing={tab === 'pages'}
                      onManage={() => setTab(tab === 'pages' ? 'design' : 'pages')}
                    />
                  )}
                <fieldset
                  ref={pageEditor as React.RefObject<HTMLFieldSetElement>}
                  className="panel form-grid builder-fields"
                  hidden={pageView !== 'hierarchy' && ['pages', 'design', 'content'].includes(tab)}
                  disabled={busy || role === 'viewer'}
                >
                  {tab === 'reuse' && (
                    <section className="form-grid" aria-label="Reuse a design">
                      <BuilderStageHeading
                        eyebrow="REUSE"
                        title="Start from something you already made"
                      >
                        Copy a page to keep its layout and write different content. Matching layouts
                        stay connected, and shared changes are reviewed before saving.
                      </BuilderStageHeading>
                      <button
                        type="button"
                        disabled={!page || site.pages.length >= builderLimits.pages}
                        onClick={() => {
                          const copy = duplicatePage(site, page!);
                          edit((s) => s.pages.push(copy));
                          setPageIndex(site.pages.length);
                          setTab('content');
                          setPageSelection((v) => v + 1);
                        }}
                      >
                        Reuse {page?.title || 'this page'} as a new page
                      </button>
                      <p>For a whole website, use File → Make a copy or Merge another document.</p>
                      <details>
                        <summary>Reusable sections and starting layouts</summary>
                        <p>
                          Use the Library for a reusable part of a page. Templates are starting
                          layouts or shared page sections. These use your existing designs and
                          preserve their update rules.
                        </p>
                        <div className="actions">
                          <button type="button" onClick={() => setTab('library')}>
                            Reusable sections
                          </button>
                          <button type="button" onClick={() => setTab('templates')}>
                            Page templates
                          </button>
                        </div>
                      </details>
                    </section>
                  )}
                  {tab === 'content' && (
                    <>
                      <BuilderStageHeading eyebrow="CONTENT" title={page?.title || 'Choose a page'}>
                        Write and replace pictures here. Use Layout only when you want to change the
                        layout.
                      </BuilderStageHeading>
                      <button className="button gold" onClick={() => setCanvas('content')}>
                        Edit text & pictures
                      </button>
                      {[
                        ...new Map(
                          walkBlocks([
                            ...(site.templates.find((t) => t.id === page?.templateId)?.blocks ||
                              []),
                            ...(page?.blocks || []),
                          ])
                            .filter((b) => b.settings.resourceId)
                            .map((b) => [b.settings.resourceId!, b]),
                        ).values(),
                      ].map((b) => (
                        <Link
                          key={b.settings.resourceId}
                          className="button outline"
                          href={
                            '/studio/write?' +
                            new URLSearchParams({ site: site.id, source: b.settings.resourceId! })
                          }
                        >
                          Edit {b.title || 'this section'} entries ↗
                        </Link>
                      ))}
                      <Link href={'/studio/write?site=' + site.id}>
                        Edit entries, reviews and collections ↗
                      </Link>
                      <a
                        href={siteBase(site.id, true) + (page?.path || '/')}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open saved page ↗
                      </a>
                      <details>
                        <summary>Change the page structure</summary>
                        <button onClick={() => setTab('design')}>
                          Open detailed layout editor
                        </button>
                      </details>
                    </>
                  )}
                  {tab === 'design' && (
                    <>
                      <BuilderStageHeading
                        eyebrow="SELECTED PAGE"
                        title={page?.title || 'Choose a page'}
                      >
                        Open the canvas to choose a layout and add components.
                      </BuilderStageHeading>
                      <button
                        type="button"
                        className="button gold design-launch"
                        onClick={() => openPageDesign()}
                      >
                        Open visual page canvas
                      </button>
                      {page?.formatLink && (
                        <details>
                          <summary>Change only this page’s layout</summary>
                          <p>
                            Normal layout editing updates the matching layout family after review.
                            Choose this to customise only selected components on this page.
                          </p>
                          <button onClick={() => openPageDesign(true)}>
                            Customise this page only
                          </button>
                        </details>
                      )}
                      <details>
                        <summary>Replace this page with a starting layout</summary>
                        <p>
                          Choose a preset to replace this page’s editable regions. Existing content
                          remains in saved revision history.
                        </p>
                        <LayoutPicker
                          onChoose={(id) => {
                            if (
                              !window.confirm(
                                'Replace this page’s editable regions with the selected layout?',
                              )
                            )
                              return;
                            const p = layoutPresets.find((p) => p.id === id)!.build();
                            edit((s) => {
                              s.pages[pageIndex].blocks = p.blocks;
                              s.pages[pageIndex].frame = p.frame;
                            });
                            setDesignPageId(page!.id);
                            setCanvas('page');
                          }}
                        />
                      </details>
                      <details>
                        <summary>How shared templates work</summary>
                        <p>
                          Create a template in the Templates tab, or save a design as a reusable
                          template. Pages can inherit its shared sections; edit those through the
                          template canvas. Use the Reuse dock to insert independent copies of saved
                          sections.
                        </p>
                      </details>
                    </>
                  )}
                  {tab === 'library' && (
                    <SectionLibrary
                      site={site}
                      edit={edit}
                      onOpen={(id) => {
                        setComponentId(id);
                        setCanvas('component');
                      }}
                    />
                  )}
                  {tab === 'data' && (
                    <DataWorkshop
                      key={site.id}
                      siteId={site.id}
                      initialSourceId={sourceId}
                      onSelect={setSourceId}
                    />
                  )}
                  {tab === 'pages' && (
                    <>
                      <button
                        className="page-settings-back"
                        onClick={() =>
                          stageHeading.current
                            ?.closest('.site-workshop')
                            ?.querySelector('.page-outline')
                            ?.scrollIntoView({ block: 'start', behavior: 'instant' })
                        }
                      >
                        ← Back to pages
                      </button>
                      <BuilderStageHeading
                        eyebrow="PAGE SETTINGS"
                        title={page?.title || 'Choose a page'}
                      >
                        Select a page in the outline. These settings control its name and place in
                        your website.
                      </BuilderStageHeading>
                      {page && (
                        <>
                          <label>
                            Page name
                            <input
                              value={page.title}
                              maxLength={180}
                              onChange={(e) =>
                                edit((s) => {
                                  renamePageLabel(s, s.pages[pageIndex].id, e.target.value);
                                })
                              }
                            />
                          </label>
                          <label>
                            Parent page
                            <select
                              disabled={page.path === '/'}
                              value={
                                site.pages
                                  .filter(
                                    (p) =>
                                      p.id !== page.id &&
                                      p.path !== '/' &&
                                      page.path.startsWith(p.path + '/'),
                                  )
                                  .sort((a, b) => b.path.length - a.path.length)[0]?.id || ''
                              }
                              onChange={(e) => {
                                try {
                                  edit((s) =>
                                    Object.assign(s, movePage(s, page.id, e.target.value)),
                                  );
                                } catch (error) {
                                  setError(
                                    error instanceof Error
                                      ? error.message
                                      : 'The page could not be moved.',
                                  );
                                }
                              }}
                            >
                              <option value="">Top level</option>
                              {site.pages
                                .filter(
                                  (p) =>
                                    p.id !== page.id &&
                                    p.path !== '/' &&
                                    canNestDocumentPage(site, p.path) &&
                                    !p.path.startsWith(page.path + '/'),
                                )
                                .map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.title}
                                  </option>
                                ))}
                            </select>
                          </label>
                          <small>
                            Used in the page list, browser tab and default menu labels. Edit on-page
                            headings in Content.
                          </small>
                          <div className="actions">
                            <button
                              type="button"
                              className="button gold"
                              onClick={() => openPageDesign()}
                            >
                              Open visual page canvas
                            </button>
                            <button
                              type="button"
                              className="button outline"
                              onClick={() => {
                                setTab('content');
                                setCanvas('content');
                              }}
                            >
                              Edit page content
                            </button>
                          </div>
                          <details
                            className="page-settings-advanced"
                            open={formatOptions === page.id}
                          >
                            <summary>Advanced page options</summary>
                            <details className="page-address-options">
                              <summary>Page address & search description</summary>
                              <p>
                                Page address: <code>{page.path}</code>
                              </p>
                              <button
                                type="button"
                                disabled={page.path === '/'}
                                onClick={() => setAddressPage(page.id)}
                              >
                                Change page address…
                              </button>
                              <label>
                                Page description
                                <input
                                  value={page.description}
                                  maxLength={500}
                                  onChange={(e) =>
                                    edit((s) => {
                                      s.pages[pageIndex].description = e.target.value;
                                    })
                                  }
                                />
                              </label>
                            </details>
                            <PageFormatTools
                              site={site}
                              page={page}
                              open={formatOptions === page.id}
                              onChange={(next) => edit((s) => Object.assign(s, next))}
                              onEditShared={(id) => {
                                setDesignPageId(id);
                                setCanvas('page');
                              }}
                            />
                            <details>
                              <summary>Advanced page editing</summary>
                              <button onClick={() => setCanvas('advanced')}>
                                Open full page editor
                              </button>
                            </details>
                            <details>
                              <summary>How this page appears when embedded</summary>
                              <PagePresentationEditor
                                site={site}
                                page={page}
                                onChange={(presentation) =>
                                  edit((s) => {
                                    s.pages[pageIndex].presentation = presentation;
                                  })
                                }
                              />
                            </details>
                            <details>
                              <summary>Advanced reusable-template binding</summary>
                              <label>
                                Page template
                                <select
                                  value={page.templateId}
                                  onChange={(e) =>
                                    edit((s) => {
                                      s.pages[pageIndex].templateId = e.target.value;
                                    })
                                  }
                                >
                                  {templates}
                                </select>
                              </label>
                            </details>
                            <details>
                              <summary>Advanced component forms</summary>
                              <BlockEditor
                                blocks={page.blocks}
                                collections={site.collections}
                                siteId={site.id}
                                onChange={(blocks) =>
                                  edit((s) => {
                                    s.pages[pageIndex].blocks = blocks;
                                  })
                                }
                                upload={(f, set) => void perform(() => upload(f, set))}
                              />
                            </details>
                            <div className="actions">
                              <button
                                type="button"
                                className="button outline"
                                disabled={
                                  site.navigation.length >= 16 ||
                                  site.navigation.some((n) => n.path === page.path)
                                }
                                onClick={() =>
                                  edit((s) =>
                                    s.navigation.push({ label: page.title, path: page.path }),
                                  )
                                }
                              >
                                Add page to navigation
                              </button>
                              <button
                                type="button"
                                className="button outline"
                                onClick={() => {
                                  const id = 'template-' + uuid();
                                  edit((s) => {
                                    s.templates.push(
                                      capturePagePreset(
                                        s,
                                        s.pages[pageIndex],
                                        page.title + ' preset',
                                        id,
                                      ),
                                    );
                                    s.pages[pageIndex].frame = {
                                      navigationStyle: 'inherit',
                                      composition: 'inherit',
                                    };
                                    s.pages[pageIndex].templateId = id;
                                    s.pages[pageIndex].blocks = [];
                                  });
                                  setTemplateIndex(site.templates.length);
                                  setTab('templates');
                                }}
                              >
                                Turn page into template preset
                              </button>
                              {page.path !== '/' && (
                                <button
                                  type="button"
                                  className="text-button"
                                  onClick={() => {
                                    if (
                                      !window.confirm('Remove this page and its navigation links?')
                                    )
                                      return;
                                    try {
                                      edit((s) => Object.assign(s, removePage(s, page.id)));
                                      setPageIndex(0);
                                    } catch (e) {
                                      setError(
                                        e instanceof Error
                                          ? e.message
                                          : 'The page could not be removed.',
                                      );
                                    }
                                  }}
                                >
                                  Remove page
                                </button>
                              )}
                            </div>
                          </details>
                        </>
                      )}
                    </>
                  )}
                  {tab === 'templates' && (
                    <>
                      <div className="actions">
                        <button
                          type="button"
                          className="button outline"
                          disabled={!template}
                          onClick={() => {
                            if (template)
                              download(template.id + '-preset.json', {
                                format: 'in-between-template',
                                schemaVersion: 1,
                                template,
                              });
                          }}
                        >
                          Export template preset
                        </button>
                        <button
                          type="button"
                          className="button outline"
                          disabled={!template}
                          onClick={() => {
                            if (template)
                              download(
                                template.id + '-library.json',
                                exportPageTemplate(site, template),
                              );
                          }}
                        >
                          Export template with dependencies
                        </button>
                        <button
                          type="button"
                          className="button outline"
                          onClick={() => presetFile.current?.click()}
                        >
                          Import template preset
                        </button>
                        <input
                          hidden
                          type="file"
                          ref={presetFile}
                          accept="application/json,.json"
                          aria-label="Import template preset file"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            void perform(async () => {
                              if (file.size > 300000)
                                throw Error('Template packs must be under 300 KB');
                              const pack = templatePackSchema.parse(JSON.parse(await file.text()));
                              const preset = {
                                ...pack.template,
                                id: 'template-' + uuid(),
                                name: pack.template.name + ' copy',
                              };
                              edit((s) => s.templates.push(preset));
                              setTemplateIndex(site.templates.length);
                              setNotice(
                                'Template preset imported into the site draft. Check collection and media references before saving.',
                              );
                            });
                          }}
                        />
                      </div>

                      <p>
                        Template blocks are shared at render time. Page blocks follow the template.
                        Article templates can use {'{{title}}, {{summary}}, {{body}}'} and custom
                        field IDs such as {'{{rating}}'} in their text.
                      </p>
                      <label>
                        Template
                        <select
                          value={templateIndex}
                          onChange={(e) => setTemplateIndex(Number(e.target.value))}
                        >
                          {site.templates.map((t, i) => (
                            <option key={t.id} value={i}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="button outline"
                        onClick={() => {
                          edit((s) =>
                            s.templates.push({
                              navigationStyle: 'inherit',
                              composition: 'stack',
                              navigation: [],
                              id: 'template-' + uuid(),
                              name: 'Article preset',
                              blocks: [
                                { ...newBlock('hero'), title: '{{title}}', text: '{{summary}}' },
                                { ...newBlock('markdown'), text: '{{body}}' },
                              ],
                            }),
                          );
                          setTemplateIndex(site.templates.length);
                        }}
                      >
                        Add template
                      </button>
                      {template && (
                        <>
                          <label>
                            Template navigation position
                            <select
                              value={template.navigationStyle}
                              onChange={(e) =>
                                edit((s) => {
                                  s.templates[templateIndex].navigationStyle = e.target
                                    .value as typeof template.navigationStyle;
                                })
                              }
                            >
                              {['inherit', ...navigationStyles].map((v) => (
                                <option key={v}>{v}</option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Template page composition
                            <select
                              value={template.composition}
                              onChange={(e) =>
                                edit((s) => {
                                  s.templates[templateIndex].composition = e.target
                                    .value as typeof template.composition;
                                })
                              }
                            >
                              {['stack', 'magazine', 'dashboard'].map((v) => (
                                <option key={v}>{v}</option>
                              ))}
                            </select>
                          </label>
                          <details>
                            <summary>Template-specific navigation</summary>
                            <p>Leave empty to inherit the website navigation.</p>
                            {template.navigation.map((n, i) => (
                              <div className="builder-row" key={i}>
                                <label>
                                  Template link label
                                  <input
                                    value={n.label}
                                    onChange={(e) =>
                                      edit((s) => {
                                        s.templates[templateIndex].navigation[i].label =
                                          e.target.value;
                                      })
                                    }
                                  />
                                </label>
                                <label>
                                  Template link path
                                  <input
                                    value={n.path}
                                    onChange={(e) =>
                                      edit((s) => {
                                        s.templates[templateIndex].navigation[i].path =
                                          e.target.value;
                                      })
                                    }
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    edit((s) => s.templates[templateIndex].navigation.splice(i, 1))
                                  }
                                >
                                  Remove template link
                                </button>
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() =>
                                edit((s) =>
                                  s.templates[templateIndex].navigation.push({
                                    label: 'Home',
                                    path: '/',
                                  }),
                                )
                              }
                            >
                              Add template navigation link
                            </button>
                          </details>
                          <label>
                            Template name
                            <input
                              value={template.name}
                              onChange={(e) =>
                                edit((s) => {
                                  s.templates[templateIndex].name = e.target.value;
                                })
                              }
                            />
                          </label>
                          <button
                            type="button"
                            className="button gold"
                            onClick={() => setCanvas('template')}
                          >
                            Open visual template canvas
                          </button>
                          <details>
                            <summary>Advanced template component forms</summary>
                            <BlockEditor
                              blocks={template.blocks}
                              collections={site.collections}
                              siteId={site.id}
                              onChange={(blocks) =>
                                edit((s) => {
                                  s.templates[templateIndex].blocks = blocks;
                                })
                              }
                              upload={(f, set) => void perform(() => upload(f, set))}
                            />
                          </details>
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => {
                              if (
                                !window.confirm(
                                  'Remove template? References must be removed before saving.',
                                )
                              )
                                return;
                              edit((s) => s.templates.splice(templateIndex, 1));
                              setTemplateIndex(0);
                            }}
                          >
                            Remove template
                          </button>
                        </>
                      )}
                    </>
                  )}
                  {tab === 'collections' && (
                    <>
                      <p>
                        Each section is its own content type, with a listing page, article pages and
                        optional typed fields. Item visibility is applied when you publish the site.
                      </p>
                      <button
                        type="button"
                        className="button outline"
                        onClick={() => {
                          const id = 'section-' + uuid();
                          edit((s) => {
                            s.collections.push({
                              id,
                              name: 'New blog section',
                              path: '/' + id,
                              description: '',
                              templateId: '',
                              fields: [],
                              items: [],
                            });
                            s.navigation.push({ label: 'New blog section', path: '/' + id });
                          });
                          setCollectionIndex(site.collections.length);
                          setItemIndex(0);
                        }}
                      >
                        Add content section
                      </button>
                      {site.collections.length > 0 && (
                        <label>
                          Content section
                          <select
                            value={collectionIndex}
                            onChange={(e) => {
                              setCollectionIndex(Number(e.target.value));
                              setItemIndex(0);
                            }}
                          >
                            {site.collections.map((c, i) => (
                              <option key={c.id} value={i}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {collection && (
                        <>
                          <label>
                            Section name
                            <input
                              value={collection.name}
                              onChange={(e) =>
                                edit((s) => {
                                  s.collections[collectionIndex].name = e.target.value;
                                })
                              }
                            />
                          </label>
                          <label>
                            Section path
                            <input
                              value={collection.path}
                              onChange={(e) =>
                                edit((s) => {
                                  const old = s.collections[collectionIndex].path;
                                  s.collections[collectionIndex].path = e.target.value;
                                  s.navigation.forEach((n) => {
                                    if (n.path === old) n.path = e.target.value;
                                  });
                                })
                              }
                            />
                          </label>
                          <label>
                            Section description
                            <textarea
                              value={collection.description}
                              onChange={(e) =>
                                edit((s) => {
                                  s.collections[collectionIndex].description = e.target.value;
                                })
                              }
                            />
                          </label>
                          <label>
                            Article template
                            <select
                              value={collection.templateId}
                              onChange={(e) =>
                                edit((s) => {
                                  s.collections[collectionIndex].templateId = e.target.value;
                                })
                              }
                            >
                              {templates}
                            </select>
                          </label>
                          <details>
                            <summary>Custom fields ({collection.fields.length})</summary>
                            {collection.fields.map((f, i) => (
                              <div className="builder-row" key={i}>
                                <label>
                                  Field ID
                                  <input
                                    value={f.id}
                                    onChange={(e) =>
                                      edit((s) => {
                                        const c = s.collections[collectionIndex],
                                          old = c.fields[i].id;
                                        c.fields[i].id = e.target.value;
                                        c.items.forEach((item) => {
                                          if (old in item.values) {
                                            item.values[e.target.value] = item.values[old];
                                            delete item.values[old];
                                          }
                                        });
                                      })
                                    }
                                  />
                                </label>
                                <label>
                                  Field label
                                  <input
                                    value={f.label}
                                    onChange={(e) =>
                                      edit((s) => {
                                        s.collections[collectionIndex].fields[i].label =
                                          e.target.value;
                                      })
                                    }
                                  />
                                </label>
                                <label>
                                  Field type
                                  <select
                                    value={f.type}
                                    onChange={(e) =>
                                      edit((s) => {
                                        s.collections[collectionIndex].fields[i].type = e.target
                                          .value as typeof f.type;
                                      })
                                    }
                                  >
                                    {[
                                      'text',
                                      'markdown',
                                      'number',
                                      'date',
                                      'url',
                                      'image',
                                      'video',
                                      'boolean',
                                    ].map((type) => (
                                      <option key={type}>{type}</option>
                                    ))}
                                  </select>
                                </label>
                                <label>
                                  Required
                                  <input
                                    type="checkbox"
                                    checked={f.required}
                                    onChange={(e) =>
                                      edit((s) => {
                                        s.collections[collectionIndex].fields[i].required =
                                          e.target.checked;
                                      })
                                    }
                                  />
                                </label>
                                <button
                                  type="button"
                                  className="text-button"
                                  onClick={() =>
                                    edit((s) => {
                                      const c = s.collections[collectionIndex];
                                      c.fields.splice(i, 1);
                                      c.items.forEach((item) => delete item.values[f.id]);
                                    })
                                  }
                                >
                                  Remove field
                                </button>
                              </div>
                            ))}
                            <button
                              type="button"
                              className="button outline"
                              onClick={() =>
                                edit((s) =>
                                  s.collections[collectionIndex].fields.push({
                                    id: 'field-' + uuid(),
                                    label: 'New field',
                                    type: 'text',
                                    required: false,
                                  }),
                                )
                              }
                            >
                              Add custom field
                            </button>
                          </details>
                          <hr />
                          <button
                            type="button"
                            className="button gold"
                            onClick={() => {
                              const values: SiteDefinition['collections'][number]['items'][number]['values'] =
                                {};
                              collection.fields.forEach((f) => {
                                if (f.type === 'boolean') values[f.id] = false;
                              });
                              edit((s) =>
                                s.collections[collectionIndex].items.push({
                                  id: 'post-' + uuid(),
                                  title: 'New post',
                                  summary: '',
                                  body: '',
                                  status: 'draft',
                                  values,
                                }),
                              );
                              setItemIndex(collection.items.length);
                            }}
                          >
                            New section post
                          </button>
                          {collection.items.length > 0 && (
                            <label>
                              Section post
                              <select
                                value={itemIndex}
                                onChange={(e) => setItemIndex(Number(e.target.value))}
                              >
                                {collection.items.map((i, n) => (
                                  <option key={i.id} value={n}>
                                    {i.title} · {i.status}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                          {item && (
                            <>
                              <label>
                                Post address
                                <input
                                  value={item.id}
                                  onChange={(e) =>
                                    edit((s) => {
                                      s.collections[collectionIndex].items[itemIndex].id =
                                        e.target.value;
                                    })
                                  }
                                />
                              </label>
                              <label>
                                Post title
                                <input
                                  value={item.title}
                                  onChange={(e) =>
                                    edit((s) => {
                                      s.collections[collectionIndex].items[itemIndex].title =
                                        e.target.value;
                                    })
                                  }
                                />
                              </label>
                              <label>
                                Post summary
                                <textarea
                                  value={item.summary}
                                  onChange={(e) =>
                                    edit((s) => {
                                      s.collections[collectionIndex].items[itemIndex].summary =
                                        e.target.value;
                                    })
                                  }
                                />
                              </label>
                              <label>
                                Post Markdown
                                <textarea
                                  className="body-editor"
                                  value={item.body}
                                  onChange={(e) =>
                                    edit((s) => {
                                      s.collections[collectionIndex].items[itemIndex].body =
                                        e.target.value;
                                    })
                                  }
                                />
                              </label>
                              <label>
                                Post visibility
                                <select
                                  value={item.status}
                                  onChange={(e) =>
                                    edit((s) => {
                                      s.collections[collectionIndex].items[itemIndex].status = e
                                        .target.value as 'draft' | 'published';
                                    })
                                  }
                                >
                                  <option value="draft">Private draft</option>
                                  <option value="published">Include when site is published</option>
                                </select>
                              </label>
                              {collection.fields.map((f) => (
                                <label key={f.id}>
                                  {f.label}
                                  {f.required ? ' *' : ''}
                                  {f.type === 'boolean' ? (
                                    <input
                                      type="checkbox"
                                      checked={item.values[f.id] === true}
                                      onChange={(e) =>
                                        edit((s) => {
                                          s.collections[collectionIndex].items[itemIndex].values[
                                            f.id
                                          ] = e.target.checked;
                                        })
                                      }
                                    />
                                  ) : f.type === 'markdown' ? (
                                    <textarea
                                      value={String(item.values[f.id] ?? '')}
                                      onChange={(e) =>
                                        edit((s) => {
                                          s.collections[collectionIndex].items[itemIndex].values[
                                            f.id
                                          ] = e.target.value;
                                        })
                                      }
                                    />
                                  ) : (
                                    <input
                                      type={
                                        f.type === 'number'
                                          ? 'number'
                                          : f.type === 'date'
                                            ? 'date'
                                            : 'text'
                                      }
                                      value={String(item.values[f.id] ?? '')}
                                      onChange={(e) =>
                                        edit((s) => {
                                          const values =
                                            s.collections[collectionIndex].items[itemIndex].values;
                                          if (e.target.value === '') delete values[f.id];
                                          else
                                            values[f.id] =
                                              f.type === 'number'
                                                ? Number(e.target.value)
                                                : e.target.value;
                                        })
                                      }
                                    />
                                  )}
                                  {f.type === 'image' && (
                                    <input
                                      type="file"
                                      accept="image/jpeg,image/png,image/webp"
                                      onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        e.target.value = '';
                                        if (file)
                                          void perform(() =>
                                            upload(file, (url) =>
                                              edit((s) => {
                                                s.collections[collectionIndex].items[
                                                  itemIndex
                                                ].values[f.id] = url;
                                              }),
                                            ),
                                          );
                                      }}
                                    />
                                  )}
                                  {f.type === 'video' && (
                                    <input
                                      type="file"
                                      accept="video/mp4,video/webm"
                                      onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        e.target.value = '';
                                        if (file)
                                          void perform(async () => {
                                            const url = await uploadVideo(file, site.id);
                                            edit((s) => {
                                              s.collections[collectionIndex].items[
                                                itemIndex
                                              ].values[f.id] = url;
                                            });
                                          });
                                      }}
                                    />
                                  )}
                                </label>
                              ))}
                              <button
                                type="button"
                                className="text-button"
                                onClick={() => {
                                  if (window.confirm('Remove this post from the site draft?')) {
                                    edit((s) =>
                                      s.collections[collectionIndex].items.splice(itemIndex, 1),
                                    );
                                    setItemIndex(0);
                                  }
                                }}
                              >
                                Remove section post
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => {
                              if (!window.confirm('Remove the entire section and its posts?'))
                                return;
                              edit((s) => {
                                s.collections.splice(collectionIndex, 1);
                                s.navigation = s.navigation.filter(
                                  (n) => n.path !== collection.path,
                                );
                              });
                              setCollectionIndex(0);
                              setItemIndex(0);
                            }}
                          >
                            Remove content section
                          </button>
                        </>
                      )}
                    </>
                  )}
                  {tab === 'appearance' && (
                    <>
                      <h2>Shared design tokens</h2>
                      <label>
                        Website footer
                        <select
                          value={site.theme.footerStyle || 'standard'}
                          onChange={(e) =>
                            edit((s) => {
                              s.theme.footerStyle = e.target.value as 'standard' | 'none';
                            })
                          }
                        >
                          <option value="standard">Standard footer</option>
                          <option value="none">No footer — design your own page ending</option>
                        </select>
                      </label>
                      {(
                        [
                          ['spacing', ['compact', 'comfortable', 'spacious']],
                          ['radius', ['square', 'soft', 'rounded']],
                          ['typography', ['small', 'regular', 'large']],
                        ] as const
                      ).map(([key, options]) => (
                        <label key={key}>
                          {key}
                          <select
                            value={site.theme[key] || ''}
                            onChange={(e) =>
                              edit((s) => {
                                if (e.target.value)
                                  Object.assign(s.theme, { [key]: e.target.value });
                                else delete s.theme[key];
                              })
                            }
                          >
                            <option value="">Automatic</option>
                            {options.map((v) => (
                              <option key={v} value={v}>
                                {v}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                      {site.id !== 'main' && (
                        <div className="actions">
                          <button
                            type="button"
                            className="button outline"
                            disabled={dirty || !record.publishedRevision}
                            onClick={() => {
                              if (
                                !window.confirm(
                                  'Remove this website from published view? Its private draft and history will remain.',
                                )
                              )
                                return;
                              void perform(async () => {
                                await request(`admin/sites/${site.id}/unpublish`, {
                                  method: 'POST',
                                  headers: { 'content-type': 'application/json' },
                                  body: JSON.stringify({ revision: record.revision }),
                                });
                                await load(site.id);
                                setNotice('Website unpublished.');
                              });
                            }}
                          >
                            Unpublish website
                          </button>
                          <button
                            type="button"
                            className="text-button"
                            disabled={dirty || !!record.publishedRevision}
                            onClick={() => {
                              if (
                                !window.confirm(
                                  'Permanently delete this unpublished website and all its saved revisions?',
                                )
                              )
                                return;
                              void perform(async () => {
                                await request(
                                  `admin/sites/${site.id}?revision=${record.revision}`,
                                  {
                                    method: 'DELETE',
                                  },
                                );
                                await load();
                                setNotice('Website deleted.');
                              });
                            }}
                          >
                            Delete website
                          </button>
                        </div>
                      )}

                      <div className="actions">
                        <button
                          type="button"
                          className="button outline"
                          onClick={() =>
                            download(site.id + '-theme.json', {
                              format: 'in-between-theme',
                              schemaVersion: 1,
                              theme: site.theme,
                            })
                          }
                        >
                          Export reusable theme
                        </button>
                        <button
                          type="button"
                          className="button outline"
                          onClick={() => themeFile.current?.click()}
                        >
                          Import reusable theme
                        </button>
                        <input
                          ref={themeFile}
                          type="file"
                          accept="application/json,.json"
                          hidden
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            void perform(async () => {
                              if (file.size > 20000) throw Error('Theme packs must be under 20 KB');
                              const pack = themePackSchema.parse(JSON.parse(await file.text()));
                              edit((s) => {
                                s.theme = pack.theme;
                              });
                              setNotice(
                                'Theme imported into the private draft. Preview before publishing.',
                              );
                            });
                          }}
                        />
                      </div>
                      <p>
                        Share colors, typography and global menu style without exporting pages,
                        posts or account data.
                      </p>
                      <label>
                        Website name
                        <input
                          value={site.name}
                          onChange={(e) =>
                            edit((s) => {
                              s.name = e.target.value;
                            })
                          }
                        />
                      </label>
                      <label>
                        Website description
                        <input
                          value={site.description}
                          onChange={(e) =>
                            edit((s) => {
                              s.description = e.target.value;
                            })
                          }
                        />
                      </label>
                      <label>
                        Footer text
                        <textarea
                          value={site.footer}
                          onChange={(e) =>
                            edit((s) => {
                              s.footer = e.target.value;
                            })
                          }
                        />
                      </label>
                      <div className="builder-row">
                        {(['background', 'foreground', 'accent', 'surface'] as const).map(
                          (color) => (
                            <label key={color}>
                              {color}
                              <input
                                type="color"
                                value={site.theme[color]}
                                onChange={(e) =>
                                  edit((s) => {
                                    s.theme[color] = e.target.value;
                                  })
                                }
                              />
                            </label>
                          ),
                        )}
                      </div>
                      <label>
                        Navigation layout
                        <select
                          value={site.theme.navigationStyle}
                          onChange={(e) =>
                            edit((s) => {
                              s.theme.navigationStyle = e.target
                                .value as SiteDefinition['theme']['navigationStyle'];
                            })
                          }
                        >
                          {navigationStyles.map((v) => (
                            <option key={v} value={v}>
                              {
                                {
                                  top: 'Top navigation bar',
                                  sidebar: 'Left sidebar navigation',
                                  'sidebar-right': 'Right sidebar navigation',
                                  bottom: 'Bottom navigation',
                                  minimal: 'Minimal / menu button',
                                  none: 'No global menu; place navigation modules yourself',
                                }[v]
                              }
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Heading font
                        <select
                          value={site.theme.font}
                          onChange={(e) =>
                            edit((s) => {
                              s.theme.font = e.target.value as 'serif' | 'sans';
                            })
                          }
                        >
                          <option value="serif">Editorial serif</option>
                          <option value="sans">Modern sans</option>
                        </select>
                      </label>
                      <label>
                        Motion
                        <select
                          value={site.theme.motion}
                          onChange={(e) =>
                            edit((s) => {
                              s.theme.motion = e.target.value as 'full' | 'reduced';
                            })
                          }
                        >
                          <option value="full">Follow visitor preference</option>
                          <option value="reduced">Reduce animations</option>
                        </select>
                      </label>
                    </>
                  )}
                  {tab === 'navigation' && (
                    <>
                      <p>
                        Local paths refer to this website; HTTPS addresses open external
                        destinations.
                      </p>
                      {site.navigation.map((n, i) => (
                        <div key={i} className="builder-row">
                          <label>
                            Link label
                            <input
                              value={n.label}
                              onChange={(e) =>
                                edit((s) => {
                                  s.navigation[i].label = e.target.value;
                                })
                              }
                            />
                          </label>
                          <label>
                            Link destination
                            <input
                              value={n.path}
                              onChange={(e) =>
                                edit((s) => {
                                  s.navigation[i].path = e.target.value;
                                })
                              }
                            />
                          </label>
                          <button
                            type="button"
                            disabled={!i}
                            onClick={() =>
                              edit((s) => {
                                [s.navigation[i - 1], s.navigation[i]] = [
                                  s.navigation[i],
                                  s.navigation[i - 1],
                                ];
                              })
                            }
                          >
                            Move link up
                          </button>
                          <button
                            type="button"
                            onClick={() => edit((s) => s.navigation.splice(i, 1))}
                          >
                            Remove link
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        className="button outline"
                        onClick={() =>
                          edit((s) => s.navigation.push({ label: 'New link', path: '/' }))
                        }
                      >
                        Add navigation link
                      </button>
                    </>
                  )}
                  {tab === 'source' && (
                    <>
                      <p>
                        This versioned JSON document is the site source. It contains the page tree,
                        templates, theme, navigation, content types and posts. It contains no
                        executable scripts.
                      </p>
                      <div className="actions">
                        <button
                          type="button"
                          className="button outline"
                          onClick={() => download(site.id + '-site.json', siteSchema.parse(site))}
                        >
                          Export site source
                        </button>
                        <button
                          type="button"
                          className="button outline"
                          onClick={() => importFile.current?.click()}
                        >
                          Import site source
                        </button>
                        <button
                          type="button"
                          className="button outline"
                          onClick={() =>
                            void perform(async () => {
                              const parsed = siteSchema.parse(JSON.parse(source));
                              if (parsed.id !== site.id)
                                throw Error(
                                  'The source ID must match this website. Use import to create a separate website.',
                                );
                              setSite(parsed);
                              setSourceDirty(false);
                              setNotice('Source validated. Save the draft to persist it.');
                            })
                          }
                        >
                          Apply edited source
                        </button>
                      </div>
                      <textarea
                        className="body-editor builder-source"
                        aria-label="Site source JSON"
                        value={source}
                        onChange={(e) => {
                          setSource(e.target.value);
                          setSourceDirty(e.target.value !== JSON.stringify(site, null, 2));
                        }}
                      />
                      <input
                        hidden
                        ref={importFile}
                        type="file"
                        accept="application/json,.json"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (!f || !discard()) return;
                          void perform(async () => {
                            if (f.size > 900000) throw Error('Site source must be under 900 KB');
                            const definition = siteSchema.parse(JSON.parse(await f.text()));
                            if (definition.id === site.id) {
                              setSite(definition);
                              setSource(JSON.stringify(definition, null, 2));
                            } else {
                              if (!window.confirm('Create a separate website from this source?'))
                                return;
                              const saved = siteRecord.parse(
                                await request('admin/sites', {
                                  method: 'POST',
                                  headers: { 'content-type': 'application/json' },
                                  body: JSON.stringify(definition),
                                }),
                              );
                              choose(saved);
                            }
                            setNotice('Source imported. Review before publishing.');
                          });
                        }}
                      />
                    </>
                  )}
                  {tab === 'history' && (
                    <>
                      <p>
                        Up to 50 saved revisions per website. Restoring creates a new draft revision
                        and leaves the published site unchanged.
                      </p>
                      {history.map((v) => (
                        <div key={v.revision} className="builder-row">
                          <span>
                            Revision {v.revision} · {new Date(v.createdAt).toLocaleString()} ·{' '}
                            {v.author || 'Owner'}
                          </span>
                          <button
                            type="button"
                            className="button outline"
                            onClick={() => {
                              if (
                                !discard() ||
                                !window.confirm(
                                  'Restore this saved revision into a new private draft?',
                                )
                              )
                                return;
                              void perform(async () => {
                                const saved = siteRecord.parse(
                                  await request(`admin/sites/${site.id}/restore`, {
                                    method: 'POST',
                                    headers: { 'content-type': 'application/json' },
                                    body: JSON.stringify({
                                      revision: record.revision,
                                      fromRevision: v.revision,
                                    }),
                                  }),
                                );
                                choose(saved);
                                setNotice('Historical revision restored as a private draft.');
                              });
                            }}
                          >
                            Restore revision {v.revision}
                          </button>
                        </div>
                      ))}
                    </>
                  )}
                </fieldset>
              </div>
            </>
          )}
        </StudioBinding>
      </StudioSurface>{' '}
    </div>
  );
}
function BlockEditor({
  blocks,
  onChange,
  collections,
  upload,
  siteId,
}: {
  blocks: SiteBlock[];
  onChange: (b: SiteBlock[]) => void;
  collections: SiteDefinition['collections'];
  siteId: string;
  upload: (f: File, set: (url: string) => void) => void;
}) {
  function edit(index: number, patch: Partial<SiteBlock>) {
    onChange(blocks.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  }
  return (
    <div className="form-grid">
      <h2>Page blocks</h2>
      {blocks.map((b, i) => (
        <details className="builder-block" key={b.id} open>
          <summary>
            Block {i + 1} · {b.kind}
            {b.title ? ' · ' + b.title : ''}
          </summary>
          <div className="form-grid">
            <ModuleSettingsEditor
              siteId={siteId}
              kind={b.kind}
              value={b.settings}
              onChange={(settings) => edit(i, { settings })}
            />
            <label>
              Block kind
              <select
                value={b.kind}
                onChange={(e) => edit(i, { kind: e.target.value as SiteBlock['kind'] })}
              >
                {blockKinds.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            {b.kind === 'feature' ? (
              <label>
                Built-in feature
                <select
                  value={b.feature}
                  onChange={(e) => edit(i, { feature: e.target.value as SiteBlock['feature'] })}
                >
                  {featureNames.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
            ) : (
              <>
                <label>
                  Block title
                  <input
                    maxLength={180}
                    value={b.title}
                    onChange={(e) => edit(i, { title: e.target.value })}
                  />
                </label>
                {b.kind !== 'collection' && (
                  <label>
                    {b.kind === 'markdown' ? 'Markdown text' : 'Block text'}
                    <textarea
                      className={b.kind === 'markdown' ? 'body-editor' : ''}
                      value={b.text}
                      onChange={(e) => edit(i, { text: e.target.value })}
                    />
                  </label>
                )}
                {['hero', 'links'].includes(b.kind) && (
                  <label>
                    Block link
                    <input value={b.href} onChange={(e) => edit(i, { href: e.target.value })} />
                  </label>
                )}
                {b.kind === 'image' && (
                  <>
                    <label>
                      Uploaded image URL
                      <input
                        value={b.imageUrl || ''}
                        onChange={(e) => edit(i, { imageUrl: e.target.value || null })}
                      />
                    </label>
                    <label>
                      Upload block image
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) upload(file, (url) => edit(i, { imageUrl: url }));
                        }}
                      />
                    </label>
                    {b.imageUrl && (
                      <img className="upload-preview" src={b.imageUrl} alt="Block image preview" />
                    )}
                  </>
                )}
                {b.kind === 'hero' && (
                  <label>
                    Hero layout
                    <select
                      value={b.layout}
                      onChange={(e) => edit(i, { layout: e.target.value as 'grid' | 'list' })}
                    >
                      <option value="grid">Split with artwork</option>
                      <option value="list">Text only</option>
                    </select>
                  </label>
                )}
                {b.kind === 'collection' && (
                  <>
                    <label>
                      Block content section
                      <select
                        value={b.collectionId}
                        onChange={(e) => edit(i, { collectionId: e.target.value })}
                      >
                        <option value="">Choose a section</option>
                        {collections.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Section layout
                      <select
                        value={b.layout}
                        onChange={(e) => edit(i, { layout: e.target.value as 'grid' | 'list' })}
                      >
                        <option value="grid">Cards</option>
                        <option value="list">List</option>
                      </select>
                    </label>
                  </>
                )}
              </>
            )}
            {b.kind === 'layout' && (
              <BlockEditor
                blocks={b.children}
                collections={collections}
                siteId={siteId}
                onChange={(children) => edit(i, { children })}
                upload={upload}
              />
            )}
            <div className="actions">
              <button
                type="button"
                disabled={!i}
                onClick={() => {
                  const next = [...blocks];
                  [next[i - 1], next[i]] = [next[i], next[i - 1]];
                  onChange(next);
                }}
              >
                Move block up
              </button>
              <button
                type="button"
                disabled={i === blocks.length - 1}
                onClick={() => {
                  const next = [...blocks];
                  [next[i + 1], next[i]] = [next[i], next[i + 1]];
                  onChange(next);
                }}
              >
                Move block down
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange([
                    ...blocks.slice(0, i + 1),
                    { ...b, id: 'block-' + uuid() },
                    ...blocks.slice(i + 1),
                  ])
                }
              >
                Duplicate block
              </button>
              <button type="button" onClick={() => onChange(blocks.filter((_, n) => n !== i))}>
                Remove block
              </button>
            </div>
          </div>
        </details>
      ))}
      <div className="actions">
        {blockKinds.map((kind) => (
          <button
            type="button"
            className="button outline"
            key={kind}
            onClick={() => onChange([...blocks, newBlock(kind)])}
          >
            Add {kind} block
          </button>
        ))}
      </div>
    </div>
  );
}
