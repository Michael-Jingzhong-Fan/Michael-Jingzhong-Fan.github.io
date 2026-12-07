'use client';
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { RoomPortal } from '@/lib/palace-architecture';
export function PalaceWalk({
  reset,
  room,
  roomKey,
  portals = [],
  enter,
  disabled = false,
  move,
  width = 10,
  depth = 10,
}: {
  reset: number;
  room: number;
  roomKey?: string;
  portals?: RoomPortal[];
  enter?: (door: RoomPortal) => void;
  disabled?: boolean;
  move: { forward: number; turn: number };
  width?: number;
  depth?: number;
}) {
  const { camera, gl, invalidate } = useThree();
  const entranceX = portals[0]?.x || 0,
    entranceZ = portals[0]?.z ?? -depth / 2;
  const keys = useRef(new Set<string>()),
    drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    camera.position.set(0, 1.7, Math.min(3.5, depth / 2 - 0.6));
    // Start facing a destination, including sparse library rooms whose stable door
    // address may be on a side wall. Looking around afterward remains entirely local.
    camera.rotation.set(0, Math.atan2(-entranceX, camera.position.z - entranceZ), 0, 'YXZ');
    invalidate();
    keys.current.clear();
  }, [camera, invalidate, reset, room, roomKey, depth, entranceX, entranceZ]);
  useEffect(() => {
    const canvas = gl.domElement;
    canvas.setAttribute('tabindex', '0');
    const held = keys.current;
    canvas.setAttribute('aria-label', 'Walk through memory palace');
    const down = (e: KeyboardEvent) => {
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) {
        e.preventDefault();
        keys.current.add(key);
        invalidate();
      }
    };
    const up = (e: KeyboardEvent) =>
      keys.current.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    const blur = () => {
      keys.current.clear();
      drag.current = null;
    };
    const start = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      drag.current = { x: e.clientX, y: e.clientY };
    };
    const end = () => {
      drag.current = null;
    };
    const look = (e: PointerEvent) => {
      if (!drag.current) return;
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
    canvas.addEventListener('lostpointercapture', end);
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
      canvas.removeEventListener('lostpointercapture', end);
      canvas.removeEventListener('pointermove', look);
    };
  }, [camera, gl, invalidate]);
  useEffect(() => {
    invalidate();
  }, [move, invalidate]);
  useFrame((_, delta) => {
    if (disabled) return;
    const k = keys.current,
      forward =
        move.forward +
        (k.has('w') || k.has('ArrowUp') ? 1 : 0) -
        (k.has('s') || k.has('ArrowDown') ? 1 : 0),
      turn = move.turn + (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0),
      strafe = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0);
    if (forward || turn || strafe) {
      const dt = Math.min(delta, 0.05);
      camera.rotation.set(camera.rotation.x, camera.rotation.y + turn * dt * 1.5, 0, 'YXZ');
      const speed = (dt * 2) / Math.max(1, Math.hypot(forward, strafe));
      let x =
          camera.position.x +
          (-Math.sin(camera.rotation.y) * forward + Math.cos(camera.rotation.y) * strafe) * speed,
        z =
          camera.position.z +
          (-Math.cos(camera.rotation.y) * forward - Math.sin(camera.rotation.y) * strafe) * speed;
      x = Math.max(-width / 2 + 0.6, Math.min(width / 2 - 0.6, x));
      z = Math.max(-depth / 2 + 0.6, Math.min(depth / 2 - 0.6, z));
      camera.position.set(x, 1.7, z);
      if (forward || strafe) {
        const door = portals.find((p) => Math.hypot(p.x - x, p.z - z) < 0.95);
        if (door) {
          keys.current.clear();
          enter?.(door);
        }
      }
      invalidate();
    }
  });
  return null;
}
