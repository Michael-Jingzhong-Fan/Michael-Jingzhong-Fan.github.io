'use client';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { TextureLoader, SRGBColorSpace, Vector3, type Texture, type Group } from 'three';
import type { Memory } from '@/lib/contracts';
function Photo({ memory, inspect }: { memory: Memory; inspect: (m: Memory) => void }) {
  const [texture, setTexture] = useState<Texture | null>(null);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let cancelled = false;
    const image = new TextureLoader().load(
      `${memory.imageUrl}?thumb=true`,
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
  }, [memory.imageUrl, invalidate]);
  const image = texture?.image as HTMLImageElement | undefined;
  const ratio = image?.height ? image.width / image.height : 1.3;
  const size: [number, number] = ratio >= 1 ? [1.3, 1.3 / ratio] : [1.3 * ratio, 1.3];
  return (
    <mesh
      position={[0, 0.5, 0]}
      onClick={(event) => {
        event.stopPropagation();
        inspect(memory);
      }}
    >
      <planeGeometry args={size} />
      <meshBasicMaterial map={texture} color={texture ? 'white' : '#84614f'} side={2} />
    </mesh>
  );
}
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
}: {
  memories: Memory[];
  room: number;
  animate: boolean;
  inspect: (m: Memory) => void;
}) {
  const orb = useRef<Group>(null);
  useFrame((_, delta) => {
    if (animate && orb.current) orb.current.rotation.y += Math.min(delta, 0.05) * 0.3;
  });
  return (
    <>
      <ambientLight intensity={1.5} />
      <directionalLight position={[4, 8, 5]} intensity={3} color="#f4d0b5" />
      <mesh position={[0, -0.1, 0]}>
        <cylinderGeometry args={[5, 5, 0.18, 64]} />
        <meshStandardMaterial
          color={room === 2 ? '#38392d' : '#342724'}
          metalness={0.3}
          roughness={0.7}
        />
      </mesh>
      <group ref={orb} position={[0, 1.7, 0]}>
        <mesh>
          <sphereGeometry args={[0.65, 36, 36]} />
          <meshStandardMaterial color="#c18e70" metalness={0.75} roughness={0.25} />
        </mesh>
        <mesh rotation={[Math.PI / 2.7, 0.2, 0]}>
          <torusGeometry args={[1, 0.018, 12, 80]} />
          <meshStandardMaterial color="#d8b09b" metalness={0.6} />
        </mesh>
      </group>
      <mesh position={[0, 2, -1.8]} rotation={[0, 0, 0]}>
        <torusGeometry args={[2, 0.12, 16, 64, Math.PI]} />
        <meshStandardMaterial color="#91684f" metalness={0.4} />
      </mesh>
      {[-2, 2].map((x) => (
        <mesh key={x} position={[x, 1, -1.8]}>
          <cylinderGeometry args={[0.12, 0.18, 2, 20]} />
          <meshStandardMaterial color="#775542" />
        </mesh>
      ))}
      {memories.map((m, i) => {
        const angle = (i / Math.max(1, memories.length)) * Math.PI * 2;
        const x = Math.sin(angle) * 3.3,
          z = Math.cos(angle) * 3.3;
        return (
          <group key={m.id} position={[x, 0.9, z]} rotation={[0, angle, 0]}>
            <mesh position={[0, -0.4, 0]}>
              <cylinderGeometry args={[0.2, 0.28, 1, 18]} />
              <meshStandardMaterial color="#5a4035" />
            </mesh>
            {m.imageUrl ? (
              <Photo key={m.imageUrl} memory={m} inspect={inspect} />
            ) : (
              <mesh
                position={[0, 0.5, 0]}
                onClick={(e) => {
                  e.stopPropagation();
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
      <OrbitControls
        makeDefault
        target={[0, 1, 0]}
        minDistance={5}
        maxDistance={15}
        minPolarAngle={0.2}
        maxPolarAngle={Math.PI / 2.05}
      />
    </>
  );
}
class Boundary extends Component<{ children: ReactNode }, { error: boolean }> {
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
export default function Scene(props: {
  reset: number;
  memories: Memory[];
  room: number;
  animate: boolean;
  inspect: (m: Memory) => void;
}) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  return (
    <Boundary>
      <Canvas
        aria-label="Interactive memory palace"
        tabIndex={0}
        camera={{ position: [7, 5, 8], fov: 45 }}
        dpr={[1, 1.5]}
        frameloop={props.animate && visible ? 'always' : 'demand'}
        gl={{ antialias: true, alpha: true }}
      >
        <CameraKeys reset={props.reset} />
        <World {...props} animate={props.animate && visible} />
      </Canvas>
    </Boundary>
  );
}
