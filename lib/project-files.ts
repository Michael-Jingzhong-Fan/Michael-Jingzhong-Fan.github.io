import { z } from 'zod';
import { text } from './contracts';
import type { AppRecord, RecordInput } from './records';
export const editorSyntaxes = [
  'text',
  'javascript',
  'typescript',
  'json',
  'markdown',
  'html',
  'css',
  'python',
  'rust',
  'shell',
] as const;
export const filePath = z.string().refine((path) => {
  if (Array.from(path).length > 200 || !path || /[\\\u0000-\u001f\u007f-\u009f:*?"<>|]/.test(path))
    return false;
  return path
    .split('/')
    .every(
      (part) =>
        !!part &&
        part !== '.' &&
        part !== '..' &&
        part.trim() === part &&
        Array.from(part).length <= 100,
    );
}, 'Use a relative file path with no empty, dot or parent segments');
export function inferSyntax(path: string): (typeof editorSyntaxes)[number] {
  const ext = path.split('.').at(-1)?.toLowerCase();
  return (
    (
      {
        js: 'javascript',
        jsx: 'javascript',
        ts: 'typescript',
        tsx: 'typescript',
        json: 'json',
        md: 'markdown',
        html: 'html',
        css: 'css',
        py: 'python',
        rs: 'rust',
        sh: 'shell',
      } as const
    )[ext as 'js'] || 'text'
  );
}
export function fileInput(
  path: string,
  body = '',
  syntax: string = inferSyntax(path),
): RecordInput {
  filePath.parse(path);
  if (!editorSyntaxes.includes(syntax as (typeof editorSyntaxes)[number]))
    throw Error('Choose a supported syntax');
  return { title: path.split('/').at(-1)!, body, values: { path, syntax } };
}
export function pathsConflict(a: string, b: string) {
  return a === b || a.startsWith(b + '/') || b.startsWith(a + '/');
}
export type FileNode = { name: string; path: string; file?: AppRecord; children: FileNode[] };
export function fileTree(files: AppRecord[]): FileNode[] {
  const root: FileNode[] = [];
  for (const file of files) {
    const path = String(file.values.path);
    let group = root;
    path.split('/').forEach((name, index, parts) => {
      const current = parts.slice(0, index + 1).join('/');
      let node = group.find((n) => n.path === current);
      if (!node) {
        node = { name, path: current, children: [] };
        group.push(node);
      }
      if (index === parts.length - 1) node.file = file;
      group = node.children;
    });
  }
  function sort(nodes: FileNode[]) {
    nodes.sort((a, b) => Number(!!a.file) - Number(!!b.file) || a.name.localeCompare(b.name));
    nodes.forEach((n) => sort(n.children));
  }
  sort(root);
  return root;
}
export const starterFiles = [
  fileInput(
    'README.md',
    '# My workspace\n\nA place to write, organise and compare files.\n\n- Open files from the explorer.\n- Save deliberately; local drafts preserve unsaved writing.\n- Split editors and move tabs between groups.\n\nThis workspace edits text. It does not execute programs.\n',
  ),
  fileInput(
    'src/example.ts',
    'export function greet(name: string) {\n  return `Hello, ${name}`;\n}\n',
  ),
  fileInput('notes/ideas.md', '# Ideas\n\nWrite something worth keeping.\n'),
];
export const projectDraft = z.strictObject({
  id: z.uuid(),
  baseRevision: z.number().int().positive(),
  path: filePath,
  body: text(0, 20000),
  syntax: z.enum(editorSyntaxes),
});
export type ProjectDraft = z.infer<typeof projectDraft>;
/** Preserve edits made while a save/rename was in flight; advance only their base revision. */
export function afterFileSaved(
  latest: ProjectDraft | undefined,
  sent: ProjectDraft,
  revision: number,
  renameFrom?: string,
): ProjectDraft | undefined {
  if (!latest) return undefined;
  const path = renameFrom && latest.path === renameFrom ? sent.path : latest.path;
  if (path === sent.path && latest.body === sent.body && latest.syntax === sent.syntax)
    return undefined;
  return { ...latest, path, baseRevision: revision };
}
export const projectSession = z
  .strictObject({
    drafts: z.array(projectDraft).max(200),
    groups: z.array(z.array(z.uuid()).max(200)).min(1).max(2),
    active: z.array(z.uuid().nullable()).min(1).max(2),
  })
  .superRefine((v, c) => {
    if (
      v.active.length !== v.groups.length ||
      new Set(v.drafts.map((d) => d.id)).size !== v.drafts.length ||
      v.groups.some(
        (g, i) =>
          new Set(g).size !== g.length || (v.active[i] !== null && !g.includes(v.active[i])),
      )
    )
      c.addIssue({ code: 'custom', message: 'Invalid file groups or draft identities' });
  });
export function moveFileTab(groups: string[][], id: string, to: number, before?: string) {
  if (id === before) return groups;
  const next = groups.map((g) => g.filter((v) => v !== id));
  if (!next[to]) return groups;
  const at = before ? next[to].indexOf(before) : -1;
  next[to].splice(at < 0 ? next[to].length : at, 0, id);
  return next;
}
