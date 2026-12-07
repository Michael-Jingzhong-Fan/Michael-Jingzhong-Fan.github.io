'use client';
import { useMemo } from 'react';
import { layoutPresets, pageRegions, type LayoutPreset } from '@/lib/page-design';
import type { SiteBlock } from '@/lib/site-builder';

/** The thumbnail is drawn from the actual frame and nested boxes, never a generic category icon. */
export function LayoutPresetCard({
  preset,
  selected = false,
  onChoose,
}: {
  preset: LayoutPreset;
  selected?: boolean;
  onChoose: (id: string) => void;
}) {
  const design = useMemo(() => pageRegions(preset.build().blocks), [preset]);
  const left = design.left.length ? 28 : 0,
    right = design.right.length ? 28 : 0;
  const top = design.top.length ? 12 : 0,
    bottom = design.bottom.length ? 12 : 0;
  const boxes: { x: number; y: number; width: number; height: number; heading?: boolean }[] = [];
  function draw(items: SiteBlock[], x: number, y: number, width: number, height: number) {
    const weights = items.map((block) => (block.kind === 'hero' ? 1.3 : 1));
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    let at = y;
    items.forEach((block, i) => {
      const h = ((height - Math.max(0, items.length - 1) * 4) * weights[i]) / total;
      if (block.kind === 'layout' && block.children.length) {
        const count = block.settings.columns || 2;
        const rows = Math.ceil(block.children.length / count);
        block.children.forEach((child, index) => {
          const w = (width - (count - 1) * 4) / count;
          draw(
            [child],
            x + (index % count) * (w + 4),
            at + (Math.floor(index / count) * h) / rows,
            w,
            h / rows,
          );
        });
      } else boxes.push({ x, y: at, width, height: h, heading: block.kind === 'hero' });
      at += h + 4;
    });
  }
  draw(design.content, 6 + left, 6 + top, 148 - left - right, 98 - top - bottom);
  return (
    <button
      type="button"
      className="layout-preset"
      aria-pressed={selected}
      onClick={() => onChoose(preset.id)}
    >
      <svg className="layout-thumbnail" viewBox="0 0 160 110" aria-hidden="true">
        <rect className="thumbnail-frame" x="1" y="1" width="158" height="108" rx="5" />
        {top > 0 && <rect className="thumbnail-menu" x="6" y="6" width="148" height="8" rx="2" />}
        {bottom > 0 && (
          <rect className="thumbnail-menu" x="6" y="96" width="148" height="8" rx="2" />
        )}
        {left > 0 && (
          <rect
            className="thumbnail-menu"
            x="6"
            y={6 + top}
            width="23"
            height={98 - top - bottom}
            rx="2"
          />
        )}
        {right > 0 && (
          <rect
            className="thumbnail-menu"
            x="131"
            y={6 + top}
            width="23"
            height={98 - top - bottom}
            rx="2"
          />
        )}
        {boxes.map((box, i) => (
          <g key={i}>
            <rect
              className={box.heading ? 'thumbnail-hero' : 'thumbnail-box'}
              x={box.x}
              y={box.y}
              width={box.width}
              height={box.height}
              rx="2"
            />
            <path
              className="thumbnail-line"
              d={`M${box.x + 5} ${box.y + Math.min(8, box.height / 2)}h${Math.max(3, box.width * 0.55)}`}
            />
          </g>
        ))}
        {!boxes.length && <path className="thumbnail-line" d="M70 55h20M80 45v20" />}
      </svg>
      <strong>{preset.name}</strong>
      <small>{preset.description}</small>
    </button>
  );
}
export function LayoutPicker({
  selected,
  onChoose,
}: {
  selected?: string;
  onChoose: (id: string) => void;
}) {
  return (
    <div className="layout-gallery workshop-layout-gallery" aria-label="Starting layouts">
      {layoutPresets.map((p) => (
        <LayoutPresetCard key={p.id} preset={p} selected={selected === p.id} onChoose={onChoose} />
      ))}
    </div>
  );
}
