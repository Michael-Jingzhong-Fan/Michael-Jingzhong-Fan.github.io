'use client';
import { useRef, useState } from 'react';
import {
  entryTemplate,
  entryRegions,
  entryRegion,
  type RecordDesign,
  type recordParts,
} from '@/lib/record-design';
type Part = (typeof recordParts)[number];
const labels: Record<Part, string> = {
  media: 'Cover image or video',
  heading: 'Title & author',
  rating: 'Rating',
  writing: 'Writing',
  audio: 'Audio player',
  details: 'Entry details',
  source: 'Source & credits',
};
export function EntryLayoutPreview({
  value,
  onChange,
}: {
  value?: RecordDesign;
  onChange: (value: RecordDesign) => void;
}) {
  const [selected, setSelected] = useState<Part>('heading');
  const controls = useRef<HTMLFieldSetElement>(null);
  const template = entryTemplate(value);
  const reorderable =
    value?.composition === 'split'
      ? template.order.filter((part) => entryRegion(part, value) === entryRegion(selected, value))
      : template.order;
  function reorder(from: Part, to: Part) {
    const order = [...template.order];
    const target = order.indexOf(to);
    if (from === to) return;
    order.splice(order.indexOf(from), 1);
    order.splice(target, 0, from);
    setSelected(from);
    onChange({
      ...value,
      order,
      ...(value?.composition === 'split'
        ? { regions: { ...value.regions, [from]: entryRegion(to, value) } }
        : {}),
    });
  }
  function shift(direction: number) {
    const index = reorderable.indexOf(selected),
      target = reorderable[index + direction];
    if (target) reorder(selected, target);
  }
  const tile = (part: Part) => (
    <button
      key={part}
      type="button"
      draggable
      className={'entry-layout-part ' + (template.hidden.has(part) ? 'is-hidden' : '')}
      aria-pressed={selected === part}
      onClick={() => setSelected(part)}
      onContextMenu={(event) => {
        event.preventDefault();
        setSelected(part);
        controls.current?.scrollIntoView({ block: 'nearest' });
        controls.current?.querySelector('input')?.focus({ preventScroll: true });
      }}
      onDragStart={(event) => event.dataTransfer.setData('application/x-entry-part', part)}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        const from = event.dataTransfer.getData('application/x-entry-part') as Part;
        if (template.order.includes(from)) reorder(from, part);
      }}
    >
      {labels[part]}
      {template.hidden.has(part) ? ' · hidden' : ''}
    </button>
  );
  return (
    <details>
      <summary>Arrange visually</summary>
      <p>
        Select a part or drag it into position. Right-click a part for its controls. These sample
        regions change the layout, not your entries.
      </p>
      <div
        className={'entry-layout-preview entry-template-' + (value?.preset || 'standard')}
        aria-label="Entry layout preview"
      >
        {value?.composition === 'split' ? (
          <div className="entry-designed-layout">
            {Object.entries(entryRegions({ ...value, hidden: [] })).map(([region, parts]) => (
              <section
                className={'entry-region entry-region-' + region}
                key={region}
                aria-label={
                  region === 'lead'
                    ? 'Full-width introduction'
                    : region === 'main'
                      ? 'Main content'
                      : 'Side panel'
                }
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  const from = event.dataTransfer.getData('application/x-entry-part') as Part;
                  if (!template.order.includes(from)) return;
                  setSelected(from);
                  onChange({
                    ...value,
                    regions: { ...value.regions, [from]: region as 'lead' | 'main' | 'aside' },
                  });
                }}
              >
                <small>
                  {region === 'lead'
                    ? 'Full-width introduction'
                    : region === 'main'
                      ? 'Main content'
                      : 'Side panel'}
                </small>
                {parts.map(tile)}
              </section>
            ))}
          </div>
        ) : (
          template.order.map(tile)
        )}
      </div>
      <fieldset ref={controls} className="form-grid" aria-label="Selected entry part">
        <legend>{labels[selected]}</legend>
        <label>
          <input
            type="checkbox"
            checked={!template.hidden.has(selected)}
            onChange={(event) => {
              const hidden = new Set(template.hidden);
              if (event.target.checked) hidden.delete(selected);
              else hidden.add(selected);
              onChange({ ...value, hidden: [...hidden] as NonNullable<RecordDesign['hidden']> });
            }}
          />
          Show this part
        </label>
        {value?.composition === 'split' && (
          <label>
            Place selected part in
            <select
              value={entryRegion(selected, value)}
              onChange={(event) =>
                onChange({
                  ...value,
                  regions: {
                    ...value.regions,
                    [selected]: event.target.value as 'lead' | 'main' | 'aside',
                  },
                })
              }
            >
              <option value="lead">Full-width introduction</option>
              <option value="main">Main content</option>
              <option value="aside">Side panel</option>
            </select>
          </label>
        )}
        <div className="actions">
          <button
            type="button"
            disabled={reorderable.indexOf(selected) === 0}
            onClick={() => shift(-1)}
          >
            Move selected part up
          </button>
          <button
            type="button"
            disabled={reorderable.indexOf(selected) === reorderable.length - 1}
            onClick={() => shift(1)}
          >
            Move selected part down
          </button>
        </div>
      </fieldset>
    </details>
  );
}
