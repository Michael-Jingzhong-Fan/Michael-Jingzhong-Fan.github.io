'use client';
import { useContext, useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { usePuck } from '@puckeditor/core';
import { CanvasObjectCommitContext, useCanvasIntent, type BoxWriter } from './canvas-intent';
import { CanvasMediaContext } from './use-canvas-media';
import { newBlock } from '@/lib/site-builder';
import { libraryKind } from '@/lib/page-design';
import { editableMarkdown } from '@/lib/editable-text';
import { modifierKey } from '@/lib/editor-shortcuts';

/** This editor belongs to the frame, so inferred kinds and reparenting cannot replace its input. */
export function BoxWritingOverlay({ host }: { host: RefObject<HTMLDivElement | null> }) {
  const intent = useCanvasIntent();
  const [doc, setDocument] = useState<Document>();
  useEffect(() => {
    const frame = requestAnimationFrame(() => setDocument(host.current?.ownerDocument));
    return () => cancelAnimationFrame(frame);
  }, [host]);
  return doc && intent.writer
    ? createPortal(
        <BoxWriterInput key={intent.writer.writingId} session={intent.writer} />,
        doc.body,
      )
    : null;
}
function BoxWriterInput({ session }: { session: BoxWriter }) {
  const insert = useContext(CanvasObjectCommitContext),
    intent = useCanvasIntent(),
    media = useContext(CanvasMediaContext);
  const api = usePuck();
  const [draft, setDraft] = useState('');
  const area = useRef<HTMLDivElement>(null),
    surface = useRef<HTMLDivElement>(null),
    composing = useRef(false);
  const [writing] = useState(() => ({ ...newBlock('markdown'), id: session.writingId }));
  let inferred = false;
  try {
    inferred = libraryKind(api.getItemById(session.textId)?.type || '') === 'markdown';
  } catch {}
  useEffect(() => {
    if (!session.active) {
      if (surface.current) {
        surface.current.style.left = '-10000px';
        surface.current.style.top = '0';
        surface.current.style.width = '1px';
      }
      return;
    }
    let frame = 0;
    let focused = false;
    const place = () => {
      const doc = surface.current?.ownerDocument;
      const target =
        doc?.querySelector<HTMLElement>(
          '.canvas-module[data-canvas-component="' +
            CSS.escape(session.textId) +
            '"] [data-inline-field], .canvas-module[data-canvas-component="' +
            CSS.escape(session.textId) +
            '"] [data-box-writing-anchor]',
        ) ||
        doc?.querySelector<HTMLElement>(
          '.canvas-module[data-canvas-component="' +
            CSS.escape(session.id) +
            '"] [data-box-writing-anchor]',
        );
      if (target && surface.current && area.current) {
        const computed = getComputedStyle(target);
        surface.current.style.font = computed.font;
        surface.current.style.lineHeight = computed.lineHeight;
        surface.current.style.letterSpacing = computed.letterSpacing;
        const r = target.getBoundingClientRect();
        surface.current.style.left = r.left + 'px';
        surface.current.style.top = r.top + 'px';
        surface.current.style.width = r.width + 'px';
        surface.current.style.visibility = 'visible';
        if (session.focus && !focused) {
          focused = true;
          doc?.defaultView?.focus();
          area.current.focus({ preventScroll: true });
        }
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [session]);
  function fill(value: string) {
    setDraft(value);

    if (composing.current) return;
    intent.activateWriter(true);
    intent.resolve();
    insert(
      {
        ...writing,
        title: '',
        text: value,
        settings: { authoringLayer: 'content', plainText: true, textStyle: 'body' },
      },
      undefined,
      { id: session.id, position: 'inside', writing: true },
    );
    intent.content.current(session.textId);
  }
  return (
    <div
      ref={surface}
      className="box-writing-overlay"
      style={{ position: 'fixed', zIndex: 120, left: -10000, top: 0, width: 1 }}
    >
      <div
        ref={area}
        tabIndex={session.active ? 0 : -1}
        data-writing-for={session.id}
        data-writing-text={session.textId}
        className="magic-box-writing"
        contentEditable={!media.busy}
        data-maxlength={20000}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={
          inferred
            ? 'Edit text directly'
            : session.empty
              ? 'Write in this box'
              : 'Add text to this object'
        }
        data-placeholder={session.empty ? 'Type here, or drop media, a page or another box…' : ''}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={(e) => {
          composing.current = false;
          fill(editableMarkdown(e.currentTarget, true));
        }}
        onInput={(e) => fill(editableMarkdown(e.currentTarget, true).slice(0, 20000))}
        onBlur={(event) => {
          if (event.currentTarget.dataset.dictationActive) return;
          if (
            (!draft && !inferred) ||
            surface.current?.contains(event.relatedTarget as Node | null)
          )
            return;
          intent.endWriter();
        }}
        onKeyDown={(e) => {
          if (
            (e.key === 'Backspace' || e.key === 'Delete') &&
            !draft &&
            (session.empty || inferred) &&
            !e.nativeEvent.isComposing &&
            !e.ctrlKey &&
            !e.metaKey &&
            !e.altKey
          ) {
            e.preventDefault();
            e.stopPropagation();
            e.nativeEvent.stopImmediatePropagation();
            intent.endWriter();
            intent.remove.current(session.textId);
            return;
          }
          if (e.key === 'Escape' || modifierKey(e.nativeEvent, 'Enter')) {
            e.preventDefault();
            e.stopPropagation();
            e.nativeEvent.stopImmediatePropagation();
            if (!draft && !inferred) {
              e.currentTarget.blur();
              intent.resolve();
            } else intent.endWriter();
          }
        }}
      />
      {session.empty && !inferred && (
        <label className="magic-box-media">
          Add media
          <input
            type="file"
            aria-label="Add media to this box"
            accept="image/*,video/*,audio/*"
            disabled={media.busy}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              if (file) media.choose([file], { id: session.id, position: 'inside' });
              e.currentTarget.value = '';
            }}
          />
        </label>
      )}
    </div>
  );
}
