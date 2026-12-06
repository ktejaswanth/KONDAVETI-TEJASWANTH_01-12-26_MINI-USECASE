"use client";

import * as React from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Html, Lightformer, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { TourStepConfig } from "@/lib/tour-steps";
import { InteractiveObject } from "./InteractiveObject";
import { RobotStation } from "./RobotStation";

/** Real numbers from the signed-in restaurant, painted onto the 3D kitchen. */
export interface KitchenLiveData {
  wasteTrend: number[];
  wasteKgLabel: string;
  wasteCostLabel: string;
  mealsLabel: string;
  inventoryHealthPct: number | null;
  pendingDecisions: number;
}

export interface KitchenStationClick {
  objectId: string;
  route: string;
}

const STATION_ROUTE_MAP: Record<string, string> = {
  refrigerator: "/inventory",
  shelves: "/ingredients",
  prep_island: "/preparation-planner",
  return_counter: "/waste",
  waste_bins: "/waste?view=categories",
  analytics_screen: "/dashboard",
};

const DEFAULT_CAMERA_POS = new THREE.Vector3(0.2, 2.95, 7.35);
const DEFAULT_TARGET = new THREE.Vector3(0.15, 1.2, -0.7);

function CameraRig({
  zoomTarget,
  tourStep,
  tourActive,
  reducedMotion,
}: {
  zoomTarget: [number, number, number] | null;
  tourStep: TourStepConfig | null;
  tourActive: boolean;
  reducedMotion: boolean;
}) {
  const controlsRef = React.useRef<OrbitControlsImpl | null>(null);
  const { camera } = useThree();

  const desiredTarget = React.useMemo(() => {
    if (zoomTarget) return new THREE.Vector3(...zoomTarget);
    if (tourActive && tourStep) return new THREE.Vector3(...tourStep.focusTarget);
    return DEFAULT_TARGET.clone();
  }, [zoomTarget, tourActive, tourStep]);

  const desiredCamPos = React.useMemo(() => {
    if (zoomTarget) {
      return new THREE.Vector3(
        zoomTarget[0] * 0.55,
        Math.max(1.85, zoomTarget[1] + 0.9),
        zoomTarget[2] + 3.4
      );
    }
    if (tourActive && tourStep) {
      return new THREE.Vector3(
        tourStep.focusTarget[0] * 0.48,
        Math.max(2.2, tourStep.focusTarget[1] + 1.15),
        Math.min(7.3, tourStep.focusTarget[2] + 4.4)
      );
    }
    return DEFAULT_CAMERA_POS.clone();
  }, [zoomTarget, tourActive, tourStep]);

  useFrame((_, delta) => {
    const speed = reducedMotion ? 1 : Math.min(1, delta * 3.4);
    if (zoomTarget || tourActive) {
      camera.position.lerp(desiredCamPos, speed);
    }
    if (controlsRef.current) {
      controlsRef.current.target.lerp(desiredTarget, speed);
      controlsRef.current.update();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan={false}
      enableDamping
      dampingFactor={0.07}
      minPolarAngle={Math.PI / 4.2}
      maxPolarAngle={Math.PI / 2.18}
      minAzimuthAngle={-0.36}
      maxAzimuthAngle={0.4}
      minDistance={4.8}
      maxDistance={9.2}
    />
  );
}

function KitchenArchitecture() {
  const floorTexture = React.useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#181d1a";
    ctx.fillRect(0, 0, 512, 512);

    const step = 64;
    for (let y = 0; y < 512; y += step) {
      for (let x = 0; x < 512; x += step) {
        const shade = ((x / step + y / step) % 2 === 0 ? 28 : 24) + ((x * 7 + y) % 5);
        ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 2})`;
        ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 6);
    return tex;
  }, []);

  const tileTexture = React.useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#3a4440"; // grout
    ctx.fillRect(0, 0, 512, 512);
    const tw = 128;
    const th = 64;
    for (let row = 0; row < 512 / th; row++) {
      const offset = row % 2 === 0 ? 0 : tw / 2;
      for (let x = -tw; x < 512 + tw; x += tw) {
        const v = 52 + ((row * 13 + x) % 7);
        const grad = ctx.createLinearGradient(0, row * th, 0, row * th + th);
        grad.addColorStop(0, `rgb(${v + 10}, ${v + 16}, ${v + 13})`);
        grad.addColorStop(1, `rgb(${v}, ${v + 6}, ${v + 3})`);
        ctx.fillStyle = grad;
        ctx.fillRect(x + offset + 3, row * th + 3, tw - 6, th - 6);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(7, 3);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  return (
    <group>
      {/* Polished tiled floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[20, 16]} />
        <meshStandardMaterial
          map={floorTexture}
          color="#2b332f"
          metalness={0.32}
          roughness={0.28}
        />
      </mesh>

      {/* Back wall with glazed subway-tile backsplash */}
      <mesh position={[0, 2.5, -4.0]} receiveShadow>
        <boxGeometry args={[18, 5.2, 0.25]} />
        <meshStandardMaterial map={tileTexture} color="#c9d3ce" roughness={0.38} metalness={0.05} />
      </mesh>

      {/* Left wall */}
      <mesh position={[-6.4, 2.5, 0]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
        <boxGeometry args={[12, 5.2, 0.25]} />
        <meshStandardMaterial color="#101512" roughness={0.78} metalness={0.15} />
      </mesh>

      {/* Commercial Stainless Steel Extractor Hood */}
      <group position={[0.2, 3.35, -3.2]}>
        <mesh castShadow>
          <boxGeometry args={[3.9, 0.72, 1.35]} />
          <meshStandardMaterial color="#64748b" metalness={0.82} roughness={0.24} />
        </mesh>
        <mesh position={[0, 0.75, -0.15]}>
          <boxGeometry args={[1.4, 1.1, 0.65]} />
          <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.28} />
        </mesh>
        {/* Warm under-hood light strip */}
        <mesh position={[0, -0.365, 0.2]}>
          <boxGeometry args={[3.4, 0.03, 0.14]} />
          <meshBasicMaterial color="#fde68a" />
        </mesh>
        <pointLight position={[0, -0.6, 0.35]} color="#f59e0b" intensity={2.2} distance={5.5} />
      </group>

      {/* Back Stove / Range Line with Pots & Pans */}
      <group position={[0.2, 0, -3.35]}>
        <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
          <boxGeometry args={[3.8, 0.9, 0.95]} />
          <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.28} />
        </mesh>
        {/* Pots & Pans */}
        <mesh position={[-0.9, 0.98, 0]} castShadow>
          <cylinderGeometry args={[0.2, 0.18, 0.18, 24]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.18} />
        </mesh>
        <mesh position={[-0.25, 1.02, -0.08]} castShadow>
          <cylinderGeometry args={[0.24, 0.22, 0.26, 24]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.2} />
        </mesh>
        <mesh position={[0.55, 0.95, 0.08]} castShadow>
          <cylinderGeometry args={[0.22, 0.19, 0.1, 24]} />
          <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.25} />
        </mesh>
      </group>

      {/* 3 Warm Pendant Lamps */}
      {[-1.9, 0.3, 2.5].map((x, idx) => (
        <group key={x} position={[x, 3.65, -0.15 + idx * 0.15]}>
          <mesh position={[0, 0.55, 0]}>
            <cylinderGeometry args={[0.015, 0.015, 1.1, 8]} />
            <meshStandardMaterial color="#1f2937" />
          </mesh>
          <mesh>
            <coneGeometry args={[0.32, 0.28, 24, 1, true]} />
            <meshStandardMaterial
              color="#111827"
              metalness={0.7}
              roughness={0.3}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh position={[0, -0.08, 0]}>
            <sphereGeometry args={[0.09, 16, 16]} />
            <meshBasicMaterial color="#fde68a" />
          </mesh>
          <pointLight
            position={[0, -0.25, 0]}
            color="#f59e0b"
            intensity={idx === 1 ? 3.2 : 2.1}
            distance={6.5}
          />
        </group>
      ))}

      {/* Indoor Potted Plants (Natural Green Accents) */}
      {[
        [-5.35, 0, 1.9],
        [5.3, 0, -1.6],
      ].map(([px, py, pz], idx) => (
        <group key={idx} position={[px, py, pz]}>
          <mesh position={[0, 0.26, 0]} castShadow>
            <cylinderGeometry args={[0.26, 0.2, 0.52, 20]} />
            <meshStandardMaterial color="#1e293b" roughness={0.6} />
          </mesh>
          {[0, 0.8, 1.7, 2.6, 3.5, 4.4, 5.2].map((ang, i) => (
            <mesh
              key={i}
              position={[Math.cos(ang) * 0.14, 0.72 + (i % 3) * 0.12, Math.sin(ang) * 0.14]}
              rotation={[0.35, ang, 0.25]}
            >
              <coneGeometry args={[0.11, 0.48, 8]} />
              <meshStandardMaterial color={i % 2 === 0 ? "#22c55e" : "#15803d"} roughness={0.65} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function RefrigeratorModel() {
  return (
    <group>
      {/* Stainless steel cabinet */}
      <mesh position={[0, 1.25, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.65, 2.5, 0.95]} />
        <meshStandardMaterial color="#475569" metalness={0.82} roughness={0.24} />
      </mesh>
      {/* Illuminated interior chamber */}
      <mesh position={[0, 1.28, 0.42]}>
        <boxGeometry args={[1.42, 2.08, 0.14]} />
        <meshBasicMaterial color="#cbd5e1" />
      </mesh>
      {/* Cool fridge interior light */}
      <pointLight position={[0, 1.6, 0.8]} color="#e0f2fe" intensity={1.4} distance={3.5} />
      {/* Shelves & colorful produce */}
      {[0.65, 1.15, 1.65, 2.05].map((sy, idx) => (
        <group key={sy} position={[0, sy, 0.45]}>
          <mesh>
            <boxGeometry args={[1.38, 0.03, 0.22]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.6} roughness={0.2} />
          </mesh>
          {/* Produce items */}
          <mesh position={[-0.4, 0.1, 0]}>
            <sphereGeometry args={[0.11, 14, 14]} />
            <meshStandardMaterial color={idx % 2 === 0 ? "#22c55e" : "#f97316"} roughness={0.45} />
          </mesh>
          <mesh position={[0.0, 0.1, 0]}>
            <sphereGeometry args={[0.1, 14, 14]} />
            <meshStandardMaterial color={idx % 2 === 0 ? "#ef4444" : "#84cc16"} roughness={0.45} />
          </mesh>
          <mesh position={[0.38, 0.1, 0]}>
            <boxGeometry args={[0.24, 0.18, 0.14]} />
            <meshStandardMaterial color="#16a34a" roughness={0.5} />
          </mesh>
        </group>
      ))}
      {/* Glass doors overlay */}
      <mesh position={[-0.38, 1.28, 0.51]}>
        <boxGeometry args={[0.7, 2.1, 0.03]} />
        <meshStandardMaterial
          color="#bae6fd"
          transparent
          opacity={0.24}
          metalness={0.4}
          roughness={0.08}
        />
      </mesh>
      <mesh position={[0.38, 1.28, 0.51]}>
        <boxGeometry args={[0.7, 2.1, 0.03]} />
        <meshStandardMaterial
          color="#bae6fd"
          transparent
          opacity={0.24}
          metalness={0.4}
          roughness={0.08}
        />
      </mesh>
      {/* Door handles */}
      <mesh position={[-0.08, 1.28, 0.54]}>
        <cylinderGeometry args={[0.018, 0.018, 0.9, 12]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.15} />
      </mesh>
      <mesh position={[0.08, 1.28, 0.54]}>
        <cylinderGeometry args={[0.018, 0.018, 0.9, 12]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.15} />
      </mesh>
      {/* Green under-fridge accent */}
      <mesh position={[0, 0.04, 0.48]}>
        <boxGeometry args={[1.6, 0.03, 0.04]} />
        <meshBasicMaterial color="#2ecc71" />
      </mesh>
    </group>
  );
}

function StorageShelvesModel() {
  return (
    <group>
      {/* Steel uprights */}
      {[-0.85, 0.85].map((sx) =>
        [-0.25, 0.25].map((sz) => (
          <mesh key={`${sx}-${sz}`} position={[sx, 1.2, sz]}>
            <cylinderGeometry args={[0.025, 0.025, 2.4, 12]} />
            <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.22} />
          </mesh>
        ))
      )}
      {/* 4 Shelf tiers with glass ingredient jars */}
      {[0.45, 1.05, 1.65, 2.18].map((y, tier) => (
        <group key={y} position={[0, y, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[1.8, 0.04, 0.55]} />
            <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.28} />
          </mesh>
          {[-0.62, -0.3, 0.02, 0.34, 0.64].map((jx, jIdx) => (
            <group key={jx} position={[jx, 0.16, 0]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.08, 0.08, 0.26, 16]} />
                <meshStandardMaterial
                  color={
                    (tier + jIdx) % 3 === 0
                      ? "#4ade80"
                      : (tier + jIdx) % 3 === 1
                        ? "#fbbf24"
                        : "#e2e8f0"
                  }
                  roughness={0.3}
                  metalness={0.1}
                />
              </mesh>
              <mesh position={[0, 0.14, 0]}>
                <cylinderGeometry args={[0.085, 0.085, 0.04, 16]} />
                <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.2} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}

function PrepIslandModel() {
  return (
    <group>
      {/* Stainless steel island body */}
      <mesh position={[0, 0.48, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.5, 0.92, 1.55]} />
        <meshStandardMaterial color="#64748b" metalness={0.86} roughness={0.22} />
      </mesh>
      {/* Countertop overhang */}
      <mesh position={[0, 0.96, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.68, 0.07, 1.72]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.16} />
      </mesh>
      {/* Lower shelf stacked plates & pots visible on front */}
      <mesh position={[0.9, 0.34, 0.62]}>
        <cylinderGeometry args={[0.2, 0.2, 0.16, 20]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.25} />
      </mesh>
      <mesh position={[0.45, 0.34, 0.62]}>
        <cylinderGeometry args={[0.2, 0.2, 0.16, 20]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.25} />
      </mesh>
      <mesh position={[-0.75, 0.36, 0.62]}>
        <cylinderGeometry args={[0.24, 0.22, 0.22, 20]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.2} />
      </mesh>

      {/* Cutting board & fresh ingredients on counter */}
      <mesh position={[-0.5, 1.01, 0.15]} castShadow>
        <boxGeometry args={[0.72, 0.04, 0.48]} />
        <meshStandardMaterial color="#b45309" roughness={0.55} />
      </mesh>
      <mesh position={[-0.6, 1.08, 0.12]}>
        <sphereGeometry args={[0.08, 12, 12]} />
        <meshStandardMaterial color="#ef4444" roughness={0.4} />
      </mesh>
      <mesh position={[-0.42, 1.07, 0.18]}>
        <sphereGeometry args={[0.085, 12, 12]} />
        <meshStandardMaterial color="#22c55e" roughness={0.45} />
      </mesh>
      <mesh position={[0.55, 1.04, -0.1]}>
        <cylinderGeometry args={[0.24, 0.18, 0.09, 20]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.2} />
      </mesh>

      {/* Green neon base strip matching reference image */}
      <mesh position={[0, 0.03, 0.79]}>
        <boxGeometry args={[3.45, 0.03, 0.03]} />
        <meshBasicMaterial color="#2ecc71" />
      </mesh>
      <mesh position={[-1.76, 0.03, 0]}>
        <boxGeometry args={[0.03, 0.03, 1.54]} />
        <meshBasicMaterial color="#2ecc71" />
      </mesh>
    </group>
  );
}

function ReturnCounterModel() {
  return (
    <group>
      <mesh position={[0, 0.46, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.95, 0.92, 0.85]} />
        <meshStandardMaterial color="#334155" metalness={0.78} roughness={0.28} />
      </mesh>
      <mesh position={[0, 0.95, 0]} castShadow>
        <boxGeometry args={[2.05, 0.06, 0.95]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.2} />
      </mesh>
      {/* Returned service trays */}
      {[-0.45, 0.35].map((tx, i) => (
        <group key={tx} position={[tx, 1.01, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.56, 0.03, 0.38]} />
            <meshStandardMaterial color="#1e293b" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.04, 0]}>
            <cylinderGeometry args={[0.14, 0.11, 0.04, 20]} />
            <meshStandardMaterial color={i === 0 ? "#f8fafc" : "#e2e8f0"} roughness={0.3} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function WasteBinsModel() {
  const bins = [
    { x: -0.46, color: "#15803d", lid: "#2ecc71" },
    { x: 0.0, color: "#92400e", lid: "#f59e0b" },
    { x: 0.46, color: "#1f2937", lid: "#64748b" },
  ];
  return (
    <group>
      {bins.map((b) => (
        <group key={b.x} position={[b.x, 0, 0]}>
          <mesh position={[0, 0.36, 0]} castShadow>
            <boxGeometry args={[0.38, 0.72, 0.42]} />
            <meshStandardMaterial color={b.color} roughness={0.5} metalness={0.2} />
          </mesh>
          <mesh position={[0, 0.74, 0]}>
            <boxGeometry args={[0.41, 0.06, 0.45]} />
            <meshStandardMaterial color={b.lid} roughness={0.35} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function AnalyticsWallScreenModel({ live }: { live?: KitchenLiveData | null }) {
  const series = live && live.wasteTrend.length > 0 ? live.wasteTrend.slice(-7) : [];
  const max = Math.max(0.001, ...series);
  const bars = series.length > 0 ? series : [0.3, 0.5, 0.4, 0.6, 0.35, 0.55, 0.45];
  const barMax = series.length > 0 ? max : 0.6;
  const step = 1.3 / bars.length;

  return (
    <group>
      {/* Monitor bezel */}
      <mesh castShadow>
        <boxGeometry args={[2.1, 1.08, 0.08]} />
        <meshStandardMaterial color="#0f172a" metalness={0.6} roughness={0.3} />
      </mesh>
      {/* Glowing dark screen */}
      <mesh position={[0, 0, 0.045]}>
        <planeGeometry args={[1.94, 0.92]} />
        <meshBasicMaterial color="#071912" toneMapped={false} />
      </mesh>
      {/* Real waste-per-day bars (last 7 days) */}
      {bars.map((v, i) => {
        const h = 0.06 + (v / barMax) * 0.42;
        const isMax = series.length > 0 && v === max;
        return (
          <mesh key={i} position={[-0.88 + step * (i + 0.5), -0.36 + h / 2, 0.05]}>
            <planeGeometry args={[step * 0.62, h]} />
            <meshBasicMaterial color={isMax ? "#f59e0b" : "#2ecc71"} toneMapped={false} opacity={series.length ? 1 : 0.35} transparent />
          </mesh>
        );
      })}
      {/* Live KPI read-out rendered as crisp DOM on the screen surface */}
      <Html transform position={[0.62, 0.02, 0.052]} distanceFactor={1.15} pointerEvents="none" zIndexRange={[5, 0]}>
        <div className="w-[150px] select-none font-sans text-[9px] leading-tight text-emerald-100">
          <div className="mb-1 flex items-center gap-1 text-[8px] font-bold uppercase tracking-wider text-emerald-400">
            <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> Live · 30 days
          </div>
          {live ? (
            <>
              <div className="flex justify-between"><span className="text-slate-400">Waste</span><b>{live.wasteKgLabel}</b></div>
              <div className="flex justify-between"><span className="text-slate-400">Loss</span><b className="text-red-300">{live.wasteCostLabel}</b></div>
              <div className="flex justify-between"><span className="text-slate-400">Meals</span><b>{live.mealsLabel}</b></div>
              {live.inventoryHealthPct !== null && (
                <div className="flex justify-between"><span className="text-slate-400">Stock health</span><b>{live.inventoryHealthPct}%</b></div>
              )}
              {live.pendingDecisions > 0 && (
                <div className="mt-1 rounded bg-amber-400/20 px-1 text-amber-200">{live.pendingDecisions} AI decisions waiting</div>
              )}
            </>
          ) : (
            <div className="text-slate-400">Loading kitchen data…</div>
          )}
        </div>
      </Html>
      <Html transform position={[-0.5, 0.36, 0.052]} distanceFactor={1.15} pointerEvents="none" zIndexRange={[5, 0]}>
        <div className="select-none font-sans text-[8px] font-semibold uppercase tracking-wider text-emerald-300">
          Waste per day (kg)
        </div>
      </Html>
    </group>
  );
}

export function KitchenScene({
  activeHighlightId,
  tourActive,
  activeTourStep,
  reducedMotion,
  onNavigateRoute,
  onOpenAssistant,
  onWebGLError,
  liveData,
}: {
  liveData?: KitchenLiveData | null;
  activeHighlightId?: string | null;
  tourActive: boolean;
  activeTourStep: TourStepConfig | null;
  reducedMotion: boolean;
  onNavigateRoute: (route: string) => void;
  onOpenAssistant: () => void;
  onWebGLError?: () => void;
}) {
  const [zoomTarget, setZoomTarget] = React.useState<[number, number, number] | null>(null);
  const [sceneReady, setSceneReady] = React.useState(false);

  const handleSelectObject = React.useCallback(
    (objectId: string, focusPoint: [number, number, number]) => {
      const route = STATION_ROUTE_MAP[objectId];
      if (!route) return;
      if (reducedMotion) {
        onNavigateRoute(route);
        return;
      }
      setZoomTarget(focusPoint);
      window.setTimeout(() => {
        onNavigateRoute(route);
      }, 420);
    },
    [onNavigateRoute, reducedMotion]
  );

  const highlightId = tourActive && activeTourStep ? activeTourStep.objectId : activeHighlightId;
  const dimmed = Boolean(tourActive);

  return (
    <div className="relative h-full w-full">
      {!sceneReady && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#090d0b] text-slate-300">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-[#2ecc71]/25 border-t-[#2ecc71]" />
          <p className="mt-3 text-xs font-medium tracking-wide text-slate-400">
            Initializing 3D Smart Kitchen...
          </p>
        </div>
      )}

      <Canvas
        shadows
        dpr={[1, 1.75]}
        camera={{ position: [0.2, 2.95, 7.35], fov: 45, near: 0.1, far: 45 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.05;
          gl.outputColorSpace = THREE.SRGBColorSpace;
          setSceneReady(true);
        }}
        onError={() => onWebGLError?.()}
      >
        <color attach="background" args={["#080c0a"]} />
        <fog attach="fog" args={["#080c0a", 10, 22]} />

        <ambientLight intensity={tourActive ? 0.38 : 0.62} />
        <hemisphereLight args={["#d1fae5", "#1c1917", tourActive ? 0.45 : 0.72]} />
        <directionalLight
          position={[4, 7, 5]}
          intensity={tourActive ? 0.7 : 1.15}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-bias={-0.0004}
          shadow-normalBias={0.02}
          shadow-camera-left={-9}
          shadow-camera-right={9}
          shadow-camera-top={7}
          shadow-camera-bottom={-7}
          color="#fffbeb"
        />

        {/* Procedural studio environment: realistic stainless-steel reflections, no network HDRI needed */}
        <Environment resolution={256} frames={1} environmentIntensity={tourActive ? 0.35 : 0.55}>
          <Lightformer form="rect" intensity={3} color="#fff7e6" position={[0, 5, -1]} rotation-x={Math.PI / 2} scale={[12, 3, 1]} />
          <Lightformer form="rect" intensity={1.2} color="#e0f2fe" position={[-6, 2, 0]} rotation-y={Math.PI / 2} scale={[8, 3, 1]} />
          <Lightformer form="rect" intensity={1.2} color="#fde68a" position={[6, 2, 0]} rotation-y={-Math.PI / 2} scale={[8, 3, 1]} />
          <Lightformer form="ring" intensity={2} color="#2ecc71" position={[4, 1.5, 4]} scale={1.5} />
        </Environment>

        {/* Soft contact shadows ground every object to the floor */}
        <ContactShadows position={[0, 0.005, 0]} scale={22} resolution={1024} far={3.5} blur={2.2} opacity={0.6} color="#000000" />

        <CameraRig
          zoomTarget={zoomTarget}
          tourStep={activeTourStep}
          tourActive={tourActive}
          reducedMotion={reducedMotion}
        />

        <KitchenArchitecture />

        {/* 1. Refrigerator -> Inventory */}
        <InteractiveObject
          id="refrigerator"
          label="Cold Storage Fridge"
          sublabel="Inventory & Expiry Risk"
          position={[-4.55, 0, -0.55]}
          focusPoint={[-4.4, 1.35, -0.4]}
          ringRadius={1.25}
          labelOffset={[0, 2.75, 0.4]}
          isHighlighted={highlightId === "refrigerator"}
          dimmed={dimmed}
          onSelect={handleSelectObject}
        >
          <RefrigeratorModel />
        </InteractiveObject>

        {/* 2. Ingredient Storage Shelves -> Ingredients */}
        <InteractiveObject
          id="shelves"
          label="Ingredient Shelves"
          sublabel="Catalog & Par Levels"
          position={[-2.85, 0, -3.35]}
          focusPoint={[-2.85, 1.45, -3.1]}
          ringRadius={1.1}
          labelOffset={[0, 2.65, 0.25]}
          isHighlighted={highlightId === "shelves"}
          dimmed={dimmed}
          onSelect={handleSelectObject}
        >
          <StorageShelvesModel />
        </InteractiveObject>

        {/* 3. Central Stainless Island -> Preparation Planner */}
        <InteractiveObject
          id="prep_island"
          label="Prep & Inventory Station"
          sublabel="Check stock & prep plan"
          position={[0.0, 0, 0.45]}
          focusPoint={[0.0, 1.15, 0.45]}
          ringPosition={[-1.05, 0.02, 0.95]}
          ringRadius={0.62}
          labelOffset={[-1.05, 1.65, 0.85]}
          alwaysShowBadge={!tourActive}
          isHighlighted={highlightId === "prep_island"}
          dimmed={dimmed}
          onSelect={handleSelectObject}
        >
          <PrepIslandModel />
        </InteractiveObject>

        {/* 4. Food-Return Counter -> Waste Logging */}
        <InteractiveObject
          id="return_counter"
          label="Food-Return Counter"
          sublabel="Log Returned / Wasted Food"
          position={[2.8, 0, -2.15]}
          focusPoint={[2.8, 1.15, -2.0]}
          ringRadius={1.25}
          labelOffset={[0, 1.6, 0.2]}
          isHighlighted={highlightId === "return_counter"}
          dimmed={dimmed}
          onSelect={handleSelectObject}
        >
          <ReturnCounterModel />
        </InteractiveObject>

        {/* 5. Waste Bins -> Waste Management */}
        <InteractiveObject
          id="waste_bins"
          label="Waste Sorting Bins"
          sublabel="Waste Ledger & Categories"
          position={[-2.1, 0, 2.35]}
          focusPoint={[-2.1, 0.85, 2.35]}
          ringRadius={0.95}
          labelOffset={[0, 1.25, 0]}
          isHighlighted={highlightId === "waste_bins"}
          dimmed={dimmed}
          onSelect={handleSelectObject}
        >
          <WasteBinsModel />
        </InteractiveObject>

        {/* 6. Digital Kitchen Screen -> Kitchen Analytics */}
        <InteractiveObject
          id="analytics_screen"
          label="Kitchen Analytics Screen"
          sublabel="Overview, Trends & Reports"
          position={[0.3, 2.35, -3.72]}
          focusPoint={[0.3, 2.25, -3.4]}
          ringPosition={[0, -2.33, 0.7]}
          ringRadius={1.0}
          labelOffset={[0, 0.92, 0.15]}
          isHighlighted={highlightId === "analytics_screen"}
          dimmed={dimmed}
          onSelect={handleSelectObject}
        >
          <AnalyticsWallScreenModel live={liveData} />
        </InteractiveObject>

        {/* Separate AI Robot Station */}
        <RobotStation
          stationPosition={[4.15, 0, 1.95]}
          robotTargetPosition={
            tourActive && activeTourStep ? activeTourStep.robotPosition : undefined
          }
          tourActive={tourActive}
          tourGesture={tourActive && activeTourStep ? activeTourStep.gesture : "idle"}
          reducedMotion={reducedMotion}
          onOpenAssistant={onOpenAssistant}
        />
      </Canvas>
    </div>
  );
}
