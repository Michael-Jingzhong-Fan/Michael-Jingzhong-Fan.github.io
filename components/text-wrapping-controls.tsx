'use client';
import type { ModuleSettings } from '@/lib/site-modules';
const styles = [
  { value: 'tight', label: 'Tight wrapping · freely positioned', icon: '≋▣≋' },
  { value: 'left', label: 'Object left, text around', icon: '▣ ≡' },
  { value: 'right', label: 'Object right, text around', icon: '≡ ▣' },
  { value: 'above', label: 'Object above, text below', icon: '▣ / ≡' },
] as const;
export function TextWrappingControls({
  value,
  onChange,
  compact = false,
}: {
  value: NonNullable<ModuleSettings['textWrap']>;
  onChange: (value: NonNullable<ModuleSettings['textWrap']>) => void;
  compact?: boolean;
}) {
  return compact ? (
    <div role="group" aria-label="Text wrapping" className="text-wrapping-tools">
      {styles.map((s) => (
        <button
          key={s.value}
          type="button"
          aria-label={s.label}
          title={s.label}
          aria-pressed={value === s.value}
          onClick={() => onChange(s.value)}
        >
          {s.icon}
        </button>
      ))}
    </div>
  ) : (
    <label>
      Text wrapping
      <select value={value} onChange={(e) => onChange(e.target.value as typeof value)}>
        {styles.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
    </label>
  );
}
