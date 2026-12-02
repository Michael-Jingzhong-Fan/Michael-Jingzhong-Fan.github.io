'use client';
import { useEffect, useRef, useState } from 'react';
import { cropRectangle } from '@/lib/image-crop';
export function ImageCropper({
  url,
  format = 'original',
  onApply,
  onCancel,
}: {
  url: string;
  format?: 'poster' | 'square' | 'original';
  onApply: (file: File) => Promise<void>;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    image = useRef<HTMLImageElement | null>(null),
    drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 }),
    [shape, setShape] = useState<string>(format),
    [zoom, setZoom] = useState(1),
    [x, setX] = useState(50),
    [y, setY] = useState(50),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    dialog.current?.showModal();
    const img = new Image();
    let cancelled = false;
    img.onload = () => {
      if (!cancelled) {
        image.current = img;
        setSize({ width: img.naturalWidth, height: img.naturalHeight });
      }
    };
    img.onerror = () => {
      if (!cancelled) setError('Could not load the image for cropping.');
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [url]);
  const ratio =
    shape === 'poster'
      ? 2 / 3
      : shape === 'square'
        ? 1
        : shape === 'landscape'
          ? 16 / 9
          : size.width / size.height;
  useEffect(() => {
    if (!image.current || !canvas.current || !size.width) return;
    const crop = cropRectangle(size.width, size.height, ratio, zoom, x, y),
      target = canvas.current;
    target.width = Math.max(1, Math.round(Math.min(1200, 1200 * ratio, crop.width)));
    target.height = Math.max(1, Math.round(target.width / ratio));
    const g = target.getContext('2d')!;
    g.drawImage(
      image.current,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      target.width,
      target.height,
    );
  }, [size, ratio, zoom, x, y]);
  return (
    <dialog
      ref={dialog}
      className="image-crop-dialog panel"
      aria-label="Crop artwork"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <header className="dialog-toolbar">
        <strong>Crop artwork</strong>
        <button type="button" disabled={busy} onClick={onCancel}>
          Close crop
        </button>
      </header>
      <h2>Frame your image</h2>
      <p>Drag the image or use the position controls. The original source credit is retained.</p>
      <canvas
        ref={canvas}
        aria-label="Crop preview"
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          if (busy) return;
          drag.current = { x: e.clientX, y: e.clientY, left: x, top: y };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const r = e.currentTarget.getBoundingClientRect();
          setX(
            Math.max(
              0,
              Math.min(100, drag.current.left - ((e.clientX - drag.current.x) / r.width) * 100),
            ),
          );
          setY(
            Math.max(
              0,
              Math.min(100, drag.current.top - ((e.clientY - drag.current.y) / r.height) * 100),
            ),
          );
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
      />
      <fieldset disabled={busy}>
        <label>
          Image format
          <select value={shape} onChange={(e) => setShape(e.target.value)}>
            <option value="poster">Poster · 2:3</option>
            <option value="square">Square cover · 1:1</option>
            <option value="landscape">Landscape · 16:9</option>
            <option value="original">Original proportions</option>
          </select>
        </label>
        <label>
          Zoom
          <input
            type="range"
            min={1}
            max={4}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          />
        </label>
        <label>
          Horizontal position
          <input
            type="range"
            min={0}
            max={100}
            value={x}
            onChange={(e) => setX(Number(e.target.value))}
          />
        </label>
        <label>
          Vertical position
          <input
            type="range"
            min={0}
            max={100}
            value={y}
            onChange={(e) => setY(Number(e.target.value))}
          />
        </label>
        <div className="actions">
          <button
            type="button"
            disabled={!size.width}
            onClick={() => {
              setBusy(true);
              setError('');
              canvas.current!.toBlob(
                (blob) => {
                  if (!blob) {
                    setError('Could not crop this image.');
                    setBusy(false);
                    return;
                  }
                  void onApply(new File([blob], 'cropped-artwork.jpg', { type: 'image/jpeg' }))
                    .catch((e) => setError(e.message))
                    .finally(() => setBusy(false));
                },
                'image/jpeg',
                0.9,
              );
            }}
          >
            {busy ? 'Saving image…' : 'Use cropped image'}
          </button>
          <button type="button" onClick={onCancel}>
            Cancel crop
          </button>
        </div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
