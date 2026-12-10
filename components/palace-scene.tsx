'use client';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PalaceRoomShell, PalaceDoor } from './palace-room-shell';
import { roomArchitecture, type RoomPortal } from '@/lib/palace-architecture';
import { defaultPalace } from '@/lib/palace-layout';
import { PalaceWalk } from './palace-walk';
import { Html } from '@react-three/drei';
import type { PalaceLayout } from '@/lib/palace-layout';
import { OrbitControls } from '@react-three/drei';
import {
  Component,
  useEffect,
  useRef,
  useState,
  useMemo,
  type ReactNode,
  type RefObject,
} from 'react';
import { Vector3, type Group } from 'three';
import { PalaceImage } from './palace-image';
import type { PalaceItem } from '@/lib/palace-items';
import { PalaceBuilding, type BuildingNavigation } from './palace-building';
function CameraKeys({ reset }: { reset: number }) {
  const { camera, gl, invalidate } = useThree();
  useEffect(() => {
    camera.position.set(7, 5, 8);
    camera.lookAt(0, 1, 0);
    invalidate();
  }, [reset, camera, invalidate]);
  useEffect(() => {
    const canvas = gl.domElement;
    canvas.setAttribute('tabindex', '0');
    canvas.setAttribute('aria-label', 'Interactive memory palace');
    const key = (e: KeyboardEvent) => {
      const target = new Vector3(0, 1, 0);
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        camera.position
          .sub(target)
          .applyAxisAngle(new Vector3(0, 1, 0), e.key === 'ArrowLeft' ? 0.12 : -0.12)
          .add(target);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const offset = camera.position.clone().sub(target);
        offset.setLength(
          Math.max(5, Math.min(15, offset.length() * (e.key === 'ArrowUp' ? 0.95 : 1.05))),
        );
        camera.position.copy(offset.add(target));
      } else return;
      camera.lookAt(target);
      invalidate();
    };
    canvas.addEventListener('keydown', key);
    return () => canvas.removeEventListener('keydown', key);
  }, [camera, gl, invalidate]);
  return null;
}
function World({
  memories,
  room,
  animate,
  inspect,
  layout = defaultPalace,
  onRoom,
  walking = false,
  move,
  reset = 0,
  pageCards = false,
  itemStyle = 'object',
  labelPortal,
  activeDoor = '',
  building,
}: {
  pageCards?: boolean;
  itemStyle?: 'object' | 'door';
  labelPortal?: RefObject<HTMLDivElement | null>;
  reset?: number;
  layout?: PalaceLayout;
  onRoom?: (room: number) => void;
  walking?: boolean;
  move?: { forward: number; turn: number };
  activeDoor?: string;
  building?: BuildingNavigation;
  memories: PalaceItem[];
  room: number;
  animate: boolean;
  inspect: (m: PalaceItem) => void;
}) {
  const light = useRef<Group>(null);
  const portal = labelPortal?.current ? { current: labelPortal.current } : undefined;
  const architecture = useMemo(
    () => roomArchitecture(layout, room, memories, itemStyle === 'door'),
    [layout, room, memories, itemStyle],
  );
  const design = architecture.room;
  useFrame((_, delta) => {
    if (animate && light.current) light.current.rotation.y += Math.min(delta, 0.05) * 0.3;
  });
  function enter(door: RoomPortal) {
    if (activeDoor) return;
    if (door.target.kind === 'room') onRoom?.(door.target.index);
    else {
      const id = door.target.id;
      const item = memories.find((m) => m.id === id);
      if (item) inspect(item);
    }
  }
  if (building)
    return (
      <PalaceBuilding
        navigation={building}
        walking={walking}
        move={move || { forward: 0, turn: 0 }}
        reset={reset}
        portal={portal}
      />
    );
  return (
    <>
      <PalaceRoomShell architecture={architecture} walking={walking} />
      <group ref={light} position={[0, 3.35, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.5, 0.035, 8, 32]} />
          <meshStandardMaterial color="#d8b09b" metalness={0.7} />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.13, 12, 12]} />
          <meshBasicMaterial color="#ffe6bf" />
        </mesh>
      </group>
      {architecture.portals.map((door) => (
        <PalaceDoor
          key={door.id}
          door={door}
          active={activeDoor === door.id}
          enter={() => enter(door)}
          portal={portal}
        />
      ))}
      {itemStyle !== 'door' &&
        memories.map((m, i) => {
          const angle = (i / Math.max(1, memories.length)) * Math.PI * 2;
          const saved = layout.placements[m.id];
          const x = saved?.x ?? Math.sin(angle) * Math.min(3.3, design.width / 2 - 1),
            z = saved?.z ?? Math.cos(angle) * Math.min(3.3, design.depth / 2 - 1);
          return (
            <group key={m.id} position={[x, 0.9, z]} rotation={[0, saved?.yaw ?? angle, 0]}>
              <mesh position={[0, -0.4, 0]}>
                <cylinderGeometry args={[0.2, 0.28, 1, 12]} />
                <meshStandardMaterial color="#5a4035" />
              </mesh>
              {pageCards && (
                <Html portal={portal} center position={[0, 1.5, 0]} distanceFactor={7}>
                  <button className="palace-page-card" onClick={() => inspect(m)}>
                    <strong>{m.title}</strong>
                    <small>{m.note.slice(0, 140)}</small>
                  </button>
                </Html>
              )}
              {m.imageUrl ? (
                <PalaceImage key={m.imageUrl} url={m.imageUrl} onSelect={() => inspect(m)} />
              ) : (
                <mesh
                  position={[0, 0.5, 0]}
                  onClick={(event) => {
                    event.stopPropagation();
                    inspect(m);
                  }}
                >
                  <octahedronGeometry args={[0.38, 0]} />
                  <meshStandardMaterial color="#dab89b" metalness={0.65} roughness={0.25} />
                </mesh>
              )}
            </group>
          );
        })}
      {walking ? (
        <PalaceWalk
          reset={reset}
          room={room}
          roomKey={design.id}
          move={activeDoor ? { forward: 0, turn: 0 } : move || { forward: 0, turn: 0 }}
          width={design.width}
          depth={design.depth}
          portals={architecture.portals}
          enter={enter}
          disabled={!!activeDoor}
        />
      ) : (
        <OrbitControls
          makeDefault
          target={[0, 1, 0]}
          minDistance={4}
          maxDistance={19}
          minPolarAngle={0.2}
          maxPolarAngle={Math.PI / 2.05}
        />
      )}
    </>
  );
}
class Boundary extends Component<
  { children: ReactNode; onUnavailable?: () => void },
  { error: boolean }
