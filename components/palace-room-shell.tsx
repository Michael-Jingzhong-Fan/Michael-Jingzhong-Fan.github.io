'use client';
import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PalaceImage } from './palace-image';
import { Html } from '@react-three/drei';
import type { Group } from 'three';
import {
  doorwayWidth,
  doorwayHeight,
  roomHeight,
  type RoomPortal,
  type roomArchitecture,
} from '@/lib/palace-architecture';

export function PalaceRoomShell({
  architecture,
  walking,
  lighting = true,
  origin,
}: {
  architecture: ReturnType<typeof roomArchitecture>;
  walking: boolean;
  lighting?: boolean;
  origin?: { x: number; z: number };
}) {
  const { room, walls } = architecture;
  const wallGroups = useRef<(Group | null)[]>([]);
  const { camera } = useThree();
  useFrame(() =>
    wallGroups.current.forEach((group, i) => {
      if (group)
        group.visible =
          walking ||
          [
            camera.position.z < (origin?.z || 0),
            camera.position.x > (origin?.x || 0),
            camera.position.z > (origin?.z || 0),
            camera.position.x < (origin?.x || 0),
          ][i] === false;
    }),
  );
  const wallColor =
    room.style === 'garden' ? '#28352f' : room.style === 'library' ? '#302831' : '#352a29';
  return (
    <>
      {lighting && (
        <>
          <color attach="background" args={['#151216']} />
          <ambientLight intensity={1.3} />
          <hemisphereLight args={['#ffe5d0', '#30232d', 1.6]} />
          <pointLight position={[0, 3.3, 0]} intensity={18} distance={22} color="#ffd4ad" />
        </>
      )}
      <mesh position={[0, -0.08, 0]}>
        <boxGeometry args={[room.width + 0.25, 0.16, room.depth + 0.25]} />
        <meshStandardMaterial color="#40312e" roughness={0.78} />
      </mesh>
      {Array.from({ length: Math.ceil(room.width) }, (_, i) => (
        <mesh
          key={i}
          position={[-room.width / 2 + i + 0.5, 0.006, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[0.025, room.depth]} />
          <meshBasicMaterial color="#241c1d" />
        </mesh>
      ))}
      {walls.map((wall, i) => (
        <group
          key={i}
          ref={(node) => {
            wallGroups.current[i] = node;
          }}
          position={[wall.x, 0, wall.z]}
          rotation={[0, wall.yaw, 0]}
        >
          {wall.segments.map((segment, index) => (
            <group key={index} position={[segment.x, 0, 0]}>
              <mesh position={[0, doorwayHeight / 2, 0]}>
                <boxGeometry args={[segment.width, doorwayHeight, 0.22]} />
                <meshStandardMaterial color={wallColor} roughness={0.9} />
              </mesh>
              <mesh position={[0, 0.12, 0.14]}>
                <boxGeometry args={[segment.width, 0.18, 0.07]} />
                <meshStandardMaterial color="#8f6e60" metalness={0.3} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, (roomHeight + doorwayHeight) / 2, 0]}>
            <boxGeometry args={[wall.length + 0.15, roomHeight - doorwayHeight, 0.22]} />
            <meshStandardMaterial color={wallColor} />
          </mesh>
          <mesh position={[0, roomHeight - 0.15, 0.1]}>
            <boxGeometry args={[wall.length, 0.1, 0.14]} />
            <meshStandardMaterial color="#b58a73" metalness={0.35} />
          </mesh>
        </group>
      ))}
      {walking && (
        <mesh position={[0, roomHeight, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[room.width, room.depth]} />
          <meshStandardMaterial color="#292329" />
        </mesh>
      )}
    </>
  );
}

/** The opening, frame, leaf and label are one functional doorway. */
export function PalaceDoor({
  door,
  active,
  enter,
  portal,
  showLabel = true,
  backdrop = true,
}: {
  door: RoomPortal;
  active: boolean;
  enter: () => void;
  portal?: { current: HTMLElement };
  showLabel?: boolean;
  backdrop?: boolean;
}) {
  const leaf = useRef<Group>(null);
  const { invalidate } = useThree();
  useFrame((_, delta) => {
    if (!leaf.current) return;
    const target = active ? -1.35 : 0,
      difference = target - leaf.current.rotation.y;
    if (Math.abs(difference) > 0.005) {
      leaf.current.rotation.y += difference * Math.min(1, delta * 14);
      invalidate();
    }
  });
  return (
    <group position={[door.x, 0, door.z]} rotation={[0, door.yaw, 0]}>
      {backdrop && (
        <mesh position={[0, 1.4, -0.08]}>
          <planeGeometry args={[doorwayWidth, doorwayHeight]} />
          <meshBasicMaterial color="#101017" />
        </mesh>
      )}
      {[-1, 1].map((sign) => (
        <mesh key={sign} position={[sign * (doorwayWidth / 2 + 0.05), doorwayHeight / 2, 0.12]}>
          <boxGeometry args={[0.13, doorwayHeight + 0.12, 0.28]} />
          <meshStandardMaterial color="#c49a80" metalness={0.45} roughness={0.5} />
        </mesh>
      ))}
      <mesh position={[0, doorwayHeight + 0.05, 0.12]}>
        <boxGeometry args={[doorwayWidth + 0.24, 0.14, 0.28]} />
        <meshStandardMaterial color="#c49a80" metalness={0.4} />
      </mesh>
      <group ref={leaf} position={[-doorwayWidth / 2, 0, 0.05]}>
        <group
          position={[doorwayWidth / 2, 0, 0]}
          onClick={(event) => {
            event.stopPropagation();
            enter();
          }}
        >
          <mesh position={[0, doorwayHeight / 2, 0]}>
            <boxGeometry args={[doorwayWidth - 0.08, doorwayHeight - 0.06, 0.12]} />
            <meshStandardMaterial
              color={active ? '#865c49' : '#684a40'}
              roughness={0.65}
              metalness={0.12}
            />
          </mesh>
          {[0.7, 1.85].map((y) => (
            <mesh key={y} position={[0, y, 0.075]}>
              <boxGeometry args={[doorwayWidth - 0.4, 0.75, 0.035]} />
              <meshStandardMaterial color="#463338" roughness={0.8} />
            </mesh>
          ))}
          {door.imageUrl && (
            <PalaceImage
              url={door.imageUrl}
              onSelect={enter}
              position={[0, 1.85, 0.1]}
              maxWidth={1.15}
              maxHeight={0.72}
            />
          )}
          <mesh position={[0.55, 1.25, 0.16]}>
            <sphereGeometry args={[0.065, 12, 12]} />
            <meshStandardMaterial color="#efcda3" metalness={0.8} roughness={0.25} />
          </mesh>
        </group>
      </group>
      {showLabel && (
        <Html portal={portal} center position={[0, 1.9, 0.26]} occlude>
          <button
            className="palace-page-card palace-portal-label"
            onClick={enter}
            aria-label={'Enter ' + door.title}
            disabled={active}
          >
            <strong>{door.title}</strong>
            <small>{door.note.slice(0, 70)}</small>
            <span>{active ? 'Opening…' : 'Enter →'}</span>
          </button>
        </Html>
      )}
    </group>
  );
}
