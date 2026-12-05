'use client';
import { useId, useRef, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { focusOutsideMenu } from '@/lib/editor-shortcuts';
/** Native top-layer menus escape scrolling panes and own outside-click/Escape dismissal. */
export function ActionPopover({
  label,
  children,
  triggerContent,
  className = 'library-file-menu',
  triggerClassName,
  align = 'end',
}: {
  label: string;
  children: ReactNode;
  triggerContent?: ReactNode;
  className?: string;
  triggerClassName?: string;
  align?: 'start' | 'end';
}) {
  const id = useId(),
    trigger = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  return (
    <div className={className}>
      <button
        className={triggerClassName}
        ref={trigger}
        aria-label={label}
        aria-haspopup="menu"
        popoverTarget={id}
        onClick={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect(),
            element = menu.current!;
          element.style.left =
            Math.max(
              8,
              Math.min(innerWidth - 264, align === 'start' ? bounds.left : bounds.right - 248),
            ) + 'px';
          element.style.top = Math.max(8, Math.min(innerHeight - 360, bounds.bottom + 4)) + 'px';
        }}
      >
        {triggerContent || <MoreHorizontal size={20} />}
      </button>
      <div
        id={id}
        ref={menu}
        popover="auto"
        role="menu"
        aria-label={label}
        className="library-popover library-action-popover"
        onToggle={(event) => {
          if ((event.nativeEvent as ToggleEvent).newState === 'open') {
            const bounds = trigger.current!.getBoundingClientRect(),
              height = menu.current!.getBoundingClientRect().height;
            menu.current!.style.top =
              Math.max(8, Math.min(innerHeight - height - 8, bounds.bottom + 4)) + 'px';
            menu.current
              ?.querySelectorAll('a,button')
              .forEach((item) => item.setAttribute('role', 'menuitem'));
            menu.current
              ?.querySelector<HTMLElement>('a,button:not(:disabled)')
              ?.focus({ preventScroll: true });
          }
        }}
        onClick={(event) => {
          if (
            (event.target as HTMLElement).closest('a,button') &&
            menu.current?.matches(':popover-open')
          )
            menu.current.hidePopover();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Tab') {
            event.preventDefault();
            menu.current?.hidePopover();
            requestAnimationFrame(() => focusOutsideMenu(trigger.current, event.shiftKey));
          }
          if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
            event.preventDefault();
            const items = [
                ...event.currentTarget.querySelectorAll<HTMLElement>(
                  'a[href],button:not(:disabled)',
                ),
              ],
              index = items.indexOf(document.activeElement as HTMLElement);
            items[
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? items.length - 1
                  : (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length
            ]?.focus();
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}
