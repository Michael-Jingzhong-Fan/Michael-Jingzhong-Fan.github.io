'use client';
import type { Resource, RecordInput } from '@/lib/records';
import type { Ingredient, RecipeStep, ArtStage, StructuredValue } from '@/lib/structured-records';
import { uploadImage } from '@/lib/media-upload';
export function StructuredFieldEditor({
  field,
  resource,
  value,
  onChange,
  onError,
  onUploading,
}: {
  field: Resource['fields'][number];
  resource: Resource;
  value: RecordInput['values'][string] | undefined;
  onChange: (v: StructuredValue) => void;
  onError: (e: string) => void;
  onUploading: (v: boolean) => void;
}) {
  const rows = (Array.isArray(value) ? value : []) as StructuredValue;
  function update(index: number, change: object) {
    onChange(rows.map((v, i) => (i === index ? { ...v, ...change } : v)) as StructuredValue);
  }
  function move(index: number, by: number) {
    const next = [...rows];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange(next as StructuredValue);
  }
  return (
    <span className="structured-editor">
      {rows.map((raw, i) => {
        const ingredient = raw as Ingredient,
          step = raw as RecipeStep,
          stage = raw as ArtStage;
        return (
          <span className="panel form-grid" key={i}>
            <strong>{i + 1}</strong>
            {field.type === 'ingredients' ? (
              <>
                <label>
                  Amount
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    step="any"
                    value={ingredient.quantity ?? ''}
                    onChange={(e) =>
                      update(i, { quantity: e.target.value === '' ? null : Number(e.target.value) })
                    }
                  />
                </label>
                <label>
                  Unit
                  <input
                    maxLength={30}
                    value={ingredient.unit}
                    onChange={(e) => update(i, { unit: e.target.value })}
                  />
                </label>
                <label>
                  Ingredient
                  <input
                    maxLength={200}
                    required
                    value={ingredient.item}
                    onChange={(e) => update(i, { item: e.target.value })}
                  />
                </label>
              </>
            ) : (
              <>
                {field.type === 'steps' ? (
                  <>
                    <label>
                      Instruction
                      <textarea
                        maxLength={2000}
                        required
                        value={step.text}
                        onChange={(e) => update(i, { text: e.target.value })}
                      />
                    </label>
                    <label>
                      Timer seconds
                      <input
                        type="number"
                        min={0}
                        max={86400}
                        step={1}
                        value={step.seconds ?? ''}
                        onChange={(e) => {
                          update(i, {
                            seconds: e.target.value === '' ? undefined : Number(e.target.value),
                          });
                        }}
                      />
                    </label>
                  </>
                ) : (
                  <label>
                    {field.id === 'stages' ? 'Stage caption' : 'Photo caption'}
                    <input
                      maxLength={500}
                      value={stage.caption}
                      onChange={(e) => update(i, { caption: e.target.value })}
                    />
                  </label>
                )}
                <label>
                  {field.type === 'gallery'
                    ? field.id === 'stages'
                      ? 'Stage image'
                      : 'Photo'
                    : 'Step image (optional)'}
                  <input
                    type="file"
                    aria-label={
                      field.type === 'gallery'
                        ? field.id === 'stages'
                          ? 'Stage image'
                          : 'Photo'
                        : 'Step image'
                    }
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      onUploading(true);
                      void uploadImage(file, resource.siteId, resource.id)
                        .then((imageUrl) => update(i, { imageUrl }))
                        .catch((e) => onError(e.message))
                        .finally(() => onUploading(false));
                    }}
                  />
                </label>
                {(raw as ArtStage).imageUrl && (
                  <img
                    className="upload-preview"
                    alt="Attached image"
                    src={(raw as ArtStage).imageUrl}
                  />
                )}
              </>
            )}
            <span className="actions">
              <button
                type="button"
                disabled={i === 0}
                aria-label={'Move item ' + (i + 1) + ' up'}
                onClick={() => move(i, -1)}
              >
                Move up
              </button>
              <button
                type="button"
                disabled={i === rows.length - 1}
                aria-label={'Move item ' + (i + 1) + ' down'}
                onClick={() => move(i, 1)}
              >
                Move down
              </button>
              <button
                type="button"
                onClick={() => onChange(rows.filter((_, n) => n !== i) as StructuredValue)}
              >
                Remove item
              </button>
            </span>
          </span>
        );
      })}
      <button
        type="button"
        disabled={rows.length >= (field.type === 'gallery' ? 50 : 100)}
        onClick={() =>
          onChange([
            ...rows,
            field.type === 'ingredients'
              ? { quantity: null, unit: '', item: '' }
              : field.type === 'steps'
                ? { text: '' }
                : { imageUrl: '', caption: '' },
          ] as StructuredValue)
        }
      >
        {field.type === 'ingredients'
          ? 'Add ingredient'
          : field.type === 'steps'
            ? 'Add step'
            : field.id === 'stages'
              ? 'Add stage'
              : 'Add photo'}
      </button>
    </span>
  );
}
