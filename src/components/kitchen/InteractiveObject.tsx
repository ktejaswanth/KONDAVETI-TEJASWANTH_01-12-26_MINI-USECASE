"use client";

import * as React from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";

export interface InteractiveObjectProps {
  id: string;
  label: string;
  sublabel: string;
  position: [number, number, number];
  ringPosition?: [number, number, number];
  ringRadius?: number;
  isHighlighted?: boolean;
  dimmed?: boolean;
  alwaysShowBadge?: boolean;
  onSelect: (id: string, focusPoint: [number, number, number]) => void;
  focusPoint: [number, number, number];
  labelOffset?: [number, number, number];
  children: React.ReactNode;
}

export function InteractiveObject({
  id,
  label,
  sublabel,
  position,
  ringPosition = [0, 0.02, 0],
  ringRadius = 1.05,
  isHighlighted = false,
  dimmed = false,
  alwaysShowBadge = false,
  onSelect,
  focusPoint,
  labelOffset = [0, 1.9, 0],
  children,
}: InteractiveObjectProps) {
  const [hovered, setHovered] = React.useState(false);
  const ringRef = React.useRef<THREE.Mesh>(null);

  React.useEffect(() => {
    if (hovered) {
      document.body.style.cursor = "pointer";
    }
    return () => {
      document.body.style.cursor = "auto";
    };
  }, [hovered]);

  useFrame(({ clock }) => {
    if (!ringRef.current) return;
    const mat = ringRef.current.material as THREE.MeshBasicMaterial;
    const active = hovered || isHighlighted;
    const pulse = 0.55 + Math.sin(clock.getElapsedTime() * 3.2) * 0.25;
    mat.opacity = active ? 0.92 : alwaysShowBadge ? pulse * 0.65 : 0.0;
    const scale = active ? 1.04 + Math.sin(clock.getElapsedTime() * 4) * 0.03 : 1;
    ringRef.current.scale.set(scale, scale, 1);
  });

  const showLabel = hovered || isHighlighted || alwaysShowBadge;

  return (
    <group
      position={position}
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
        onSelect(id, focusPoint);
      }}
    >
      <group scale={dimmed && !isHighlighted ? 0.995 : 1}>{children}</group>

      {/* Subtle glowing floor ring on hover / highlight / prep station */}
      <mesh
        ref={ringRef}
        position={ringPosition}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[ringRadius * 0.84, ringRadius, 48]} />
        <meshBasicMaterial
          color={isHighlighted ? "#4ade80" : "#2ecc71"}
          transparent
          opacity={0}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Soft hover point light accent */}
      {(hovered || isHighlighted) && (
        <pointLight
          position={[labelOffset[0], Math.max(1.0, labelOffset[1] - 0.3), labelOffset[2]]}
          color="#2ecc71"
          intensity={1.6}
          distance={3.8}
        />
      )}

      {/* Compact contextual floating label only when hovered, highlighted, or primary station */}
      {showLabel && (
        <Html
          position={labelOffset}
          center
          distanceFactor={8.5}
          zIndexRange={[20, 0]}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(id, focusPoint);
            }}
            className={`group flex items-center gap-2 rounded-xl border px-3 py-1.5 text-left backdrop-blur-md transition-all cursor-pointer whitespace-nowrap shadow-xl ${
              isHighlighted || hovered
                ? "border-[#2ecc71]/80 bg-[#0b1812]/95 shadow-[0_0_24px_rgba(46,204,113,0.35)]"
                : "border-white/15 bg-[#0b1510]/85 hover:border-[#2ecc71]/60"
            }`}
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#2ecc71]/20 text-[#2ecc71] text-[11px] font-bold">
              ●
            </span>
            <span>
              <span className="block text-[11px] font-semibold text-white leading-tight">
                {label}
              </span>
              <span className="block text-[10px] text-slate-300 leading-tight">
                {sublabel}
              </span>
            </span>
          </button>
        </Html>
      )}
    </group>
  );
}
