'use client';
import { layoutPresets } from '@/lib/page-design';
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
        <button
          type="button"
          key={p.id}
          className="layout-preset"
          aria-pressed={selected === p.id}
          onClick={() => onChoose(p.id)}
        >
          <span className={'layout-diagram diagram-' + p.diagram} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <strong>{p.name}</strong>
          <small>{p.description}</small>
        </button>
      ))}
    </div>
  );
}
