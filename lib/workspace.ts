import { z } from 'zod';
import { safeUrl } from './contracts';
const id = z.string().min(1).max(100),
  stamp = z.iso.datetime({ offset: true });
export const captureSchema = z
  .object({
    id,
    kind: z.enum(['task', 'note', 'capsule']),
    text: z.string().trim().min(1).max(2000),
    createdAt: stamp,
    completed: z.boolean(),
    revealOn: z.iso.date().nullable(),
  })
  .refine(
    (c) => (c.kind === 'capsule') === (c.revealOn !== null) && (!c.completed || c.kind === 'task'),
    'Invalid capture state',
  );
const session = z.object({
  id,
  label: z.string().min(1).max(120),
  minutes: z.number().int().min(1).max(180),
  completedAt: stamp,
});
export const workspaceSchema = z
  .object({
    version: z.literal(1),
    captures: z.array(captureSchema).max(500),
    tools: z.array(z.object({ id, label: z.string().trim().min(1).max(80), url: safeUrl })).max(30),
    focus: z
      .object({
        id,
        label: z.string().trim().min(1).max(120),
        minutes: z.number().int().min(1).max(180),
        endsAt: stamp,
      })
      .nullable(),
    sessions: z.array(session).max(500),
    inbox: z.array(z.object({ id, text: z.string().max(2000), read: z.boolean() })).max(100),
  })
  .refine(
    (s) =>
      [s.captures, s.tools, s.sessions, s.inbox].every(
        (list) => new Set(list.map((i) => i.id)).size === list.length,
      ),
    'Duplicate IDs',
  );
export type Workspace = z.infer<typeof workspaceSchema>;
export type Capture = z.infer<typeof captureSchema>;
export const emptyWorkspace: Workspace = {
  version: 1,
  captures: [],
  tools: [],
  focus: null,
  sessions: [],
  inbox: [],
};
export function settleFocus(state: Workspace, now: Date): Workspace {
  const f = state.focus;
  if (!f || Date.parse(f.endsAt) > now.getTime()) return state;
  return {
    ...state,
    focus: null,
    sessions: state.sessions.some((s) => s.id === f.id)
      ? state.sessions
      : [
          { id: f.id, label: f.label, minutes: f.minutes, completedAt: f.endsAt },
          ...state.sessions,
        ].slice(0, 500),
    inbox: state.inbox.some((i) => i.id === f.id)
      ? state.inbox
      : [
          { id: f.id, text: `${f.label} · ${f.minutes} minutes of focus completed.`, read: false },
          ...state.inbox,
        ].slice(0, 100),
  };
}
export function parseWorkspace(raw: string) {
  if (new TextEncoder().encode(raw).length > 8_000_000)
    throw new Error('Workspace exports must be smaller than 8 MB');
  return workspaceSchema.parse(JSON.parse(raw));
}
export function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
