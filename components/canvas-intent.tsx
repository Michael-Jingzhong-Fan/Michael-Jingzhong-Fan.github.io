'use client';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { newBlock, type SiteBlock } from '@/lib/site-builder';
import type { InsertTarget } from '@/lib/section-layout';
export const CanvasObjectCommitContext = createContext<
  (block: SiteBlock | undefined, id: string | undefined, target: InsertTarget) => void
>(() => {});
export type BoxWriter = {
  id: string;
  writingId: string;
  textId: string;
  empty: boolean;
  focus: boolean;
  active: boolean;
};
export type ProvisionalInsertion = { id: string; scope?: string };
type Intent = {
  provisional?: ProvisionalInsertion;
  pending: { current: ProvisionalInsertion | undefined };
  writer?: BoxWriter;
  beginWriter: (id: string, empty: boolean, focus?: boolean) => void;
  endWriter: () => void;
  activateWriter: (active?: boolean) => void;
  adoptText: (id: string) => void;
  remove: { current: (id: string) => void };
  content: { current: (id: string) => void };
  propose: (id: string, scope?: string) => void;
  resolve: () => void;
};
const Context = createContext<Intent | null>(null);
/** Transient authoring intent is never part of the saved document or undo history. */
export function CanvasIntentProvider({ children }: { children: ReactNode }) {
  const pending = useRef<ProvisionalInsertion | undefined>(undefined);
  const writerRef = useRef<BoxWriter | undefined>(undefined);
  const [writer, setWriter] = useState<BoxWriter>();
  const endWriter = useCallback(() => {
    writerRef.current = undefined;
    setWriter(undefined);
  }, []);
  const beginWriter = useCallback((id: string, empty: boolean, focus = empty) => {
    if (writerRef.current?.id === id && writerRef.current.empty === empty) return;
    const writingId = newBlock('markdown').id;
    writerRef.current = {
      id,
      writingId,
      textId: empty ? id : writingId,
      empty,
      focus,
      active: empty || focus,
    };
    setWriter(writerRef.current);
  }, []);
  const activateWriter = useCallback((active = true) => {
    if (writerRef.current && writerRef.current.active !== active) {
      writerRef.current = { ...writerRef.current, active };
      setWriter(writerRef.current);
    }
  }, []);
  const adoptText = useCallback((id: string) => {
    if (writerRef.current && writerRef.current.textId !== id) {
      writerRef.current = { ...writerRef.current, textId: id };
      setWriter(writerRef.current);
    }
  }, []);
  const remove = useRef<(id: string) => void>(() => {});
  const content = useRef<(id: string) => void>(() => {});
  const [provisional, setProvisional] = useState<ProvisionalInsertion>();
  const propose = useCallback((id: string, scope?: string) => {
    writerRef.current = undefined;
    setWriter(undefined);
    pending.current = { id, scope };
    setProvisional(pending.current);
  }, []);
  const resolve = useCallback(() => {
    if (pending.current) {
      pending.current = undefined;
      setProvisional(undefined);
    }
  }, []);
  return (
    <Context.Provider
      value={{
        pending,
        provisional,
        writer,
        beginWriter,
        endWriter,
        activateWriter,
        adoptText,
        remove,
        content,
        propose,
        resolve,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useCanvasIntent() {
  const intent = useContext(Context);
  if (!intent) throw Error('Canvas intent requires its editor provider');
  return intent;
}
