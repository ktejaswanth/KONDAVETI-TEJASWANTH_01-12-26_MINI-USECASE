"use client";

import * as React from "react";
import type { KitchenSpot } from "@/lib/tour-steps";
import { cn } from "@/lib/utils";

// Background: public/images/kitchen-real.webp (1948x877). All positions are % of that image.
const IMG_W = 1948;
const IMG_H = 877;

/** Where the robot's base (feet) hovers for each spot. */
const SPOTS: Record<KitchenSpot, { x: number; y: number }> = {
  station: { x: 82.8, y: 68.5 },
  fridge: { x: 11, y: 63 },
  shelves: { x: 27, y: 53 },
  island: { x: 26, y: 67 },
  stove: { x: 44, y: 57 },
  plates: { x: 48, y: 71 },
  rightShelves: { x: 66, y: 60 },
  front: { x: 60, y: 72 },
  plants: { x: 91, y: 66 },
};

/** Robot sprite size at the station, as % of image height/width. */
const ROBOT_H = 29.5;
const ROBOT_ASPECT = 458 / 518;

const HOTSPOTS: Array<{ id: KitchenSpot; label: string; sub: string; route?: string; x: number; y: number }> = [
  { id: "fridge", label: "Cold Storage", sub: "Smart Inventory", route: "/inventory", x: 8, y: 44 },
  { id: "shelves", label: "Ingredient Shelves", sub: "Catalog & par levels", route: "/ingredients", x: 25, y: 32 },
  { id: "stove", label: "Cooking Line", sub: "Menu & Recipes", route: "/menu", x: 46, y: 40 },
  { id: "island", label: "Prep Island", sub: "Preparation Planner", route: "/preparation-planner", x: 44, y: 63 },
  { id: "plates", label: "Return Counter", sub: "Log waste · AI plate scan", route: "/waste", x: 30, y: 76 },
  { id: "rightShelves", label: "Forecast Board", sub: "Demand Forecasting", route: "/forecasting", x: 66, y: 44 },
  { id: "plants", label: "Green Corner", sub: "Sustainability", route: "/sustainability", x: 95, y: 50 },
];

function useCoverBox(ref: React.RefObject<HTMLDivElement | null>) {
  const [box, setBox] = React.useState({ w: 0, h: 0, cw: 0, ch: 0 });
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const { width, height } = el.getBoundingClientRect();
      const scale = Math.max(width / IMG_W, height / IMG_H);
      setBox({ w: IMG_W * scale, h: IMG_H * scale, cw: width, ch: height });
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return box;
}