> {
  componentDidCatch() {
    this.props.onUnavailable?.();
  }
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? (
      <p className="palace-gate">
        3D isn’t available on this device. The memory list below opens the same stories.
      </p>
    ) : (
      this.props.children
    );
  }
}
function ContextLoss({ report }: { report?: () => void }) {
  const gl = useThree((state) => state.gl);
  useEffect(() => {
    const lost = (event: Event) => {
      event.preventDefault();
      report?.();
    };
    gl.domElement.addEventListener('webglcontextlost', lost);
    return () => gl.domElement.removeEventListener('webglcontextlost', lost);
  }, [gl, report]);
  return null;
}
export default function Scene(props: {
  building?: BuildingNavigation;
  activeDoor?: string;
  onUnavailable?: () => void;
  pageCards?: boolean;
  itemStyle?: 'object' | 'door';
  labelPortal?: RefObject<HTMLDivElement | null>;
  layout?: PalaceLayout;
  onRoom?: (room: number) => void;
  walking?: boolean;
  move?: { forward: number; turn: number };
  reset: number;
  memories: PalaceItem[];
  room: number;
  animate: boolean;
  inspect: (m: PalaceItem) => void;
}) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  return (
    <Boundary onUnavailable={props.onUnavailable}>
      <Canvas
        fallback={<p>This 3D view requires WebGL. Use the floor plan to visit the same rooms.</p>}
        aria-label="Interactive memory palace"
        tabIndex={0}
        camera={{ position: [7, 5, 8], fov: 45 }}
        dpr={[1, 1.5]}
        frameloop={props.animate && visible ? 'always' : 'demand'}
        gl={{ antialias: true, alpha: true }}
      >
        <ContextLoss report={props.onUnavailable} />
        {!props.walking && !props.building && <CameraKeys reset={props.reset} />}
        <World {...props} animate={props.animate && visible} />
      </Canvas>
    </Boundary>
  );
}
