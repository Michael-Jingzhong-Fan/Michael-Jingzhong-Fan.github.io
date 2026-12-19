'use client';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import type { SiteBlock } from '@/lib/site-builder';
type Position = { x: number; y: number };
/** One measured exclusion surface, shared by authoring and saved rendering. */
export function TextFlowFrame({
  block,
  children,
  className,
}: {
  block: SiteBlock;
  children: ReactNode;
  className: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const signature = JSON.stringify(
    block.children.map((b) => ({
      id: b.id,
      sizing: b.settings.sizing,
      wrap: b.settings.textWrap,
      position: b.settings.wrapPosition,
    })),
  );
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const content = el.querySelector<HTMLElement>(':scope > .site-composition');
    if (!content) return;
    const previews = new Map<string, Position>();
    const ghosts: HTMLElement[] = [];
    const insets = (
      JSON.parse(signature) as {
        id: string;
        sizing: SiteBlock['settings']['sizing'];
        wrap: SiteBlock['settings']['textWrap'];
        position?: Position;
      }[]
    )
      .filter((b) => b.wrap && b.wrap !== 'above')
      .map((b) => ({
        id: b.id,
        settings: { sizing: b.sizing, textWrap: b.wrap, wrapPosition: b.position },
      }));
    const hosts = insets.flatMap((b) => {
      const node = [
        ...content.querySelectorAll<HTMLElement>('[data-canvas-component],[data-section-id]'),
      ].find(
        (n) =>
          (n.dataset.canvasComponent || n.dataset.sectionId) === b.id &&
          n.classList.contains('site-block'),
      );
      if (!node) return [];
      const host = node.classList.contains('canvas-module') ? node.parentElement! : node;
      const ghost = el.ownerDocument.createElement('div');
      ghost.className = 'text-flow-exclusion';
      ghost.ariaHidden = 'true';
      content.prepend(ghost);
      ghosts.push(ghost);
      host.dataset.flowInset = b.id;
      return [{ b, host, ghost }];
    });
    let frame = 0;
    const paint = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const w = content.clientWidth;
        let bottom = 0;
        for (const { b, host, ghost } of hosts) {
          const width = host.getBoundingClientRect().width,
            height = host.getBoundingClientRect().height;
          const position = previews.get(b.id) ||
            b.settings.wrapPosition || { x: b.settings.textWrap === 'left' ? 0 : 100, y: 0 };
          const x = Math.max(0, ((w - width) * position.x) / 100),
            y = position.y;
          host.style.left = position.x + '%';
          host.style.setProperty('translate', -position.x + '% 0');
          host.style.top = y + 'px';
          const left = x + width / 2 <= w / 2;
          const span = left ? x + width : w - x;
          ghost.style.cssFloat = left ? 'left' : 'right';
          ghost.style.width = Math.max(1, span) + 'px';
          ghost.style.height = y + height + 'px';
          ghost.style.shapeOutside = left
            ? `polygon(0 0,0 ${y}px,${x}px ${y}px,${span}px ${y}px,${span}px ${y + height}px,0 ${y + height}px)`
            : `polygon(100% 0,100% ${y}px,0 ${y}px,0 ${y + height}px,100% ${y + height}px)`;
          bottom = Math.max(bottom, y + height);
        }
        content.style.minHeight = bottom ? bottom + 'px' : '';
      });
    };
    const preview = (event: Event) => {
      const d = (event as CustomEvent<{ id: string; position?: Position }>).detail;
      if (d.position) previews.set(d.id, d.position);
      else previews.delete(d.id);
      paint();
    };
    const observer = new ResizeObserver(paint);
    observer.observe(content);
    hosts.forEach((h) => observer.observe(h.host));
    el.addEventListener('flow-position-preview', preview);
    paint();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      el.removeEventListener('flow-position-preview', preview);
      ghosts.forEach((g) => g.remove());
      hosts.forEach(({ host }) => {
        delete host.dataset.flowInset;
        host.style.removeProperty('left');
        host.style.removeProperty('translate');
        host.style.removeProperty('top');
      });
      content.style.removeProperty('min-height');
    };
  }, [signature]);
  return (
    <div ref={root} className={className + ' text-flow-frame'} data-text-flow="true">
      {children}
    </div>
  );
}
export function beginWrappedMove(
  event: PointerEvent,
  node: HTMLElement,
  commit: (id: string, p: Position) => void,
) {
  const host = node.parentElement!,
    flow = host.closest<HTMLElement>('.text-flow-frame'),
    content = flow?.querySelector<HTMLElement>(':scope > .site-composition');
  if (!flow || !content || !host.dataset.flowInset) return false;
  event.preventDefault();
  event.stopImmediatePropagation();
  const doc = node.ownerDocument,
    start = host.getBoundingClientRect(),
    bounds = content.getBoundingClientRect(),
    x = event.clientX,
    y = event.clientY,
    id = node.dataset.canvasComponent!;
  let position: Position | undefined,
    moving = false;
  const preview = (p?: Position) =>
    flow.dispatchEvent(new CustomEvent('flow-position-preview', { detail: { id, position: p } }));
  const clean = () => {
    doc.removeEventListener('pointermove', move, true);
    doc.removeEventListener('pointerup', up, true);
    doc.removeEventListener('pointercancel', cancel, true);
    doc.removeEventListener('keydown', key, true);
    doc.defaultView?.removeEventListener('blur', cancel);
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== event.pointerId) return;
    if (!moving && Math.hypot(e.clientX - x, e.clientY - y) < 5) return;
    moving = true;
    e.preventDefault();
    e.stopImmediatePropagation();
    let left = Math.max(
      0,
      Math.min(bounds.width - start.width, start.left - bounds.left + e.clientX - x),
    );
    let top = Math.max(0, Math.min(2400, start.top - bounds.top + e.clientY - y));
    if (left < 8) left = 0;
    if (bounds.width - start.width - left < 8) left = Math.max(0, bounds.width - start.width);
    if (top < 8) top = 0;
    position = {
      x: Math.max(0, Math.min(100, (left / Math.max(1, bounds.width - start.width)) * 100)),
      y: Math.round(top),
    };
    preview(position);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== event.pointerId) return;
    clean();
    if (position) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const consumeClick = (e: MouseEvent) => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      doc.addEventListener('click', consumeClick, { once: true, capture: true });
      setTimeout(() => doc.removeEventListener('click', consumeClick, true), 0);
      commit(id, position);
    } else preview();
  };
  const cancel = () => {
    clean();
    preview();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
    }
  };
  doc.addEventListener('pointermove', move, true);
  doc.addEventListener('pointerup', up, true);
  doc.addEventListener('pointercancel', cancel, true);
  doc.addEventListener('keydown', key, true);
  doc.defaultView?.addEventListener('blur', cancel);
  return true;
}
