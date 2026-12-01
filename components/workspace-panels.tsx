'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
const DesktopContext = createContext<{
  index: number;
  mobile: boolean;
  register: (id: string, title: string) => () => void;
  active: string;
  activate: (id: string) => void;
} | null>(null);
export function DesktopSurface({ title, children }: { title?: string; children: ReactNode[] }) {
  const [windows, setWindows] = useState<{ id: string; title: string }[]>([]);
  const register = useCallback((id: string, title: string) => {
    setWindows((old) => (old.some((w) => w.id === id) ? old : [...old, { id, title }]));
    return () => setWindows((old) => old.filter((w) => w.id !== id));
  }, []);
  const [active, activate] = useState(''),
    [mobile, setMobile] = useState(false);
  useEffect(() => {
    const q = matchMedia('(max-width: 700px)');
    const update = () => setMobile(q.matches);
    const frame = requestAnimationFrame(update);
    q.addEventListener('change', update);
    return () => {
      cancelAnimationFrame(frame);
      q.removeEventListener('change', update);
    };
  }, []);
  return (
    <section className="container desktop-surface" aria-label={title || 'Window desktop'}>
      {title && <h2>{title}</h2>}
      <nav className="window-switcher" aria-label="Desktop windows">
        {windows.map((w) => (
          <button
            type="button"
            key={w.id}
            aria-pressed={active === w.id}
            onClick={() => {
              activate(w.id);
              document
                .getElementById(w.id)
                ?.querySelector<HTMLButtonElement>('.window-drag-handle')
                ?.focus();
            }}
          >
            Show {w.title}
          </button>
        ))}
      </nav>
      <div className="desktop-boundary">
        {children.map((child, index) => (
          <DesktopContext.Provider
            key={index}
            value={{ index, active, activate, mobile, register }}
          >
            {child}
          </DesktopContext.Provider>
        ))}
      </div>
    </section>
  );
}
export function WindowFrame({ title, children }: { title: string; children: ReactNode }) {
  const desktop = useContext(DesktopContext),
    id = useId(),
    frame = useRef<HTMLElement>(null),
    drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [minimised, setMinimised] = useState(false),
    [maximised, setMaximised] = useState(false),
    [closed, setClosed] = useState(false),
    [position, setPosition] = useState({
      x: 24 + (desktop?.index || 0) * 32,
      y: 24 + (desktop?.index || 0) * 32,
    });
  useEffect(() => {
    if (!maximised) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (!desktop || desktop.active === id)) {
        setMaximised(false);
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [maximised, desktop, id]);
  const register = desktop?.register;
  useEffect(() => {
    if (!register) return;
    let unregister: (() => void) | undefined;
    const raf = requestAnimationFrame(() => {
      unregister = register(id, title || 'Window');
    });
    return () => {
      cancelAnimationFrame(raf);
      unregister?.();
    };
  }, [register, id, title]);
  const floating = !!desktop && !desktop.mobile;
  return (
    <section
      ref={frame}
      id={id}
      className={`workspace-window ${floating ? 'floating-window' : ''} ${maximised ? 'window-maximised' : ''} ${closed ? 'window-closed' : ''} ${minimised ? 'window-minimised' : ''}`}
      style={
        floating && !maximised
          ? { left: position.x, top: position.y, zIndex: desktop.active === id ? 10 : 1 }
          : undefined
      }
      aria-label={title || 'Window'}
      onPointerDown={() => desktop?.activate(id)}
    >
      <header className="window-titlebar">
        <button
          type="button"
          className="window-drag-handle"
          aria-label={'Move ' + (title || 'window')}
          aria-disabled={!floating || maximised}
          onPointerDown={(e) => {
            if (!floating || maximised || e.button !== 0) return;
            const rect = frame.current!.getBoundingClientRect(),
              bounds = frame.current!.closest('.desktop-boundary')!.getBoundingClientRect();
            drag.current = {
              x: e.clientX,
              y: e.clientY,
              left: rect.left - bounds.left,
              top: rect.top - bounds.top,
            };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            const bounds = frame.current!.closest('.desktop-boundary')!.getBoundingClientRect();
            setPosition({
              x: Math.max(
                0,
                Math.min(
                  bounds.width - Math.min(frame.current!.offsetWidth, bounds.width),
                  drag.current.left + e.clientX - drag.current.x,
                ),
              ),
              y: Math.max(
                0,
                Math.min(bounds.height - 40, drag.current.top + e.clientY - drag.current.y),
              ),
            });
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        >
          {title || 'Window'}
        </button>
        {closed ? (
          <button type="button" onClick={() => setClosed(false)}>
            Reopen
          </button>
        ) : (
          <div className="window-controls">
            <button
              type="button"
              aria-label={(minimised ? 'Restore ' : 'Minimise ') + title}
              onClick={() => setMinimised((v) => !v)}
            >
              {minimised ? '▢' : '−'}
            </button>
            <button
              type="button"
              aria-label={(maximised ? 'Restore size of ' : 'Maximise ') + title}
              onClick={() => {
                setMinimised(false);
                setMaximised((v) => !v);
              }}
            >
              {maximised ? '↙' : '↗'}
            </button>
            <button
              type="button"
              aria-label={'Close ' + title}
              onClick={() => {
                setClosed(true);
                setMaximised(false);
              }}
            >
              ×
            </button>
          </div>
        )}
      </header>
      <div className="window-content" hidden={minimised || closed}>
        <DesktopContext.Provider value={null}>{children}</DesktopContext.Provider>
      </div>
      {floating && !closed && (
        <div className="window-move-tools">
          <small>Move window</small>
          {[
            ['←', -20, 0],
            ['→', 20, 0],
            ['↑', 0, -20],
            ['↓', 0, 20],
          ].map(([label, dx, dy]) => (
            <button
              type="button"
              key={label}
              aria-label={'Move ' + title + ' ' + label}
              onClick={() => {
                const bounds = frame.current!.closest('.desktop-boundary')!.getBoundingClientRect();
                setPosition((p) => ({
                  x: Math.max(
                    0,
                    Math.min(
                      bounds.width - Math.min(frame.current!.offsetWidth, bounds.width),
                      p.x + Number(dx),
                    ),
                  ),
                  y: Math.max(0, Math.min(bounds.height - 40, p.y + Number(dy))),
                }));
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
export function SplitPane({
  children,
  title = '',
  direction = 'horizontal',
  initial = 50,
}: {
  children: ReactNode[];
  title?: string;
  direction?: 'horizontal' | 'vertical';
  initial?: number;
}) {
  const [ratio, setRatio] = useState(initial),
    host = useRef<HTMLDivElement>(null),
    drag = useRef(false),
    id = useId();
  if (children.length !== 2)
    return (
      <section className="container">
        <p>Add two components to this split pane.</p>
        {children}
      </section>
    );
  return (
    <section className="container split-surface" aria-label={title || 'Split panes'}>
      {title && <h2>{title}</h2>}
      <div
        ref={host}
        className={'split-panes split-' + direction}
        style={{ '--pane-ratio': ratio + '%' } as React.CSSProperties}
      >
        <div id={id + '-first'} className="split-child">
          {children[0]}
        </div>
        <div
          className="pane-separator"
          role="separator"
          tabIndex={0}
          aria-label={title ? 'Resize ' + title : 'Resize panes'}
          aria-orientation={direction === 'horizontal' ? 'vertical' : 'horizontal'}
          aria-valuemin={15}
          aria-valuemax={85}
          aria-valuenow={Math.round(ratio)}
          aria-controls={id + '-first'}
          onKeyDown={(e) => {
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key))
              return;
            e.preventDefault();
            setRatio((v) =>
              e.key === 'Home'
                ? 15
                : e.key === 'End'
                  ? 85
                  : Math.max(
                      15,
                      Math.min(85, v + (['ArrowLeft', 'ArrowUp'].includes(e.key) ? -5 : 5)),
                    ),
            );
          }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            drag.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            const rect = host.current!.getBoundingClientRect();
            setRatio(
              Math.max(
                15,
                Math.min(
                  85,
                  (direction === 'horizontal'
                    ? (e.clientX - rect.left) / rect.width
                    : (e.clientY - rect.top) / rect.height) * 100,
                ),
              ),
            );
          }}
          onPointerUp={() => {
            drag.current = false;
          }}
          onPointerCancel={() => {
            drag.current = false;
          }}
        />
        <div className="split-child">{children[1]}</div>
      </div>
    </section>
  );
}
