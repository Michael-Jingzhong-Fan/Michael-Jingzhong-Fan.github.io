'use client';
import { useUnsavedChanges } from './workspace-context';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { z } from 'zod';
import { request } from '@/lib/api';
import { insertNativeText, breakTextGroup, modifierKey } from '@/lib/editor-shortcuts';
type Target = { element: HTMLElement; value: string; start: number; end: number; range?: Range };
export function Dictation() {
  const [target, setTarget] = useState<Target | null>(null),
    [open, setOpen] = useState(false),
    [recording, setRecording] = useState(false),
    [clip, setClip] = useState<Blob | null>(null),
    [text, setText] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useUnsavedChanges(open && (recording || !!clip || !!text), open && (recording || busy), true);
  const recorder = useRef<MediaRecorder | null>(null),
    stream = useRef<MediaStream | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    alive = useRef(true),
    pending = useRef(false),
    discarded = useRef(false),
    generation = useRef(0),
    transcription = useRef<AbortController | null>(null);
  useEffect(() => {
    alive.current = true;
    const focus = (e: FocusEvent) => {
      const el = e.target;
      if (
        open ||
        !el ||
        !(el as HTMLElement).matches ||
        (el as HTMLElement).closest('[data-dictation-controls]')
      )
        return;
      const element = el as HTMLElement;
      if (
        element.matches('textarea,input:not([type]),input[type="text"]') &&
        !(element as HTMLTextAreaElement).readOnly &&
        !(element as HTMLTextAreaElement).disabled
      ) {
        const area = element as HTMLTextAreaElement | HTMLInputElement;
        setTarget({
          element: area,
          value: area.value,
          start: area.selectionStart ?? area.value.length,
          end: area.selectionEnd ?? area.value.length,
        });
      } else if (element.isContentEditable && !element.matches('.cm-content')) {
        setTarget({
          element,
          value: element.innerText,
          start: 0,
          end: 0,
          range: element.ownerDocument.getSelection()?.rangeCount
            ? element.ownerDocument.getSelection()!.getRangeAt(0).cloneRange()
            : undefined,
        });
      } else if (element.matches('.cm-content[contenteditable="true"]'))
        setTarget({ element, value: '', start: 0, end: 0 });
      else if (!open) setTarget(null);
    };
    const documents = new Set<Document>(),
      frames = new Set<HTMLIFrameElement>();
    const attach = (doc: Document) => {
      if (documents.has(doc)) return;
      documents.add(doc);
      doc.addEventListener('focusin', focus);
    };
    const load = (event: Event) => {
      try {
        const doc = (event.target as HTMLIFrameElement).contentDocument;
        if (doc) attach(doc);
      } catch {
        /* Cross-origin media frames are intentionally excluded. */
      }
    };
    const scan = (root: ParentNode) =>
      root.querySelectorAll('iframe').forEach((frame) => {
        if (frame.hasAttribute('data-page-presentation') || frames.has(frame)) return;
        frames.add(frame);
        frame.addEventListener('load', load);
        try {
          if (frame.contentDocument) attach(frame.contentDocument);
        } catch {}
      });
    attach(document);
    scan(document);
    const observer = new MutationObserver((records) => {
      if (open && target && !target.element.isConnected) {
        discarded.current = true;
        generation.current++;
        transcription.current?.abort();
        if (timer.current) clearTimeout(timer.current);
        if (recorder.current?.state === 'recording') recorder.current.stop();
        stream.current?.getTracks().forEach((t) => t.stop());
        setOpen(false);
        setTarget(null);
        setClip(null);
        setText('');
        setRecording(false);
      }
      for (const record of records)
        for (const node of record.addedNodes)
          if (node.nodeType === 1) {
            const element = node as HTMLElement;
            scan(element.parentElement || element);
          }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      documents.forEach((doc) => doc.removeEventListener('focusin', focus));
      frames.forEach((frame) => frame.removeEventListener('load', load));
    };
  }, [open, target]);
  useEffect(
    () => () => {
      alive.current = false;
      discarded.current = true;
      generation.current++;
      transcription.current?.abort();
      if (timer.current) clearTimeout(timer.current);
      if (recorder.current?.state === 'recording') recorder.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );
  useEffect(() => {
    const el = target?.element;
    if (!open || !el?.isContentEditable || el.matches('.cm-content')) return;
    el.setAttribute('data-dictation-active', 'true');
    return () => {
      el.removeAttribute('data-dictation-active');
      if (el.isConnected) el.focus({ preventScroll: true });
    };
  }, [open, target]);
  function stop(discard = false) {
    if (discard) {
      discarded.current = true;
      generation.current++;
      transcription.current?.abort();
    }
    if (timer.current) clearTimeout(timer.current);
    if (recorder.current?.state === 'recording') recorder.current.stop();
    stream.current?.getTracks().forEach((t) => t.stop());
    setRecording(false);
  }
  async function start() {
    if (pending.current) return;
    pending.current = true;
    const version = ++generation.current;
    discarded.current = false;
    setBusy(true);
    setError('');
    try {
      const config = z.object({ available: z.boolean() }).parse(await request('transcription'));
      if (!config.available)
        throw Error(
          'Dictation has not been enabled for this website. The site owner can connect OpenAI transcription. Audio is sent only when you choose Transcribe.',
        );
      if (!alive.current || version !== generation.current) return;
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
        throw Error('Recording requires HTTPS and a browser with microphone recording support.');
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current || version !== generation.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      const mime = ['audio/webm', 'audio/ogg', 'audio/mp4'].find((t) =>
        MediaRecorder.isTypeSupported(t),
      );
      const capture = new MediaRecorder(media, mime ? { mimeType: mime } : undefined);
      recorder.current = capture;
      const chunks: Blob[] = [];
      let bytes = 0;
      capture.ondataavailable = (e) => {
        if (e.data.size) {
          bytes += e.data.size;
          chunks.push(e.data);
          if (bytes > 9 * 1024 * 1024) stop();
        }
      };
      capture.onstop = () => {
        media.getTracks().forEach((t) => t.stop());
        const clip = new Blob(chunks, { type: capture.mimeType }),
          current = recorder.current === capture;
        chunks.length = 0;
        capture.ondataavailable = null;
        capture.onstop = null;
        capture.onerror = null;
        if (current) {
          recorder.current = null;
          stream.current = null;
        }
        if (alive.current && current && version === generation.current && !discarded.current) {
          setClip(clip);
          setRecording(false);
        }
      };
      capture.onerror = () => {
        media.getTracks().forEach((t) => t.stop());
        if (alive.current) {
          setRecording(false);
          setError('Recording failed. Please try again.');
        }
      };
      setClip(null);
      setText('');
      capture.start(1000);
      setRecording(true);
      timer.current = setTimeout(stop, 120000);
    } catch (e) {
      stream.current?.getTracks().forEach((t) => t.stop());
      if (alive.current) setError(e instanceof Error ? e.message : 'Microphone unavailable');
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function transcribe() {
    if (!clip || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    const controller = new AbortController();
    transcription.current = controller;
    const version = generation.current;
    try {
      const form = new FormData();
      form.append('audio', clip, 'recording');
      const result = z
        .object({ text: z.string() })
        .parse(
          await request('transcription', { method: 'POST', body: form, signal: controller.signal }),
        );
      if (alive.current && version === generation.current && !controller.signal.aborted)
        setText(result.text);
    } catch (e) {
      if (alive.current && !controller.signal.aborted)
        setError(e instanceof Error ? e.message : 'Transcription failed');
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  function insert() {
    const el = target?.element;
    if (!target || !el?.isConnected) {
      setError('The original field has closed. Copy the transcript into your chosen field.');
      return;
    }
    if (el.matches('textarea,input:not([type]),input[type="text"]')) {
      const area = el as HTMLTextAreaElement | HTMLInputElement;
      if (area.disabled || area.readOnly) {
        setError('The original field is no longer editable.');
        return;
      }
      const unchanged = area.value === target.value,
        from = unchanged ? target.start : area.value.length,
        to = unchanged ? target.end : area.value.length;
      const next = area.value.slice(0, from) + text + area.value.slice(to);
      if (area.maxLength >= 0 && next.length > area.maxLength) {
        setError(
          'The transcript exceeds this field’s character limit. Shorten it before inserting.',
        );
        return;
      }
      breakTextGroup();
      area.setSelectionRange(from, to);
      insertNativeText(area, text);
    } else if (el.isContentEditable && !el.matches('.cm-content')) {
      const limit = Number(el.dataset.maxlength || 20000);
      if (el.innerText.length + text.length > limit) {
        setError('The transcript exceeds this field’s character limit.');
        return;
      }
      breakTextGroup();
      el.ownerDocument.defaultView?.focus();
      el.focus({ preventScroll: true });
      const selection = el.ownerDocument.getSelection();
      if (
        target.range &&
        target.range.commonAncestorContainer.isConnected &&
        el.contains(target.range.commonAncestorContainer)
      ) {
        selection?.removeAllRanges();
        selection?.addRange(target.range);
      }
      insertNativeText(el, text);
    } else {
      breakTextGroup();
      const detail = { text, accepted: false };
      el.dispatchEvent(new CustomEvent('in-between:dictation', { bubbles: true, detail }));
      if (!detail.accepted) {
        setError(
          'The editor is closed, read-only or the transcript exceeds its character limit. Copy or shorten the transcript.',
        );
        return;
      }
      el.focus();
    }
    setOpen(false);
    setClip(null);
    setText('');
  }
  const el = target?.element;
  if (!el?.isConnected) return null;
  return createPortal(
    <div
      data-dictation-controls
      className={'dictation-control' + (open ? ' is-open' : '')}
      aria-label="Dictation"
      onKeyDown={(event) => {
        if (event.defaultPrevented || event.nativeEvent.isComposing) return;
        if (modifierKey(event.nativeEvent, 's') && open) {
          event.preventDefault();
          event.stopPropagation();
          setError('Insert the transcript or close dictation before saving the editor.');
        }
        if (modifierKey(event.nativeEvent, 'Enter') && open) {
          event.preventDefault();
          event.stopPropagation();
          if (!busy && !recording && !!text && !event.repeat) insert();
        }
      }}
    >
      {open ? (
        <>
          <strong>Dictate into the selected field</strong>
          <p>
            Record up to two minutes, then send to OpenAI for transcription. Provider usage is
            billed to the server account. Review and insert the result yourself.
          </p>
          <div className="actions">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (recording) stop();
                else void start();
              }}
            >
              {recording ? 'Stop recording' : 'Record voice'}
            </button>
            {clip && (
              <button type="button" disabled={busy || recording} onClick={() => void transcribe()}>
                {busy ? 'Transcribing…' : 'Transcribe recording'}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                stop(true);
                setOpen(false);
                setClip(null);
                setText('');
              }}
            >
              Close dictation
            </button>
          </div>
          {recording && <p role="status">Microphone recording…</p>}
          {clip && <small>Recording stays in this browser until you transcribe or close.</small>}
          {text && (
            <>
              <label>
                Review transcript
                <textarea
                  rows={4}
                  disabled={busy}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </label>
              <button type="button" disabled={busy || recording} onClick={insert}>
                Insert transcript
              </button>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </>
      ) : (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (el.matches('textarea,input:not([type]),input[type="text"]')) {
              const area = el as HTMLTextAreaElement | HTMLInputElement;
              setTarget({
                element: area,
                value: area.value,
                start: area.selectionStart ?? area.value.length,
                end: area.selectionEnd ?? area.value.length,
              });
            }
            if (el.isContentEditable && !el.matches('.cm-content')) {
              const selection = el.ownerDocument.getSelection();
              setTarget({
                element: el,
                value: el.innerText,
                start: 0,
                end: 0,
                range: selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : undefined,
              });
            }
            if (el.isContentEditable && !el.matches('.cm-content'))
              el.setAttribute('data-dictation-active', 'true');
            setOpen(true);
            setError('');
          }}
        >
          Dictate
        </button>
      )}
    </div>,
    el.closest('dialog') || el.ownerDocument.body,
  );
}
