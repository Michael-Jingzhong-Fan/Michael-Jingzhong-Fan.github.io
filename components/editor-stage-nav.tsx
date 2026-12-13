'use client';
export type EditorStage = 'pages' | 'design' | 'content' | 'review';
/** One stable navigation control for the organiser, canvas and publication review. */
export function EditorStageNav({
  active,
  onSelect,
  disabled = false,
  interfaceEditor = false,
}: {
  active?: EditorStage;
  onSelect: (stage: EditorStage) => void;
  disabled?: boolean;
  interfaceEditor?: boolean;
}) {
  return (
    <nav className="editor-stage-nav" aria-label="Document workflow">
      {(
        [
          ['pages', 'Pages'],
          ['design', 'Layout'],
          ['content', 'Content'],
          ['review', interfaceEditor ? 'Try & activate' : 'Review & publish'],
        ] as const
      )
        .filter(([stage]) => interfaceEditor || stage !== 'review')
        .map(([stage, label]) => (
          <button
            key={stage}
            type="button"
            aria-current={active === stage ? 'step' : undefined}
            disabled={disabled}
            onClick={() => onSelect(stage)}
          >
            {label}
          </button>
        ))}
    </nav>
  );
}
