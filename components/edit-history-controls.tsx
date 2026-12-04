'use client';
/** Keep keyboard history in its editor when Undo disables the button that was clicked. */
export function EditHistoryControls({
  action,
  canUndo,
  canRedo,
  disabled = false,
  step,
}: {
  action: string;
  canUndo: boolean;
  canRedo: boolean;
  disabled?: boolean;
  step: (direction: 'undo' | 'redo') => unknown;
}) {
  return (
    <div className="actions" role="group" aria-label={action + ' history'} tabIndex={-1}>
      {(['undo', 'redo'] as const).map((direction) => (
        <button
          key={direction}
          type="button"
          disabled={disabled || !(direction === 'undo' ? canUndo : canRedo)}
          onClick={(event) => {
            event.currentTarget.parentElement?.focus({ preventScroll: true });
            step(direction);
          }}
        >
          {direction === 'undo' ? 'Undo ' : 'Redo '}
          {action}
        </button>
      ))}
    </div>
  );
}
