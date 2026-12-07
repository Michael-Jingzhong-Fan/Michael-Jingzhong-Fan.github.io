'use client';
import { useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { TextureLoader, SRGBColorSpace, type Texture } from 'three';
export function PalaceImage({
  url,
  onSelect,
  position = [0, 0.5, 0],
  maxWidth = 1.3,
  maxHeight = 1.3,
}: {
  url: string;
  onSelect: () => void;
  position?: [number, number, number];
  maxWidth?: number;
  maxHeight?: number;
}) {
  const [texture, setTexture] = useState<Texture | null>(null);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let cancelled = false;
    const image = new TextureLoader().load(
      url.startsWith('/api/media/') ? url + (url.includes('?') ? '&' : '?') + 'thumb=true' : url,
      (loaded) => {
        if (cancelled) {
          loaded.dispose();
          return;
        }
        loaded.colorSpace = SRGBColorSpace;
        setTexture(loaded);
        invalidate();
      },
      undefined,
      () => {},
    );
    return () => {
      cancelled = true;
      image.dispose();
    };
  }, [url, invalidate]);
  const image = texture?.image as HTMLImageElement | undefined;
  const ratio = image?.height ? image.width / image.height : 1.3;
  const width = Math.min(maxWidth, maxHeight * ratio);
  const size: [number, number] = [width, width / ratio];
  return (
    <mesh
      position={position}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
    >
      <planeGeometry args={size} />
      <meshBasicMaterial map={texture} color={texture ? 'white' : '#84614f'} side={2} />
    </mesh>
  );
}