export function RealisticKitchen({
  spot,
  bubbleText,
  speaking,
  tourActive,
  highlightSpot,
  onNavigateRoute,
  onOpenAssistant,
}: {
  /** Where the robot should be (station when idle) */
  spot: KitchenSpot;
  bubbleText: string | null;
  speaking: boolean;
  tourActive: boolean;
  highlightSpot?: KitchenSpot | null;
  onNavigateRoute: (route: string) => void;
  onOpenAssistant: () => void;
}) {
  const outerRef = React.useRef<HTMLDivElement>(null);
  const box = useCoverBox(outerRef);
  const [moving, setMoving] = React.useState(false);
  const [facingLeft, setFacingLeft] = React.useState(false);
  const prevSpot = React.useRef<KitchenSpot>(spot);

  React.useEffect(() => {
    if (prevSpot.current === spot) return;
    const from = SPOTS[prevSpot.current];
    const to = SPOTS[spot];
    prevSpot.current = spot;
    const raf = requestAnimationFrame(() => {
      setFacingLeft(to.x < from.x);
      setMoving(true);
    });
    const t = window.setTimeout(() => setMoving(false), 1700);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [spot]);

  const pos = SPOTS[spot];
  // Simple perspective: things lower in the photo are closer to the camera, so bigger.
  const depth = Math.min(1.15, Math.max(0.72, pos.y / SPOTS.station.y));
  const robotHpct = ROBOT_H * depth;
  const robotWpct = ((robotHpct * IMG_H) / IMG_W) * ROBOT_ASPECT;
  const awayFromStation = spot !== "station";

  // On narrow screens the photo is wider than the viewport: pan the "camera" to follow the robot.
  const overflowX = Math.max(0, box.w - box.cw);
  const panX = overflowX > 0 ? Math.min(0, Math.max(-overflowX, box.cw / 2 - (pos.x / 100) * box.w)) : -overflowX / 2;

  return (
    <div ref={outerRef} className="absolute inset-0 overflow-hidden bg-[#0b0d0c]" aria-label="Realistic smart kitchen">
      <div
        className="absolute top-1/2 -translate-y-1/2"
        style={{
          width: box.w || "100%",
          height: box.h || "100%",
          left: box.w ? panX : 0,
          transition: "left 1.6s cubic-bezier(0.45,0,0.2,1)",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/kitchen-real.webp"
          alt="TrayTrack smart restaurant kitchen"
          className="absolute inset-0 h-full w-full select-none object-cover"
          draggable={false}
        />
        {/* cinematic vignette so overlays stay readable */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(0,0,0,0.55)_100%)]" />

        {/* Hologram projector at the AI station while the robot is out on tour */}
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute transition-opacity duration-700",
            awayFromStation ? "opacity-100" : "opacity-0"
          )}
          style={{ left: "76%", top: "36%", width: "14%", height: "34%" }}
        >
          <div className="tt-holo absolute inset-0 rounded-[40%] bg-[radial-gradient(ellipse_at_center,rgba(46,204,113,0.55),rgba(16,80,48,0.75)_55%,rgba(5,20,12,0.9)_100%)] blur-[2px]" />
          <div className="absolute inset-x-[30%] bottom-[8%] top-[10%] rounded-full bg-gradient-to-t from-[#2ecc71]/70 via-[#2ecc71]/20 to-transparent blur-md" />
        </div>

        {/* Clickable stations */}
        {!tourActive &&
          HOTSPOTS.map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => h.route && onNavigateRoute(h.route)}
              className="group absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer focus:outline-none"
              style={{ left: `${h.x}%`, top: `${h.y}%` }}
              aria-label={`${h.label} — ${h.sub}`}
            >
              <span className="relative flex h-4 w-4 items-center justify-center">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2ecc71]/60" />
                <span className="relative h-2.5 w-2.5 rounded-full bg-[#2ecc71] shadow-[0_0_12px_#2ecc71]" />
              </span>
              <span className="pointer-events-none absolute left-1/2 top-6 w-max -translate-x-1/2 rounded-xl border border-[#2ecc71]/40 bg-[#07110c]/90 px-2.5 py-1.5 text-left opacity-0 shadow-lg backdrop-blur-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                <span className="block text-[11px] font-semibold text-white">{h.label}</span>
                <span className="block text-[10px] text-[#86efac]">{h.sub} →</span>
              </span>
            </button>
          ))}

        {/* Tour highlight ring on the station being explained */}
        {tourActive && highlightSpot && highlightSpot !== "station" && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${SPOTS[highlightSpot].x}%`, top: `${SPOTS[highlightSpot].y}%` }}
          >
            <div className="h-16 w-40 animate-pulse rounded-[50%] border-2 border-[#2ecc71] bg-[#2ecc71]/15 shadow-[0_0_40px_#2ecc71]" />
          </div>
        )}

        {/* The AI robot */}
        <button
          type="button"
          onClick={onOpenAssistant}
          aria-label="Open AI Assistant"
          className="absolute z-10 cursor-pointer focus:outline-none"
          style={{
            left: `${pos.x}%`,
            top: `${pos.y}%`,
            width: `${robotWpct}%`,
            height: `${robotHpct}%`,
            transform: "translate(-50%, -100%)",
            transition:
              "left 1.6s cubic-bezier(0.45,0,0.2,1), top 1.6s cubic-bezier(0.45,0,0.2,1), width 1.6s ease, height 1.6s ease",
          }}
        >
          {/* hover shadow on the floor */}
          <span className="tt-shadow absolute -bottom-[4%] left-1/2 h-[7%] w-[70%] -translate-x-1/2 rounded-[50%] bg-black/60 blur-md" />
          {/* talking glow */}
          {speaking && (
            <span className="absolute inset-[10%] animate-pulse rounded-full bg-[#2ecc71]/30 blur-2xl" aria-hidden="true" />
          )}
          <span
            className={cn("tt-robot absolute inset-0 block", moving && "tt-robot-moving", speaking && "tt-robot-talking")}
            style={{ transform: facingLeft ? "scaleX(-1)" : undefined }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/tray-robot.webp" alt="" className="h-full w-full select-none object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.6)]" draggable={false} />
          </span>

          {/* Speech bubble */}
          {bubbleText && (
            <span className="absolute bottom-[102%] left-1/2 w-max max-w-[260px] -translate-x-1/2 rounded-2xl border border-[#2ecc71]/60 bg-[#06120c]/90 px-3.5 py-2 text-left text-[13px] font-medium leading-snug text-white shadow-[0_0_24px_rgba(46,204,113,0.35)] backdrop-blur-md">
              {bubbleText}
              <span className="absolute -bottom-[7px] left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b border-r border-[#2ecc71]/60 bg-[#06120c]" />
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
