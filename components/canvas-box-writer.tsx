'use client';
import { useContext, useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { usePuck } from '@puckeditor/core';
import { CanvasObjectCommitContext, useCanvasIntent, type BoxWriter } from './canvas-intent';
import { CanvasMediaContext } from './use-canvas-media';
import { newBlock } from '@/lib/site-builder';
import { libraryKind } from '@/lib/page-design';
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
  const area = useRef<HTMLTextAreaElement>(null),
    surface = useRef<HTMLDivElement>(null),
    composing = useRef(false);
  const [writing] = useState(() => ({ ...newBlock('markdown'), id: session.writingId }));
  let inferred = false;
  try {
    inferred = libraryKind(api.getItemById(session.textId)?.type || '') === 'markdown';
  } catch {}
  useEffect(() => {
    let frame = 0;
    const place = () => {
      const doc = surface.current?.ownerDocument;
      const target =
        doc?.querySelector<HTMLElement>(
          '.canvas-module[data-canvas-component="' +
            CSS.escape(session.textId) +
            '"] [data-box-writing-anchor]',
        ) ||
        doc?.querySelector<HTMLElement>(
          '.canvas-module[data-canvas-component="' +
            CSS.escape(session.id) +
            '"] [data-box-writing-anchor]',
        );
      if (target && surface.current && area.current) {
        area.current.style.height = Math.min(2400, Math.max(64, area.current.scrollHeight)) + 'px';
        const height = Math.ceil(surface.current.getBoundingClientRect().height);
        if (target.style.height !== height + 'px') target.style.height = height + 'px';
        const r = target.getBoundingClientRect();
        surface.current.style.left = r.left + 'px';
        surface.current.style.top = r.top + 'px';
        surface.current.style.width = r.width + 'px';
        surface.current.style.visibility = 'visible';
      }
      frame = requestAnimationFrame(place);
    };
    place();
    if (session.focus) area.current?.focus({ preventScroll: true });
    return () => cancelAnimationFrame(frame);
  }, [session]);
  function fill(value: string) {
    setDraft(value);
    if (area.current) area.current.style.height = 'auto';
    if (composing.current) return;
    intent.resolve();
    insert(
      { ...writing, title: '', text: value, settings: { authoringLayer: 'content' } },
      undefined,
      { id: session.id, position: 'inside', writing: true },
    );
    intent.content.current(session.textId);
  }
  return (
    <div
      ref={surface}
      className="box-writing-overlay"
      style={{ position: 'fixed', zIndex: 120, visibility: 'hidden' }}
    >
      <textarea
        ref={area}
        data-writing-for={session.id}
        className="magic-box-writing"
        disabled={media.busy}
        maxLength={20000}
        aria-label={
          inferred
            ? 'Edit text directly'
            : session.empty
              ? 'Write in this box'
              : 'Add text to this object'
        }
        placeholder={
          session.empty ? 'Type here, or drop media, a page or another box…' : 'Add text…'
        }
        value={draft}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={(e) => {
          composing.current = false;
          fill(e.currentTarget.value);
        }}
        onChange={(e) => fill(e.target.value)}
        onBlur={(event) => {
          if (!surface.current?.contains(event.relatedTarget as Node | null)) intent.endWriter();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || modifierKey(e.nativeEvent, 'Enter')) {
            e.preventDefault();
            e.stopPropagation();
            intent.endWriter();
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
