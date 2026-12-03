'use client';
import { useMemo, useRef, useState } from 'react';
import { anchorText, resolveAnchor, type TextAnchor } from '@/lib/text-anchors';
export function AnnotatedWriting({
  text,
  source,
  annotations,
  select,
}: {
  text: string;
  source: TextAnchor['source'];
  annotations: { id: string; anchor?: TextAnchor | null }[];
  select?: (anchor: TextAnchor) => void;
}) {
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [notice, setNotice] = useState('');
  const { chars, ranges, edges } = useMemo(() => {
    const chars = Array.from(text);
    const ranges = annotations.flatMap((a) => {
      if (a.anchor?.source !== source) return [];
      const range = resolveAnchor(text, a.anchor);
      return range ? [{ ...range, id: a.id }] : [];
    });
    const edges = [...new Set([0, chars.length, ...ranges.flatMap((r) => [r.start, r.end])])].sort(
      (a, b) => a - b,
    );
    return { chars, ranges, edges };
  }, [text, source, annotations]);
  function capture(complain = true) {
    if (!select) return;
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) {
      if (complain) setNotice('Select a passage first.');
      return;
    }
    const range = selection.getRangeAt(0);
    if (!paragraph.current?.contains(range.commonAncestorContainer)) {
      if (complain) setNotice('Select text in this passage.');
      return;
    }
    const prefix = range.cloneRange();
    prefix.selectNodeContents(paragraph.current);
    prefix.setEnd(range.startContainer, range.startOffset);
    const start = Array.from(prefix.toString()).length,
      end = start + Array.from(selection.toString()).length;
    if (end - start <= 2000) {
      select(anchorText(text, source, start, end));
      setNotice('Passage attached to your comment.');
    } else setNotice('Select a passage under 2,000 characters.');
  }
  return (
    <div>
      <p
        ref={paragraph}
        className="activity-writing"
        onPointerUp={select ? () => capture(false) : undefined}
      >
        {edges.slice(0, -1).map((start, i) => {
          const end = edges[i + 1],
            range = ranges.find((r) => r.start <= start && r.end >= end);
          return range ? (
            <a
              className="lyric-annotation"
              key={start}
              href={'#comment-' + range.id}
              title="Read annotation"
            >
              <mark>{chars.slice(start, end).join('')}</mark>
            </a>
          ) : (
            <span key={start}>{chars.slice(start, end).join('')}</span>
          );
        })}
      </p>
      {select && (
        <button type="button" onPointerDown={(e) => e.preventDefault()} onClick={() => capture()}>
          Annotate selected {source === 'lyrics' ? 'lyrics' : 'passage'}
        </button>
      )}
      {notice && <small role="status">{notice}</small>}
    </div>
  );
}
