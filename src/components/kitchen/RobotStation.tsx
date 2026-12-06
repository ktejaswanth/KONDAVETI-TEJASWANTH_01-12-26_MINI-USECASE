"use client";

import * as React from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import type { TourGesture } from "@/lib/tour-steps";

interface RobotStationProps {
  stationPosition?: [number, number, number];
  robotTargetPosition?: [number, number, number];
  tourActive: boolean;
  tourGesture?: TourGesture;
  speechText?: string;
  hidePlatformOverlay?: boolean;
  reducedMotion?: boolean;
  onOpenAssistant: () => void;
  onStartTour?: () => void;
}

export function RobotStation({
  stationPosition = [4.1, 0, 2.0],
  robotTargetPosition,
  tourActive,
  tourGesture = "idle",
  speechText = "Hello Chef! How can I help you today?",
  hidePlatformOverlay = false,
  reducedMotion = false,
  onOpenAssistant,
}: RobotStationProps) {
  const robotGroupRef = React.useRef<THREE.Group>(null);
  const headGroupRef = React.useRef<THREE.Group>(null);
  const rightArmRef = React.useRef<THREE.Group>(null);
  const leftArmRef = React.useRef<THREE.Group>(null);
  const leftEyeRef = React.useRef<THREE.Mesh>(null);
  const rightEyeRef = React.useRef<THREE.Mesh>(null);
  const holoRingRef = React.useRef<THREE.Mesh>(null);

  const [hovered, setHovered] = React.useState(false);

  React.useEffect(() => {
    if (hovered) {
      document.body.style.cursor = "pointer";
    }
    return () => {
      document.body.style.cursor = "auto";
    };
  }, [hovered]);

  const targetVec = React.useMemo(
    () =>
      new THREE.Vector3(
        ...(robotTargetPosition || [
          stationPosition[0],
          stationPosition[1] + 0.45,
          stationPosition[2],
        ])
      ),
    [robotTargetPosition, stationPosition]
  );

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();

    if (holoRingRef.current) {
      holoRingRef.current.rotation.z = t * 0.35;
    }

    if (!robotGroupRef.current) return;

    // Smooth walk/hover to target position (or snap if reducedMotion)
    if (reducedMotion) {
      robotGroupRef.current.position.copy(targetVec);
    } else {
      robotGroupRef.current.position.lerp(targetVec, Math.min(1, delta * 3.2));
      // Gentle idle hover bob
      robotGroupRef.current.position.y += Math.sin(t * 2.4) * 0.0028;
    }

    // Orient robot toward camera / kitchen center subtly
    const lookTargetY = tourActive ? -0.45 : -0.55;
    robotGroupRef.current.rotation.y = THREE.MathUtils.lerp(
      robotGroupRef.current.rotation.y,
      lookTargetY + (hovered ? 0.12 : 0),
      Math.min(1, delta * 4)
    );

    // Head tilt & nod
    if (headGroupRef.current) {
      if (tourGesture === "nod" && !reducedMotion) {
        headGroupRef.current.rotation.x = Math.sin(t * 5.0) * 0.14;
        headGroupRef.current.rotation.z = 0;
      } else if (!reducedMotion) {
        headGroupRef.current.rotation.x = Math.sin(t * 1.1) * 0.04;
        headGroupRef.current.rotation.z = Math.sin(t * 0.9) * 0.06;
      }
    }

    // Friendly blinking every ~4 seconds
    const blinkCycle = t % 4.2;
    const eyeScaleY = blinkCycle > 4.05 ? 0.15 : 1.0;
    if (leftEyeRef.current && rightEyeRef.current) {
      leftEyeRef.current.scale.y = eyeScaleY;
      rightEyeRef.current.scale.y = eyeScaleY;
    }

    // Arm gestures (idle occasional wave, or tour wave/point)
    if (rightArmRef.current && leftArmRef.current && !reducedMotion) {
      const periodicWave = Math.sin(t * 0.7) > 0.75;
      if (tourGesture === "wave" || periodicWave || hovered) {
        rightArmRef.current.rotation.z = 1.9 + Math.sin(t * 7.5) * 0.35;
        rightArmRef.current.rotation.x = -0.2;
        leftArmRef.current.rotation.z = -0.25;
      } else if (tourGesture === "point") {
        leftArmRef.current.rotation.z = -1.25;
        leftArmRef.current.rotation.x = -0.6;
        rightArmRef.current.rotation.z = 0.25;
      } else {
        rightArmRef.current.rotation.z = 0.22 + Math.sin(t * 1.8) * 0.06;
        rightArmRef.current.rotation.x = 0;
        leftArmRef.current.rotation.z = -0.22 - Math.sin(t * 1.8) * 0.06;
        leftArmRef.current.rotation.x = 0;
      }
    }
  });

  return (
    <group>
      {/* Circular Smart Platform & Overhead Ring Light */}
      <group position={stationPosition}>
        {/* Floor outer glow ring */}
        <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.18, 1.32, 64]} />
          <meshBasicMaterial color="#2ecc71" transparent opacity={0.75} side={THREE.DoubleSide} />
        </mesh>

        {/* Smart podium cylinder */}
        <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.08, 1.15, 0.44, 48]} />
          <meshStandardMaterial color="#161f1b" metalness={0.65} roughness={0.3} />
        </mesh>

        {/* Podium top stainless pad */}
        <mesh position={[0, 0.45, 0]} receiveShadow>
          <cylinderGeometry args={[0.96, 1.0, 0.05, 48]} />
          <meshStandardMaterial color="#2b3832" metalness={0.8} roughness={0.22} />
        </mesh>

        {/* Neon green podium rim */}
        <mesh position={[0, 0.44, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.05, 0.025, 16, 64]} />
          <meshBasicMaterial color="#2ecc71" />
        </mesh>

        {/* Translucent Hologram Cylinder */}
        <mesh position={[0, 1.45, 0]}>
          <cylinderGeometry args={[0.98, 0.98, 2.0, 40, 1, true]} />
          <meshBasicMaterial
            color="#2ecc71"
            transparent
            opacity={0.055}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>

        {/* Overhead Ring Light Housing */}
        <group position={[0, 2.75, 0]}>
          <mesh>
            <cylinderGeometry args={[1.25, 1.25, 0.22, 48]} />
            <meshStandardMaterial color="#1b2420" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh ref={holoRingRef} position={[0, -0.12, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[1.08, 0.035, 16, 64]} />
            <meshBasicMaterial color="#fde68a" />
          </mesh>
          <mesh position={[0, -0.12, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.62, 0.022, 16, 48]} />
            <meshBasicMaterial color="#2ecc71" />
          </mesh>
          <pointLight position={[0, -0.4, 0]} color="#d1fae5" intensity={2.2} distance={5} />
        </group>

        {/* Platform Button: AI Assistant > */}
        {!hidePlatformOverlay && !tourActive && (
          <Html position={[0, 0.22, 1.15]} center distanceFactor={8} zIndexRange={[25, 0]}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenAssistant();
              }}
              className="flex items-center gap-2 rounded-full border border-[#2ecc71]/70 bg-[#08150f]/92 px-3.5 py-1.5 text-xs font-semibold text-white shadow-[0_0_24px_rgba(46,204,113,0.4)] backdrop-blur-md transition-all hover:scale-105 hover:border-[#4ade80] hover:bg-[#0e2419] cursor-pointer whitespace-nowrap"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#2ecc71]/25 text-[#2ecc71]">
                ✦
              </span>
              <span>AI Assistant</span>
              <span className="text-[#2ecc71]">›</span>
            </button>
          </Html>
        )}
      </group>

      {/* Friendly 3D Chef-Hat Robot (independently movable during tour) */}
      <group
        ref={robotGroupRef}
        position={[stationPosition[0], stationPosition[1] + 0.45, stationPosition[2]]}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered(false);
        }}
        onClick={(e) => {
          e.stopPropagation();
          onOpenAssistant();
        }}
      >
        {/* Base hover shadow pad */}
        <mesh position={[0, 0.14, 0]} castShadow>
          <cylinderGeometry args={[0.26, 0.34, 0.18, 32]} />
          <meshStandardMaterial color="#d1d5db" metalness={0.35} roughness={0.3} />
        </mesh>

        {/* Torso */}
        <mesh position={[0, 0.48, 0]} castShadow>
          <capsuleGeometry args={[0.27, 0.24, 16, 24]} />
          <meshStandardMaterial color="#f8fafc" metalness={0.18} roughness={0.22} />
        </mesh>

        {/* Chest TrayTrack emblem */}
        <mesh position={[0, 0.48, 0.265]}>
          <circleGeometry args={[0.085, 24]} />
          <meshBasicMaterial color="#2ecc71" />
        </mesh>
        <mesh position={[0, 0.48, 0.268]}>
          <ringGeometry args={[0.095, 0.115, 24]} />
          <meshBasicMaterial color="#0f172a" />
        </mesh>

        {/* Left & Right Arms */}
        <group ref={leftArmRef} position={[-0.33, 0.56, 0]}>
          <mesh position={[0, -0.14, 0]} castShadow>
            <capsuleGeometry args={[0.065, 0.2, 8, 16]} />
            <meshStandardMaterial color="#f1f5f9" metalness={0.2} roughness={0.25} />
          </mesh>
          <mesh position={[0, -0.28, 0]}>
            <sphereGeometry args={[0.072, 16, 16]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.3} roughness={0.3} />
          </mesh>
        </group>

        <group ref={rightArmRef} position={[0.33, 0.56, 0]}>
          <mesh position={[0, -0.14, 0]} castShadow>
            <capsuleGeometry args={[0.065, 0.2, 8, 16]} />
            <meshStandardMaterial color="#f1f5f9" metalness={0.2} roughness={0.25} />
          </mesh>
          <mesh position={[0, -0.28, 0]}>
            <sphereGeometry args={[0.072, 16, 16]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.3} roughness={0.3} />
          </mesh>
        </group>

        {/* Head Group */}
        <group ref={headGroupRef} position={[0, 0.96, 0]}>
          {/* White rounded head */}
          <mesh castShadow>
            <boxGeometry args={[0.62, 0.44, 0.48]} />
            <meshStandardMaterial color="#f8fafc" metalness={0.18} roughness={0.2} />
          </mesh>
          {/* Side ear pods */}
          <mesh position={[-0.33, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.1, 0.1, 0.07, 20]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.6} roughness={0.25} />
          </mesh>
          <mesh position={[0.33, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.1, 0.1, 0.07, 20]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.6} roughness={0.25} />
          </mesh>

          {/* Dark glossy visor */}
          <mesh position={[0, 0, 0.245]}>
            <planeGeometry args={[0.5, 0.32]} />
            <meshStandardMaterial color="#050b08" metalness={0.85} roughness={0.1} />
          </mesh>

          {/* Glowing green smiling eyes */}
          <mesh ref={leftEyeRef} position={[-0.12, 0.03, 0.252]}>
            <capsuleGeometry args={[0.032, 0.03, 6, 12]} />
            <meshBasicMaterial color="#2ecc71" />
          </mesh>
          <mesh ref={rightEyeRef} position={[0.12, 0.03, 0.252]}>
            <capsuleGeometry args={[0.032, 0.03, 6, 12]} />
            <meshBasicMaterial color="#2ecc71" />
          </mesh>

          {/* Green smile arc */}
          <mesh position={[0, -0.055, 0.252]} rotation={[0, 0, Math.PI]}>
            <torusGeometry args={[0.065, 0.012, 8, 24, Math.PI]} />
            <meshBasicMaterial color="#2ecc71" />
          </mesh>

          {/* Chef Hat (Toque) */}
          <group position={[0, 0.24, 0]}>
            <mesh position={[0, 0.08, 0]}>
              <cylinderGeometry args={[0.24, 0.22, 0.16, 24]} />
              <meshStandardMaterial color="#ffffff" roughness={0.45} />
            </mesh>
            <mesh position={[0, 0.22, 0]}>
              <sphereGeometry args={[0.26, 24, 16]} />
              <meshStandardMaterial color="#ffffff" roughness={0.5} />
            </mesh>
            <mesh position={[-0.11, 0.23, 0.06]}>
              <sphereGeometry args={[0.16, 16, 16]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.5} />
            </mesh>
            <mesh position={[0.11, 0.23, -0.04]}>
              <sphereGeometry args={[0.16, 16, 16]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.5} />
            </mesh>
          </group>
        </group>

        {/* Floating Speech Bubble */}
        {!hidePlatformOverlay && !tourActive && (
          <Html position={[0, 1.85, 0]} center distanceFactor={8.5} zIndexRange={[20, 0]}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenAssistant();
              }}
              className="max-w-[205px] rounded-2xl border border-[#2ecc71]/45 bg-[#0a1812]/90 px-3.5 py-2 text-center text-[11px] font-medium leading-snug text-white shadow-[0_8px_28px_rgba(0,0,0,0.5)] backdrop-blur-md hover:border-[#2ecc71] transition-colors cursor-pointer"
            >
              {speechText}
            </button>
          </Html>
        )}
      </group>
    </group>
  );
}
