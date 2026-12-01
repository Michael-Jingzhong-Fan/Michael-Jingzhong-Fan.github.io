import { resourcePresets, resourcePresetGroup } from '@/lib/records';
/** An internal picker helper, not another user-facing abstraction. */
export function SourcePresetOptions({
  presets = resourcePresets,
}: {
  presets?: typeof resourcePresets;
}) {
  return ['Writing & memories', 'Media & interests', 'Community', 'Workspaces', 'Games'].map(
    (group) => {
      const items = presets.filter((p) => resourcePresetGroup(p.id) === group);
      return items.length ? (
        <optgroup key={group} label={group}>
          {items.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </optgroup>
      ) : null;
    },
  );
}
