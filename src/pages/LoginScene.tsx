// The login illustration: the dashboard's own four bars (opening, sanctioned, spent, balance) in 3D.
// Loaded lazily so three.js never slows the app itself.
import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const BARS = [
  { x: -1.65, h: 0.85, color: '#FFFFFF' },
  { x: -0.55, h: 3.1, color: '#9B8FF2' },
  { x: 0.55, h: 2.2, color: '#FF7A59' },
  { x: 1.65, h: 1.35, color: '#5B4BE6' },
];
const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function Bar({ x, h, color, delay }: { x: number; h: number; color: string; delay: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const geo = useMemo(() => new RoundedBoxGeometry(0.82, 1, 0.82, 6, 0.16), []);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const t = still ? 1 : Math.min(1, Math.max(0, (clock.elapsedTime - delay) / 1.1));
    const grow = 1 - Math.pow(1 - t, 3);
    const breathe = still ? 0 : Math.sin(clock.elapsedTime * 0.9 + x) * 0.035;
    const height = Math.max(0.02, h * grow + breathe);
    m.scale.y = height;
    m.position.y = height / 2;
  });
  return (
    <mesh ref={ref} geometry={geo} position={[x, 0, 0]} castShadow>
      <meshStandardMaterial color={color} roughness={0.42} metalness={0.04} />
    </mesh>
  );
}

function Coin({ radius, speed, y, phase }: { radius: number; speed: number; y: number; phase: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const a = (still ? 0 : clock.elapsedTime * speed) + phase;
    m.position.set(Math.cos(a) * radius, y + Math.sin(a * 1.7) * 0.18, Math.sin(a) * radius);
    m.rotation.set(Math.PI / 2 + Math.sin(a) * 0.5, a * 1.4, 0);
  });
  return (
    <mesh ref={ref} castShadow>
      <cylinderGeometry args={[0.3, 0.3, 0.075, 40]} />
      <meshStandardMaterial color="#FFD25E" roughness={0.3} metalness={0.25} />
    </mesh>
  );
}

function Stage() {
  const group = useRef<THREE.Group>(null);
  const base = useMemo(() => new RoundedBoxGeometry(5.4, 0.3, 2.3, 6, 0.14), []);
  useFrame(({ pointer }) => {
    const g = group.current;
    if (!g || still) return;
    g.rotation.y += (-0.5 + pointer.x * 0.22 - g.rotation.y) * 0.05;
    g.rotation.x += (pointer.y * -0.06 - g.rotation.x) * 0.05;
  });
  return (
    <group ref={group} rotation={[0, -0.5, 0]} position={[0, -1.35, 0]}>
      <mesh geometry={base} position={[0, -0.15, 0]} receiveShadow>
        <meshStandardMaterial color="#FFFFFF" roughness={0.6} />
      </mesh>
      {BARS.map((b, i) => <Bar key={b.x} {...b} delay={0.25 + i * 0.16} />)}
      <Coin radius={3.1} speed={0.32} y={2.5} phase={0.4} />
      <Coin radius={2.7} speed={-0.24} y={1.5} phase={2.6} />
      <Coin radius={3.4} speed={0.2} y={3.2} phase={4.4} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.31, 0]} receiveShadow>
        <circleGeometry args={[4.4, 48]} />
        <shadowMaterial opacity={0.12} />
      </mesh>
    </group>
  );
}

export default function LoginScene() {
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ position: [0, 1.5, 9.2], fov: 34 }} gl={{ antialias: true, alpha: true }} aria-hidden>
      <ambientLight intensity={1.5} />
      <directionalLight position={[4, 8, 6]} intensity={1.7} castShadow shadow-mapSize={[1024, 1024]} />
      <directionalLight position={[-6, 3, 2]} intensity={0.5} color="#C8C2FF" />
      <Stage />
    </Canvas>
  );
}
