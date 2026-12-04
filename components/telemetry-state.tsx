'use client';
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import { request } from '@/lib/api';
import { telemetryDemo } from '@/lib/telemetry-demo';
import {
  emptyTelemetryQuery,
  validTelemetryQuery,
  telemetryResponseSchema,
  type TelemetryDataset,
  type TelemetryQuery,
} from '@/lib/telemetry';

type Snapshot = {
  data: TelemetryDataset | null;
  query: TelemetryQuery;
  loading: boolean;
  error: string;
  auto: boolean;
  now: number;
};
const server: Snapshot = {
  data: null,
  query: emptyTelemetryQuery,
  loading: true,
  error: '',
  auto: false,
  now: 0,
};
/** A page owns the sessions. Widgets bound to one source share filters, one read and one timer. */
class TelemetrySession {
  state: Snapshot;
  readonly initial = server;
  private listeners = new Set<() => void>();
  private timer?: ReturnType<typeof setInterval>;
  private abort?: AbortController;
  private version = 0;
  private received = 0;
  constructor(
    readonly site: string,
    readonly resource: string | undefined,
    readonly urls: boolean,
  ) {
    this.state = { ...server, query: { ...emptyTelemetryQuery, examples: !resource } };
    if (urls && typeof window !== 'undefined') this.state.query = this.readUrl();
  }
  get = () => this.state;
  ssr = () => this.initial;
  private emit(patch: Partial<Snapshot>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    if (this.listeners.size === 1) {
      void this.refresh();
      this.timer = setInterval(this.tick, 60_000);
      document.addEventListener('visibilitychange', this.visible);
      if (this.urls) window.addEventListener('popstate', this.pop);
    }
    return () => {
      this.listeners.delete(fn);
      if (!this.listeners.size) {
        clearInterval(this.timer);
        this.abort?.abort();
        this.version++;
        document.removeEventListener('visibilitychange', this.visible);
        window.removeEventListener('popstate', this.pop);
      }
    };
  };
  private prefix() {
    return 'obs.' + (this.resource || 'demo') + '.';
  }
  private readUrl() {
    const params = new URLSearchParams(location.search),
      p = this.prefix();
    const raw: Partial<TelemetryQuery> = {};
    for (const key of ['region', 'cdn', 'service', 'cohort', 'axis', 'metric'] as const) {
      const value = params.get(p + key);
      if (value !== null) (raw as Record<string, unknown>)[key] = value.slice(0, 160);
    }
    if (params.has(p + 'minutes')) raw.minutes = Number(params.get(p + 'minutes'));
    raw.examples = !this.resource || params.get(p + 'examples') === '1';
    return validTelemetryQuery(raw, this.state?.data?.config);
  }
  private pop = () => {
    const next = this.readUrl(),
      reload = next.minutes !== this.state.query.minutes;
    this.emit({ query: next });
    if (reload) void this.refresh();
  };
  set = (patch: Partial<TelemetryQuery>, push = true) => {
    const query = validTelemetryQuery(
      {
        ...this.state.query,
        ...patch,
        ...(patch.axis && patch.axis !== this.state.query.axis && patch.region === undefined
          ? { region: '' }
          : {}),
      },
      this.state.data?.config,
    );
    if (!this.resource) query.examples = true;
    if (JSON.stringify(query) === JSON.stringify(this.state.query)) return;
    const reload = query.minutes !== this.state.query.minutes;
    this.emit({ query });
    if (this.urls && push) {
      const url = new URL(location.href),
        prefix = this.prefix();
      for (const [key, value] of Object.entries(query)) {
        url.searchParams.delete(prefix + key);
        if (value !== emptyTelemetryQuery[key as keyof TelemetryQuery])
          url.searchParams.set(
            prefix + key,
            typeof value === 'boolean' ? (value ? '1' : '0') : String(value),
          );
      }
      history.pushState(history.state, '', url);
    }
    if (reload) void this.refresh();
  };
  setAuto = (auto: boolean) => this.emit({ auto });
  private tick = () => {
    if (document.hidden) return;
    if (this.state.data)
      this.emit({
        now:
          Date.parse(this.state.data.generatedAt) + Math.max(0, performance.now() - this.received),
      });
    if (this.state.auto && !this.state.loading) void this.refresh();
  };
  private visible = () => {
    if (!document.hidden) {
      if (this.state.auto) void this.refresh();
      else this.tick();
    }
  };
  refresh = async () => {
    this.abort?.abort();
    const abort = new AbortController();
    this.abort = abort;
    const version = ++this.version;
    this.emit({ loading: true, error: '' });
    try {
      let data: TelemetryDataset;
      if (this.resource)
        data = telemetryResponseSchema.parse(
          await request(
            `sites/${this.site}/resources/${this.resource}/telemetry?minutes=${this.state.query.minutes}`,
            { signal: abort.signal },
          ),
        );
      else {
        data = telemetryDemo();
        data.start = new Date(
          Date.parse(data.end) - this.state.query.minutes * 60000,
        ).toISOString();
        data.samples = data.samples.filter((s) => Date.parse(s.start) >= Date.parse(data.start));
      }
      if (abort.signal.aborted || version !== this.version || !this.listeners.size) return;
      this.received = performance.now();
      this.emit({
        data,
        query: validTelemetryQuery(this.state.query, data.config),
        loading: false,
        now: Date.parse(data.generatedAt),
      });
    } catch (error) {
      if (!abort.signal.aborted && version === this.version)
        this.emit({
          loading: false,
          error: error instanceof Error ? error.message : 'Telemetry could not be loaded',
        });
    }
  };
}
const Scope = createContext<{ sessions: Map<string, TelemetrySession>; urls: boolean } | null>(
  null,
);
export function TelemetryScope({
  children,
  editing = false,
}: {
  children: ReactNode;
  editing?: boolean;
}) {
  const parent = useContext(Scope);
  const [local] = useState(() => ({
    sessions: new Map<string, TelemetrySession>(),
    urls: !editing,
  }));
  return <Scope.Provider value={parent || local}>{children}</Scope.Provider>;
}
export function useTelemetry(site: string, resource: string | undefined, editing = false) {
  const scope = useContext(Scope);
  const [fallback] = useState(() => new Map<string, TelemetrySession>());
  const registry = scope?.sessions || fallback,
    key = site + ':' + (resource || 'demo') + ':' + (editing ? 'editor' : 'view');
  let session = registry.get(key);
  if (!session) {
    session = new TelemetrySession(site, resource, !editing && (scope?.urls ?? true));
    registry.set(key, session);
  }
  const snapshot = useSyncExternalStore(session.subscribe, session.get, session.ssr);
  return { ...snapshot, setQuery: session.set, refresh: session.refresh, setAuto: session.setAuto };
}
