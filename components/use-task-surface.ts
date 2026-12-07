'use client';
import { useEffect, type RefObject } from 'react';
export function revealTaskSurface(element: HTMLElement | null, focus = true) {
  if (!element) return;
  element.scrollTo({ top: 0, behavior: 'instant' });
  const heading = element.querySelector<HTMLElement>('h2,[data-task-heading]');
  if (focus && heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}
/** A task switch reveals its destination; saves and background refreshes do not move the reader. */
export function useTaskSurface(task: string, surface: RefObject<HTMLElement | null>) {
  useEffect(() => {
    revealTaskSurface(surface.current);
  }, [task, surface]);
}
