'use client';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import { confirmEmbeddedLeave } from '@/lib/embedded-work';
import { PalaceRoomShell, PalaceDoor } from './palace-room-shell';
import { architecturalRoom, type RoomPortal } from '@/lib/palace-architecture';
import {
  portPosition,
  roomPassage,
  passagePose,
  passageHeading,
  corridorNetwork,
  type PalaceSpace,
  type SpacePoint,
  type SpaceRoom,
} from '@/lib/palace-space';
export type BuildingNavigation = {
  space: PalaceSpace;
  currentId: string;
  labels: Record<string, string>;
  wall: ReactNode;
  request?: { id: string; serial: number };
  onEnter: (id: string) => void;
  onBusy: (busy: boolean) => void;
  choices: string[];
  onChoose: (ids: string[]) => void;
};
function localPort(room: SpaceRoom, target: SpaceRoom): RoomPortal {
  const p = portPosition(room.ports[target.id]);
  return {
    id: target.id,
    title: target.id,
    note:
      target.level === room.level
        ? 'Connecting corridor'
        : target.level > room.level
          ? 'Stairs up · floor ' + target.level
          : 'Stairs down · floor ' + target.level,
    wall: p.wall,
    along: p.along,
    x: p.x,
    z: p.z,
    yaw: p.yaw,
    target: { kind: 'item', id: target.id },
  };
}
function Corridors({ network }: { network: ReturnType<typeof corridorNetwork> }) {
  return (
    <>
      {network.landings.map((p, i) => (
        <mesh key={'landing' + i} position={[p.x, p.y - 0.08, p.z]}>
          <boxGeometry args={[2.4, 0.16, 2.4]} />
          <meshStandardMaterial color="#544037" />
        </mesh>
      ))}
      {network.segments.map(({ id, a, b, trimStart, trimEnd }) => {
        const dx = b.x - a.x,
          dz = b.z - a.z,
          run = Math.hypot(dx, dz),
          rise = b.y - a.y;
        if (!run) return null;
        const steps = rise ? Math.max(2, Math.ceil(Math.abs(rise) / 0.22)) : 1,
          wallRun = run - trimStart - trimEnd;
        return (
          <group key={id} position={[a.x, a.y, a.z]} rotation={[0, Math.atan2(dx, dz), 0]}>
            {Array.from({ length: steps }, (_, j) => (
              <mesh
                key={j}
                position={[0, (rise * (j + 1)) / steps - 0.08, (run * (j + 0.5)) / steps]}
              >
                <boxGeometry args={[2.3, 0.16, run / steps + 0.02]} />
                <meshStandardMaterial color={rise ? '#7b6253' : '#493735'} roughness={0.85} />
              </mesh>
            ))}
            {wallRun > 0 &&
              [-1, 1].map((sign) => (
                <mesh
                  key={sign}
                  position={[
                    sign * 1.22,
                    rise * ((trimStart + wallRun / 2) / run) + 1.5,
                    trimStart + wallRun / 2,
                  ]}
                  rotation={[-Math.atan2(rise, run), 0, 0]}
                >
                  <boxGeometry args={[0.15, 3, (wallRun * Math.hypot(run, rise)) / run]} />
                  <meshStandardMaterial color="#30272c" />
                </mesh>
              ))}
          </group>
        );
      })}
    </>
  );
}
/** One world coordinate system. Clicking a door traverses its corridor; walking uses the same route. */
export function PalaceBuilding({
  navigation,
  walking,
  move,
  reset,
  portal,
}: {
  navigation: BuildingNavigation;
  walking: boolean;
  move: { forward: number; turn: number };
  reset: number;
  portal?: { current: HTMLElement };
}) {
  const { camera, gl, invalidate } = useThree();
  const current = navigation.space.rooms.find((r) => r.id === navigation.currentId)!;
  const [destination, setDestination] = useState('');
  const choice = navigation.choices;
  const keys = useRef(new Set<string>()),
    drag = useRef<{ x: number; y: number } | null>(null);
  const motion = useRef<{
      to: string;
      points: SpacePoint[];
      distance: number;
      length: number;
      pitch: number;
      offset: number;
      delay: number;
    } | null>(null),
    arrived = useRef(''),
    resetKey = useRef('');
  const lastRoom = useRef<{
    id: string;
    x: number;
    y: number;
    z: number;
    walking: boolean;
    reset: number;
  } | null>(null);
  const latest = useRef(navigation);
  useEffect(() => {
    latest.current = navigation;
  }, [navigation]);
  const connected = navigation.space.connections.filter(
    (c) => c.from === current.id || c.to === current.id,
  );
  const architectures = useMemo(
    () =>
      new Map(
        navigation.space.rooms.map((room) => {
          const grouped = new Map<number, RoomPortal>();
          for (const target of navigation.space.rooms.filter((r) =>
            Object.hasOwn(room.ports, r.id),
          )) {
            const door = localPort(room, target);
            door.title = navigation.labels[target.id];
            const previous = grouped.get(room.ports[target.id]);
            if (previous) {
              previous.title = 'Shared passage';
              previous.note = 'Choose a destination';
            } else grouped.set(room.ports[target.id], door);
          }
          return [
            room.id,
            architecturalRoom(
              {
                id: room.id,
                name: navigation.labels[room.id],
                width: 12,
                depth: 12,
                style: 'library',
              },
              [...grouped.values()],
            ),
          ];
        }),
      ),
    [navigation.space, navigation.labels],
  );
  const busy = !!destination || choice.length > 0;
  const onBusy = navigation.onBusy;
  useEffect(() => {
    onBusy(busy);
    return () => onBusy(false);
  }, [busy, onBusy]);
  function start(to: string) {
    if (motion.current || to === current.id || !confirmEmbeddedLeave()) return;
    const connection = connected.find((c) => c.from === to || c.to === to);
    if (!connection) return;
    if (!walking) {
      navigation.onEnter(to);
      return;
    }
    const { points, length } = roomPassage(navigation.space, current.id, to, {
      x: camera.position.x,
      y: camera.position.y - 1.7,
      z: camera.position.z,
    });
    const departure = passageHeading(points[1], points[2] || points[0]);
    const offset = Math.atan2(
      Math.sin(camera.rotation.y - departure),
      Math.cos(camera.rotation.y - departure),
    );
    motion.current = {
      to,
      points,
      distance: matchMedia('(prefers-reduced-motion: reduce)').matches ? length : 0,
      length,
      pitch: camera.rotation.x,
      offset,
      delay: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.22,
    };
    keys.current.clear();
    navigation.onChoose([]);
    setDestination(to);
    invalidate();
  }
  const startRequest = useEffectEvent((id: string) => start(id));
  useEffect(() => {
    const request = navigation.request;
    if (!request) return;
    const frame = requestAnimationFrame(() => startRequest(request.id));
    return () => cancelAnimationFrame(frame);
  }, [navigation.request]);
  useEffect(() => {
    const id = [current.id, current.x, current.y, current.z, reset, walking].join(':');
    if (resetKey.current === id) return;
    resetKey.current = id;
    const prior = lastRoom.current;
    lastRoom.current = { id: current.id, x: current.x, y: current.y, z: current.z, walking, reset };
    if (arrived.current === current.id) {
      arrived.current = '';
      return;
    }
    if (prior?.id === current.id && prior.walking === walking && prior.reset === reset) {
      camera.position.set(
        camera.position.x + current.x - prior.x,
        camera.position.y + current.y - prior.y,
        camera.position.z + current.z - prior.z,
      );
      invalidate();
      return;
    }
    motion.current = null;
    queueMicrotask(() => {
      setDestination('');
    });
    keys.current.clear();
    camera.position.set(
      current.x,
      current.y + (walking ? 1.7 : 9),
      current.z + (walking ? 1.5 : 11),
    );
    const first = architectures.get(current.id)!.portals[0];
    if (walking) camera.rotation.set(0, first ? Math.atan2(-first.x, 1.5 - first.z) : 0, 0, 'YXZ');
    else camera.lookAt(current.x, current.y + 1.5, current.z);
    invalidate();
  }, [
    current.id,
    current.x,
    current.y,
    current.z,
    walking,
    reset,
    camera,
    architectures,
    invalidate,
  ]);
  useEffect(() => {
    const canvas = gl.domElement,
      held = keys.current;
    canvas.setAttribute('tabindex', '0');
    canvas.setAttribute('aria-label', 'Walk through memory palace');
    const down = (e: KeyboardEvent) => {
      if (!walking) return;
      if (
        ['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(
          e.key.toLowerCase().length === 1 ? e.key.toLowerCase() : e.key,
        )
      ) {
        e.preventDefault();
        held.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
        invalidate();
      }
    };
    const up = (e: KeyboardEvent) => held.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    const clear = () => {
      held.clear();
      drag.current = null;
    };
    const start = (e: PointerEvent) => {
      if (!walking) return;
      canvas.setPointerCapture(e.pointerId);
      drag.current = { x: e.clientX, y: e.clientY };
    };
    const end = () => {
      drag.current = null;
    };
    const look = (e: PointerEvent) => {
      if (!drag.current || motion.current) return;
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
    canvas.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', clear);
    canvas.addEventListener('pointerdown', start);
    canvas.addEventListener('pointermove', look);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('lostpointercapture', end);
    return () => {
      clear();
      canvas.removeEventListener('keydown', down);
      canvas.removeEventListener('keyup', up);
      canvas.removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', clear);
      canvas.removeEventListener('pointerdown', start);
      canvas.removeEventListener('pointermove', look);
      canvas.removeEventListener('pointerup', end);
      canvas.removeEventListener('lostpointercapture', end);
    };
  }, [camera, gl, invalidate, walking]);
  useEffect(() => invalidate(), [move, invalidate]);
  function open(door: RoomPortal) {
    const port = current.ports[door.id];
    const targets = Object.entries(current.ports)
      .filter(([, p]) => p === port)
      .map(([id]) => id);
    if (targets.length > 1) {
      keys.current.clear();
      navigation.onChoose(targets);
    } else start(door.id);
  }
  useFrame((_, delta) => {
    const travel = motion.current;
    if (travel) {
      if (travel.delay > 0) {
        travel.delay -= Math.min(delta, 0.05);
        invalidate();
        return;
      }
      travel.distance = Math.min(
        travel.length,
        travel.distance + Math.min(delta, 0.25) * Math.max(8, travel.length / 2.2),
      );
      const pose = passagePose(travel.points, travel.distance);
      camera.position.set(pose.x, pose.y + 1.7, pose.z);
      camera.rotation.set(travel.pitch, pose.yaw + travel.offset, 0, 'YXZ');
      if (travel.distance >= travel.length) {
        motion.current = null;
        arrived.current = travel.to;
        setDestination('');
        latest.current.onEnter(travel.to);
      }
      invalidate();
      return;
    }
    if (!walking || choice.length) return;
    const held = keys.current,
      forward =
        move.forward +
        (held.has('w') || held.has('ArrowUp') ? 1 : 0) -
        (held.has('s') || held.has('ArrowDown') ? 1 : 0),
      turn = move.turn + (held.has('ArrowLeft') ? 1 : 0) - (held.has('ArrowRight') ? 1 : 0),
      strafe = (held.has('d') ? 1 : 0) - (held.has('a') ? 1 : 0);
    if (!forward && !turn && !strafe) return;
    const dt = Math.min(delta, 0.05),
      speed = (dt * 2) / Math.max(1, Math.hypot(forward, strafe));
    camera.rotation.set(camera.rotation.x, camera.rotation.y + turn * dt * 1.5, 0, 'YXZ');
    const nextX = Math.max(
      current.x - 5.4,
      Math.min(
        current.x + 5.4,
        camera.position.x +
          (-Math.sin(camera.rotation.y) * forward + Math.cos(camera.rotation.y) * strafe) * speed,
      ),
    );
    const nextZ = Math.max(
      current.z - 5.4,
      Math.min(
        current.z + 5.4,
        camera.position.z +
          (-Math.cos(camera.rotation.y) * forward - Math.sin(camera.rotation.y) * strafe) * speed,
      ),
    );
    camera.position.set(nextX, camera.position.y, nextZ);
    if (forward || strafe) {
      const door = architectures
        .get(current.id)!
        .portals.find(
          (p) =>
            Math.hypot(p.x + current.x - camera.position.x, p.z + current.z - camera.position.z) <
            0.95,
        );
      if (door) open(door);
    }
    invalidate();
  });
  // Spatial relationships cover the whole document; rendering stays bounded even
  // when a contents page connects to dozens of rooms. A chosen passage mounts
  // its destination before the doorway opens.
  const neighbours = navigation.space.rooms
    .filter((r) => Object.hasOwn(current.ports, r.id))
    .sort(
      (a, b) =>
        Math.hypot(a.x - current.x, a.y - current.y, a.z - current.z) -
          Math.hypot(b.x - current.x, b.y - current.y, b.z - current.z) || a.id.localeCompare(b.id),
    );
  const visible = new Set([
    current.id,
    ...neighbours.slice(0, 8).map((r) => r.id),
    ...(destination ? [destination] : []),
  ]);
  return (
    <>
      {navigation.space.rooms
        .filter((r) => visible.has(r.id))
        .map((room) => {
          const architecture = architectures.get(room.id)!;
          const largest = architecture.walls
            .flatMap((w) => w.segments.map((s) => ({ w, s })))
            .sort((a, b) => b.s.width - a.s.width)[0];
          return (
            <group key={room.id} position={[room.x, room.y, room.z]}>
              <PalaceRoomShell
                architecture={architecture}
                walking={walking}
                lighting={room.id === current.id}
                origin={room}
              />
              {architecture.portals.map((door) => (
                <PalaceDoor
                  key={door.id}
                  door={door}
                  active={
                    !!destination &&
                    ((destination === door.id && current.id === room.id) ||
                      (destination === room.id && door.id === current.id))
                  }
                  enter={() => room.id === current.id && open(door)}
                  portal={portal}
                  showLabel={room.id === current.id}
                  backdrop={false}
                />
              ))}
              {room.id === current.id && largest && (
                <group
                  position={[
                    largest.w.x + Math.cos(largest.w.yaw) * largest.s.x,
                    1.8,
                    largest.w.z - Math.sin(largest.w.yaw) * largest.s.x,
                  ]}
                  rotation={[0, largest.w.yaw, 0]}
                >
                  <mesh position={[0, 0, 0.14]}>
                    <boxGeometry args={[Math.min(5.6, largest.s.width - 0.25), 2.65, 0.1]} />
                    <meshStandardMaterial color="#d0a68c" metalness={0.35} />
                  </mesh>
                  <Html
                    transform
                    position={[0, 0, 0.21]}
                    distanceFactor={(Math.min(5.4, largest.s.width - 0.4) * 400) / 680}
                    portal={portal}
                    occlude
                  >
                    <div
                      className="palace-wall-page"
                      data-traveling={!!destination}
                      style={{
                        width: 680,
                        height: Math.round((680 * 2.45) / Math.min(5.4, largest.s.width - 0.4)),
                      }}
                    >
                      {navigation.wall}
                    </div>
                  </Html>
                </group>
              )}
            </group>
          );
        })}
      <Corridors
        network={corridorNetwork(connected.filter((c) => visible.has(c.from) && visible.has(c.to)))}
      />
      {!walking && (
        <OrbitControls
          makeDefault
          target={[current.x, current.y + 1.5, current.z]}
          minDistance={5}
          maxDistance={80}
          maxPolarAngle={Math.PI / 2.05}
        />
      )}
    </>
  );
}
