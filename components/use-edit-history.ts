'use client';
import { useCallback, useRef, useState, type SetStateAction } from 'react';
import { startHistory, recordEdit, stepHistory } from '@/lib/edit-history';
import { activeTextGroup } from '@/lib/editor-shortcuts';
/** In-memory authored drafts only. Server revisions, accounts and publication never rewind. */
export function useEditHistory<T>(initial: T) {
  const [history, render] = useState(() => startHistory(initial));
  const current = useRef(history);
  const update = useCallback((value: SetStateAction<T>) => {
    const next =
      typeof value === 'function'
        ? (value as (value: T) => T)(current.current.present.value)
        : value;
    current.current = recordEdit(current.current, next, activeTextGroup());
    render(current.current);
  }, []);
  const reset = useCallback((value: T) => {
    current.current = startHistory(value);
    render(current.current);
  }, []);
  const step = useCallback((direction: 'undo' | 'redo') => {
    current.current = stepHistory(current.current, direction);
    render(current.current);
    return current.current.present.value;
  }, []);
  const checkpoint = useCallback((value: T) => {
    current.current = { ...recordEdit(current.current, value), group: undefined };
    render(current.current);
  }, []);
  const read = useCallback(() => current.current.present.value, []);
  return [
    history.present.value,
    update,
    {
      reset,
      step,
      read,
      checkpoint,
      canUndo: history.past.length > 0,
      canRedo: history.future.length > 0,
    },
  ] as const;
}
