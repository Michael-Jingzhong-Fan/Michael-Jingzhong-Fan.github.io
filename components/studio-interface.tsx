'use client';
import {
  Children,
  isValidElement,
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { request, ApiError } from '@/lib/api';
import {
  builtinStudioInterface,
  compileStudioInterface,
  interfacePartTitle,
  type StudioPartName,
  type StudioSurfaceName,
} from '@/lib/studio-interface';
import { SitePrimitive } from './site-primitives';
import { StudioFrame, StudioPart, StudioParts, type StudioHost } from './studio-elements';
import type { SiteBlock } from '@/lib/site-builder';
import { themeVariables } from '@/lib/site-presentation';
const bootstrap = compileStudioInterface(builtinStudioInterface());
const InterfaceContext = createContext(bootstrap);
const previewKey = 'in-between:interface-preview';
export function StudioInterfaceProvider({ children }: { children: ReactNode }) {
  const path = usePathname(),
    [compiled, setCompiled] = useState(bootstrap),
    [ready, setReady] = useState(false),
    [notice, setNotice] = useState(''),
    [preview, setPreview] = useState<number | null>(null),
    [tick, setTick] = useState(0);
  useEffect(() => {
    const change = () => setTick((n) => n + 1);
    const sessionChange = () => {
      // Never retain a private trial while the signed-in principal is changing.
      setCompiled(bootstrap);
      setPreview(null);
      setNotice('');
      change();
    };
    window.addEventListener('in-between:session', sessionChange);
    window.addEventListener('in-between:interface', change);
    return () => {
      window.removeEventListener('in-between:session', sessionChange);
      window.removeEventListener('in-between:interface', change);
    };
  }, []);
  useEffect(() => {
    const c = new AbortController();
    let revision = '';
    try {
      revision =
        new URLSearchParams(location.search).get('interfaceRevision') ||
        sessionStorage.getItem(previewKey) ||
        '';
    } catch {}
    if (!/^\d{1,12}$/.test(revision)) revision = '';
    void request('workspace/interface' + (revision ? '?revision=' + revision : ''), {
      signal: c.signal,
    })
      .then((raw) => {
        if (c.signal.aborted) return;
        const data = raw as { definition: unknown; revision: number; preview: boolean };
        setCompiled(compileStudioInterface(data.definition));
        setPreview(data.preview ? data.revision : null);
        setNotice('');
        try {
          if (data.preview) sessionStorage.setItem(previewKey, String(data.revision));
          else sessionStorage.removeItem(previewKey);
        } catch {}
      })
      .catch((e) => {
        if (c.signal.aborted) return;
        setCompiled(bootstrap);
        setPreview(null);
        if (!(e instanceof ApiError && e.status === 401))
          setNotice(
            'The saved interface could not be loaded. The built-in interface is available; use recovery to inspect it.',
          );
        try {
          sessionStorage.removeItem(previewKey);
        } catch {}
      })
      .finally(() => {
        if (!c.signal.aborted) setReady(true);
      });
    return () => c.abort();
  }, [tick]);
  const recovery = path === '/studio/recovery';
  // Saved page previews do not depend on loading the authoring interface. This
  // also lets read-only historical frames render with scripts disabled.
  const documentPreview = /^\/studio\/sites\/[^/]+\/preview(?:\/|$)/.test(path);
  return (
    <InterfaceContext.Provider value={recovery ? bootstrap : compiled}>
      {ready || recovery || documentPreview ? (
        children
      ) : (
        <section className="container inner-page" role="status">
          Opening workspace… <Link href="/studio/recovery">Recovery</Link>
        </section>
      )}
      {(notice || preview !== null) && (
        <div className="interface-runtime-notice" role="status">
          <details open={!!notice}>
            <summary>
              {preview !== null
                ? `Private interface trial · revision ${preview}`
                : 'Using the built-in interface'}
            </summary>
            <p>
              {preview !== null
                ? 'This trial follows you in this tab. Other browsers use the active interface.'
                : notice}
            </p>
            <Link href="/studio/recovery">Recovery</Link>
            {preview !== null && (
              <button
                onClick={() => {
                  try {
                    sessionStorage.removeItem(previewKey);
                  } catch {}
                  const u = new URL(location.href);
                  u.searchParams.delete('interfaceRevision');
                  location.replace(u);
                }}
              >
                Return to active interface
              </button>
            )}
          </details>
        </div>
      )}
    </InterfaceContext.Provider>
  );
}
export function useStudioTitle(part: StudioPartName) {
  return interfacePartTitle(useContext(InterfaceContext).site, part);
}
export function useStudioTheme(builtin = false) {
  const active = useContext(InterfaceContext);
  const theme = (builtin ? bootstrap : active).site.theme;
  return { ...themeVariables(theme), background: theme.background, color: theme.foreground };
}
/** The ordinary block graph compiles into the actual UI, rather than embedding another complete builder. */
export function StudioBinding({ children }: { name: StudioPartName; children: ReactNode }) {
  return <>{children}</>;
}
export function StudioSurface({
  surface,
  host = { className: 'studio-surface-root' },
  parts = {},
  children,
  builtin = false,
}: {
  surface: StudioSurfaceName;
  host?: StudioHost;
  parts?: Partial<Record<StudioPartName, ReactNode>>;
  children?: ReactNode;
  builtin?: boolean;
}) {
  const active = useContext(InterfaceContext),
    definition = builtin ? bootstrap : active;
  const bindings = { ...parts },
    overlays: ReactNode[] = [];
  Children.forEach(children, (child) => {
    if (
      isValidElement<{ name: StudioPartName; children: ReactNode }>(child) &&
      child.type === StudioBinding
    )
      bindings[child.props.name] = child.props.children;
    else overlays.push(child);
  });
  function render(block: SiteBlock, root = false): ReactNode {
    if (block.kind === 'interface-frame')
      return (
        <StudioFrame
          key={block.id}
          block={block}
          host={
            root
              ? {
                  ...host,
                  style: {
                    ...themeVariables(definition.site.theme),
                    ...host.style,
                  },
                }
              : {
                  className:
                    block.settings.interfaceFrame === 'canvas-panes' ? 'design-workspace' : '',
                }
          }
        >
          {block.children.map((b) => render(b))}
          {root && overlays}
        </StudioFrame>
      );
    if (block.kind === 'interface-part') return <StudioPart key={block.id} block={block} />;
    return <SitePrimitive key={block.id} block={block} siteId={definition.site.id} />;
  }
  return (
    <StudioParts.Provider value={bindings}>
      {definition.surfaces[surface].map((b) => render(b, true))}
    </StudioParts.Provider>
  );
}
