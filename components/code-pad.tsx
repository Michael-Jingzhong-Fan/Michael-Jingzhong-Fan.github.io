'use client';
import { useEffect, useState } from 'react';
import { TextEditor, type EditorSyntax } from './text-editor';
export function CodePad({
  initial = '',
  syntax = 'text',
  readOnly = false,
  wrap = true,
  title = 'Text editor',
}: {
  initial?: string;
  syntax?: EditorSyntax;
  readOnly?: boolean;
  wrap?: boolean;
  title?: string;
}) {
  const [value, setValue] = useState(initial),
    [message, setMessage] = useState('');
  useEffect(() => {
    if (value === initial) return;
    const guard = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [value, initial]);
  return (
    <section className="container panel code-pad">
      <h2>{title}</h2>
      <TextEditor
        fileKey="scratch"
        value={value}
        onChange={setValue}
        syntax={syntax}
        readOnly={readOnly}
        wrap={wrap}
      />
      <button
        type="button"
        onClick={() => {
          const url = URL.createObjectURL(new Blob([value], { type: 'text/plain;charset=utf-8' }));
          const a = document.createElement('a');
          a.href = url;
          a.download = 'scratch.txt';
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          setMessage('Text downloaded.');
        }}
      >
        Download text
      </button>
      <button
        type="button"
        disabled={readOnly}
        onClick={() => {
          if (window.confirm('Reset this scratchpad to its starting text?')) setValue(initial);
        }}
      >
        Reset text
      </button>
      <p>
        {message ||
          'Scratch text stays in this open component. Use a text workspace for saved files.'}
      </p>
    </section>
  );
}
