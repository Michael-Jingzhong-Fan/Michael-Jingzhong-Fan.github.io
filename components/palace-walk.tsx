'use client';
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
export function PalaceWalk({
  reset,
  room,
  move,
  width = 10,
  depth = 10,
}: {
  reset: number;
  room: number;
  move: { forward: number; turn: number };
  width?: number;
  depth?: number;
}) {
  const { camera, gl, invalidate } = useThree();
  const keys = useRef(new Set<string>()),
    drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    camera.position.set(0, 1.7, Math.min(3.5, depth / 2 - 0.6));
    camera.rotation.set(0, 0, 0, 'YXZ');
    invalidate();
  }, [camera, invalidate, reset, room, depth]);
  useEffect(() => {
    const canvas = gl.domElement;
    canvas.setAttribute('tabindex', '0');
    const held = keys.current;
    canvas.setAttribute('aria-label', 'Walk through memory palace');
    const down = (e: KeyboardEvent) => {
      if (['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        keys.current.add(e.key);
        invalidate();
      }
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key);
    const blur = () => keys.current.clear();
    const start = (e: PointerEvent) => {
      drag.current = { x: e.clientX, y: e.clientY };
    };
    const end = () => {
      drag.current = null;
    };
    const look = (e: PointerEvent) => {
      if (!drag.current || !e.buttons) return;
      camera.rotation.set(
        Math.max(-0.8, Math.min(0.8, camera.rotation.x - (e.clientY - drag.current.y) * 0.005)),
        camera.rotation.y - (e.clientX - drag.current.x) * 0.005,
        0,
        'YXZ',
      );
      drag.current = { x: e.clientX, y: e.clientY };
      invalidate();
    };
    canvas.addEventListener('keydown', down);
    canvas.addEventListener('keyup', up);
    canvas.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', blur);
    canvas.addEventListener('pointerdown', start);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('pointermove', look);
    return () => {
      held.clear();
      canvas.removeEventListener('keydown', down);
      canvas.removeEventListener('keyup', up);
      canvas.removeEventListener('blur', blur);
      document.removeEventListener('visibilitychange', blur);
      canvas.removeEventListener('pointerdown', start);
      canvas.removeEventListener('pointerup', end);
      canvas.removeEventListener('pointercancel', end);
      canvas.removeEventListener('pointermove', look);
    };
  }, [camera, gl, invalidate]);
  useEffect(() => {
    invalidate();
  }, [move, invalidate]);
  useFrame((_, delta) => {
    const k = keys.current,
      forward =
        move.forward +
        (k.has('w') || k.has('ArrowUp') ? 1 : 0) -
        (k.has('s') || k.has('ArrowDown') ? 1 : 0),
      turn =
        move.turn +
        (k.has('a') || k.has('ArrowLeft') ? 1 : 0) -
        (k.has('d') || k.has('ArrowRight') ? 1 : 0);
    if (forward || turn) {
      const dt = Math.min(delta, 0.05);
      camera.rotation.set(camera.rotation.x, camera.rotation.y + turn * dt * 1.5, 0, 'YXZ');
      let x = camera.position.x - Math.sin(camera.rotation.y) * forward * dt * 2,
        z = camera.position.z - Math.cos(camera.rotation.y) * forward * dt * 2;
      x = Math.max(-width / 2 + 0.6, Math.min(width / 2 - 0.6, x));
      z = Math.max(-depth / 2 + 0.6, Math.min(depth / 2 - 0.6, z));
      camera.position.set(x, 1.7, z);
      invalidate();
    }
  });
  return null;
}
