'use client';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Annotation, Compartment, EditorState, Transaction } from '@codemirror/state';
import { breakTextGroup } from '@/lib/editor-shortcuts';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  drawSelection,
} from '@codemirror/view';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  undo,
  redo,
  isolateHistory,
} from '@codemirror/commands';
import { searchKeymap, highlightSelectionMatches, openSearchPanel } from '@codemirror/search';
import {
  syntaxHighlighting,
  defaultHighlightStyle,
  bracketMatching,
  indentOnInput,
  StreamLanguage,
} from '@codemirror/language';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { css } from '@codemirror/lang-css';
import { cpp } from '@codemirror/lang-cpp';
import { html } from '@codemirror/lang-html';
import { rust } from '@codemirror/lang-rust';
import { python } from '@codemirror/lang-python';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import type { editorSyntaxes } from '@/lib/project-files';
export type EditorSyntax = (typeof editorSyntaxes)[number] | 'cpp';
const externalValue = Annotation.define<boolean>();
function language(syntax: EditorSyntax) {
  switch (syntax) {
    case 'javascript':
      return javascript({ jsx: true });
    case 'typescript':
      return javascript({ typescript: true, jsx: true });
    case 'json':
      return json();
    case 'markdown':
      return markdown();
    case 'html':
      return html();
    case 'cpp':
      return cpp();
    case 'css':
      return css();
    case 'rust':
      return rust();
    case 'python':
      return python();
    case 'shell':
      return StreamLanguage.define(shell);
    default:
      return [];
  }
}
const theme = EditorView.theme(
  {
    '&': { backgroundColor: '#111113', color: '#eee8e3', fontSize: '14px' },
    '.cm-content': {
      fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
      caretColor: '#d8b09b',
      minHeight: '280px',
    },
    '.cm-gutters': {
      backgroundColor: '#1c1b1e',
      color: '#afa09a',
      borderRight: '1px solid #4d403a',
    },
    '.cm-activeLine': { backgroundColor: '#d8b09b0d' },
    '.cm-activeLineGutter': { backgroundColor: '#342924' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {
      backgroundColor: '#76544666',
    },
    '.cm-panels': { backgroundColor: '#242024', color: '#eee8e3' },
    '.cm-searchMatch': { backgroundColor: '#8c603c66' },
    '.cm-scroller': { overflow: 'auto', fontFamily: 'ui-monospace, monospace' },
    '.cm-cursor': { borderLeftColor: '#d8b09b' },
  },
  { dark: true },
);
export function TextEditor({
  fileKey,
  value,
  onChange,
  onSave,
  syntax = 'text',
  readOnly = false,
  maxLength = 20000,
  wrap = true,
  label = 'Text editor',
}: {
  fileKey: string;
  value: string;
  onChange: (text: string) => void;
  onSave?: () => void;
  syntax?: EditorSyntax;
  readOnly?: boolean;
  maxLength?: number;
  wrap?: boolean;
  label?: string;
}) {
  const host = useRef<HTMLDivElement>(null),
    view = useRef<EditorView | null>(null),
    synchronization = useRef({ parent: value, pending: [] as string[] }),
    states = useRef(new Map<string, EditorState>()),
    compartments = useRef({
      attributes: new Compartment(),
      language: new Compartment(),
      read: new Compartment(),
      wrap: new Compartment(),
      tab: new Compartment(),
    });
  const [captureTab, setCaptureTab] = useState(false),
    [cursor, setCursor] = useState({ line: 1, column: 1 });
  const current = useEffectEvent(() => ({
    value,
    syntax,
    readOnly,
    wrap,
    label,
    captureTab,
    maxLength,
  }));
  const emit = useEffectEvent((text: string) => onChange(text));
  const save = useEffectEvent(() => {
    if (!onSave) return false;
    onSave();
    return true;
  });
  useEffect(() => {
    const initial = current(),
      c = compartments.current;
    synchronization.current = { parent: initial.value, pending: [] };
    const state =
      states.current.get(fileKey) ||
      EditorState.create({
        doc: initial.value,
        extensions: [
          theme,
          lineNumbers(),
          history(),
          drawSelection(),
          highlightActiveLine(),
          highlightSelectionMatches(),
          syntaxHighlighting(defaultHighlightStyle),
          bracketMatching(),
          indentOnInput(),
          keymap.of([
            {
              key: 'Mod-s',
              run: () => {
                return save();
              },
            },
            {
              key: 'Escape',
              run: () => {
                setCaptureTab(false);
                return false;
              },
            },
            ...searchKeymap,
            ...historyKeymap,
            ...defaultKeymap,
          ]),
          c.language.of(language(initial.syntax)),
          c.read.of([
            EditorState.readOnly.of(initial.readOnly),
            EditorView.editable.of(!initial.readOnly),
          ]),
          c.wrap.of(initial.wrap ? EditorView.lineWrapping : []),
          c.tab.of(initial.captureTab ? keymap.of([indentWithTab]) : []),
          c.attributes.of(
            EditorView.contentAttributes.of({ 'aria-label': initial.label, spellcheck: 'false' }),
          ),
          EditorView.updateListener.of((update) => {
            if (update.transactions.some((t) => t.docChanged && !t.annotation(externalValue))) {
              if (update.transactions.some((t) => t.isUserEvent('undo') || t.isUserEvent('redo')))
                breakTextGroup();
              const text = update.state.doc.toString(),
                pending = synchronization.current.pending;
              pending.push(text);
              if (pending.length > 128) pending.splice(0, pending.length - 128);
              emit(text);
            }
            if (update.selectionSet || update.docChanged) {
              const pos = update.state.selection.main.head,
                line = update.state.doc.lineAt(pos);
              setCursor({ line: line.number, column: pos - line.from + 1 });
            }
          }),
        ],
      });
    const cache = states.current;
    const editor = new EditorView({ state, parent: host.current! });
    view.current = editor;
    if (editor.state.doc.toString() !== initial.value)
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: initial.value },
        annotations: [externalValue.of(true), Transaction.addToHistory.of(false)],
      });
    const dictate = (event: Event) => {
      const detail = (event as CustomEvent<{ text: string; accepted: boolean }>).detail;
      const text = detail?.text;
      if (typeof text !== 'string' || editor.state.readOnly) return;
      const { from, to } = editor.state.selection.main;
      if (editor.state.doc.length - (to - from) + text.length > current().maxLength) return;
      detail.accepted = true;
      editor.dispatch({
        changes: { from, to, insert: text },
        selection: { anchor: from + text.length },
        scrollIntoView: true,
        annotations: [isolateHistory.of('full'), Transaction.userEvent.of('input.paste')],
      });
    };
    editor.dom.addEventListener('in-between:dictation', dictate);
    return () => {
      cache.set(fileKey, editor.state);
      if (cache.size > 200) cache.delete(cache.keys().next().value!);
      editor.dom.removeEventListener('in-between:dictation', dictate);
      editor.destroy();
      view.current = null;
    };
  }, [fileKey]);
  useEffect(() => {
    const editor = view.current;
    if (!editor) return;
    const sync = synchronization.current;
    if (value === sync.parent) return;
    sync.parent = value;
    // React may acknowledge an older keystroke after CodeMirror has received more input.
    // Such acknowledgements must never replace the newer document. Other values are
    // external changes (reload, reset or the other split pane), which do not echo onChange.
    const acknowledged = sync.pending.lastIndexOf(value);
    if (acknowledged >= 0) {
      sync.pending.splice(0, acknowledged + 1);
      return;
    }
    sync.pending = [];
    if (editor.state.doc.toString() !== value)
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: value },
        annotations: [externalValue.of(true), Transaction.addToHistory.of(false)],
      });
  }, [value, fileKey]);
  useEffect(() => {
    const editor = view.current,
      c = compartments.current;
    if (editor)
      editor.dispatch({
        effects: [
          c.attributes.reconfigure(
            EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false' }),
          ),
          c.language.reconfigure(language(syntax)),
          c.read.reconfigure([
            EditorState.readOnly.of(readOnly),
            EditorView.editable.of(!readOnly),
          ]),
          c.wrap.reconfigure(wrap ? EditorView.lineWrapping : []),
          c.tab.reconfigure(captureTab ? keymap.of([indentWithTab]) : []),
        ],
      });
  }, [syntax, readOnly, wrap, captureTab, fileKey, label]);
  return (
    <div className="text-editor">
      <div className="editor-tools">
        <button type="button" onClick={() => view.current && openSearchPanel(view.current)}>
          Find / replace
        </button>
        <button
          type="button"
          disabled={readOnly}
          onClick={() => {
            if (!view.current) return;
            undo(view.current);
            view.current.focus();
          }}
        >
          Undo
        </button>
        <button
          type="button"
          disabled={readOnly}
          onClick={() => {
            if (!view.current) return;
            redo(view.current);
            view.current.focus();
          }}
        >
          Redo
        </button>
        <label>
          <input
            type="checkbox"
            checked={captureTab}
            onChange={(e) => setCaptureTab(e.target.checked)}
          />
          Tab indents
        </label>
      </div>
      <div className="code-editor-host" ref={host} />
      <div className="editor-position">
        Ln {cursor.line}, Col {cursor.column} · {syntax}
        {readOnly ? ' · Read only' : ''}
      </div>
      <small>
        Ctrl/Cmd+F finds text. Tab moves focus; enable indentation to use Tab inside the editor.
        Escape releases it. {onSave && 'Ctrl/Cmd+S saves this file.'}
      </small>
    </div>
  );
}
