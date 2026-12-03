'use client';
import { EntryLayoutPreview } from './entry-layout-preview';
import {
  recordRoles,
  recordTemplates,
  entryTemplate,
  type RecordDesign,
} from '@/lib/record-design';
import type { Resource } from '@/lib/records';
export function RecordDesignEditor({
  value,
  resource,
  onChange,
}: {
  value?: RecordDesign;
  resource?: Resource;
  onChange: (v: RecordDesign | undefined) => void;
}) {
  const template = entryTemplate(value);
  return (
    <details>
      <summary>Customize entries</summary>
      <div className="form-grid">
        {resource?.features?.includes('ranking') && (
          <label>
            <input
              type="checkbox"
              checked={!!value?.automaticTiers}
              onChange={(e) => onChange({ ...value, automaticTiers: e.target.checked })}
            />
            Board: assign tiers from relative ratings
          </label>
        )}
        <label>
          Entry style
          <select
            value={value?.preset || 'standard'}
            onChange={(e) =>
              onChange({
                ...value,
                preset: e.target.value as RecordDesign['preset'],
                order: undefined,
                hidden: undefined,
              })
            }
          >
            {Object.entries(recordTemplates).map(([id, t]) => (
              <option key={id} value={id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Entry layout
          <select
            value={value?.composition || 'stack'}
            onChange={(event) =>
              onChange({ ...value, composition: event.target.value as 'stack' | 'split' })
            }
          >
            <option value="stack">Single column</option>
            <option value="split">Main content & side panel</option>
          </select>
        </label>
        <EntryLayoutPreview value={value} onChange={onChange} />
        <details>
          <summary>Choose fields</summary>
          <p>
            Automatic choices work with the starting presets. Override only the fields you need.
          </p>
          {recordRoles.map((role) => (
            <label key={role}>
              {role}
              <select
                value={value?.bindings?.[role] || ''}
                onChange={(e) => {
                  const bindings = { ...value?.bindings };
                  if (e.target.value) bindings[role] = e.target.value;
                  else delete bindings[role];
                  onChange({ ...value, bindings });
                }}
              >
                <option value="">Automatic</option>
                {resource?.fields
                  .filter(
                    (f) =>
                      f.type ===
                      (role === 'group' ? 'select' : role === 'rating' ? 'number' : role),
                  )
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
              </select>
              {value?.bindings?.[role] &&
                !resource?.fields.some(
                  (f) =>
                    f.id === value.bindings?.[role] &&
                    f.type === (role === 'group' ? 'select' : role === 'rating' ? 'number' : role),
                ) && (
                  <small>Selected field is unavailable. Choose another field or Automatic.</small>
                )}
            </label>
          ))}
        </details>
        <details>
          <summary>Arrange entry content</summary>
          <p>
            Move parts into the order you want. Editing actions remain available to permitted
            members.
          </p>
          {template.order.map((part, i) => (
            <div
              className="actions"
              key={part}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('application/x-entry-part', part)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const source = e.dataTransfer.getData('application/x-entry-part');
                const order = [...template.order];
                const from = order.findIndex((p) => p === source);
                if (from < 0 || from === i) return;
                const [moved] = order.splice(from, 1);
                order.splice(i, 0, moved);
                onChange({ ...value, order });
              }}
            >
              <span aria-hidden="true">⠿</span>
              <label>
                <input
                  type="checkbox"
                  checked={!template.hidden.has(part)}
                  onChange={(e) => {
                    const hidden = new Set(template.hidden);
                    if (e.target.checked) hidden.delete(part);
                    else hidden.add(part);
                    onChange({
                      ...value,
                      hidden: [...hidden] as NonNullable<RecordDesign['hidden']>,
                    });
                  }}
                />
                {part}
              </label>
              <button
                type="button"
                aria-label={'Move ' + part + ' up'}
                disabled={i === 0}
                onClick={() => {
                  const order = [...template.order];
                  [order[i - 1], order[i]] = [order[i], order[i - 1]];
                  onChange({ ...value, order });
                }}
              >
                ↑
              </button>
              <button
                type="button"
                aria-label={'Move ' + part + ' down'}
                disabled={i === template.order.length - 1}
                onClick={() => {
                  const order = [...template.order];
                  [order[i + 1], order[i]] = [order[i], order[i + 1]];
                  onChange({ ...value, order });
                }}
              >
                ↓
              </button>
            </div>
          ))}
        </details>
        <button type="button" onClick={() => onChange(undefined)}>
          Reset entry appearance
        </button>
      </div>
    </details>
  );
}
