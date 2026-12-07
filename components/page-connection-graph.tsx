'use client';
import { useId, useMemo, useState, useRef, useEffect } from 'react';
import type { SiteDefinition } from '@/lib/site-builder';
import { pageGraph, graphPositions } from '@/lib/page-graph';
export function PageConnectionGraph({
  site,
  selected,
  onSelect,
  onMove,
  disabled = false,
}: {
  site: SiteDefinition;
  selected: string;
  onSelect: (id: string) => void;
  onMove: (id: string, parentId: string) => void;
  disabled?: boolean;
}) {
  const graph = useMemo(() => pageGraph(site), [site]);
  const positions = useMemo(() => graphPositions(graph), [graph]);
  const marker = useId().replace(/:/g, '');
  const [dragging, setDragging] = useState(''),
    [drop, setDrop] = useState('');
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = scroll.current,
      point = positions.get(selected);
    if (box && point)
      box.scrollTo({
        left: Math.max(0, point.x + 90 - box.clientWidth / 2),
        top: Math.max(0, point.y + 32 - box.clientHeight / 2),
        behavior: 'instant',
      });
  }, [selected, positions]);
  const width = Math.max(500, ...[...positions.values()].map((p) => p.x + 210));
  const height = Math.max(250, ...[...positions.values()].map((p) => p.y + 120));
  return (
    <section className="page-graph-view" aria-label="Page connection graph">
      <p className="graph-legend">
        Solid: parent and child · Dashed: page link. Drag a page onto another to move it inside; the
        Parent page control also works with touch or keyboard.
      </p>
      <div className="page-graph-scroll" ref={scroll}>
        <div className="page-graph-map" style={{ width, height }}>
          <svg width={width} height={height} aria-hidden="true">
            <defs>
              <marker
                id={marker}
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" />
              </marker>
            </defs>
            {graph.edges.map((edge) => {
              const from = positions.get(edge.from)!,
                to = positions.get(edge.to)!;
              return (
                <path
                  key={edge.id}
                  className={'page-graph-edge edge-' + edge.kind}
                  data-from={edge.from}
                  data-to={edge.to}
                  data-kind={edge.kind}
                  markerEnd={'url(#' + marker + ')'}
                  d={`M${from.x + 90},${from.y + 64} C${from.x + 90},${from.y + 120} ${to.x + 90},${to.y - 50} ${to.x + 90},${to.y}`}
                />
              );
            })}
          </svg>
          {graph.nodes.map(({ page, depth }) => {
            const point = positions.get(page.id)!;
            return (
              <button
                key={page.id}
                className={'page-graph-node' + (drop === page.id ? ' is-drop-target' : '')}
                style={{ left: point.x, top: point.y }}
                aria-label={'Select room: ' + page.title}
                aria-pressed={page.id === selected}
                data-page-id={page.id}
                draggable={!disabled && page.path !== '/'}
                onClick={() => onSelect(page.id)}
                onDragStart={(event) => {
                  event.dataTransfer.setData('application/x-in-between-page', page.id);
                  event.dataTransfer.effectAllowed = 'move';
                  setDragging(page.id);
                }}
                onDragEnd={() => {
                  setDragging('');
                  setDrop('');
                }}
                onDragOver={(event) => {
                  if (dragging && dragging !== page.id && !disabled) {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    setDrop(page.id);
                  }
                }}
                onDragLeave={() => setDrop('')}
                onDrop={(event) => {
                  event.preventDefault();
                  const id = event.dataTransfer.getData('application/x-in-between-page');
                  setDragging('');
                  setDrop('');
                  if (!disabled && id && id !== page.id && site.pages.some((p) => p.id === id))
                    onMove(id, page.id);
                }}
              >
                <strong>{page.title}</strong>
                <small>
                  Level {depth}
                  {page.path === '/' ? ' · Home' : ''}
                </small>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
