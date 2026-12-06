export type TourGesture = "wave" | "point" | "nod" | "idle";

export interface TourStepConfig {
  id: string;
  stepNumber: number;
  title: string;
  speech: string;
  objectId:
    | "robot_station"
    | "refrigerator"
    | "shelves"
    | "prep_island"
    | "return_counter"
    | "waste_bins"
    | "analytics_screen";
  gesture: TourGesture;
  /** Target position in 3D space where the robot moves/hovers */
  robotPosition: [number, number, number];
  /** Target object world position for spotlight/camera focus */
  focusTarget: [number, number, number];
  /** Optional route to preview during this step */
  route?: string;
  /** Spotlight highlights shown when the target route opens */
  pageHighlights?: Array<{
    title: string;
    detail: string;
  }>;
  /** Whether step 8 briefly showcases the AI Assistant panel */
  opensAiPanel?: boolean;
}

export const ROBOT_TOUR_STEPS: TourStepConfig[] = [
  {
    id: "intro",
    stepNumber: 1,
    title: "Welcome to TrayTrack",
    speech:
      "Hey {name}, welcome to {restaurant}! I'm Tray, your kitchen assistant. Give me two minutes and I'll walk you around — everything you see here is running on your real kitchen data.",
    objectId: "robot_station",
    gesture: "wave",
    robotPosition: [4.2, 0.45, 2.2],
    focusTarget: [4.2, 1.3, 2.2],
  },
  {
    id: "refrigerator",
    stepNumber: 2,
    title: "Cold Storage & Inventory",
    speech:
      "Okay, first stop — the fridge. Tap it any time and you'll see exactly what's in stock, how many days each item will last, and what's about to expire. The AI flags anything running low before it becomes a problem.",
    objectId: "refrigerator",
    gesture: "point",
    robotPosition: [-3.2, 0.45, 0.2],
    focusTarget: [-4.6, 1.4, -0.6],
    route: "/inventory",
    pageHighlights: [
      {
        title: "Stock Adjustment & Replenishment",
        detail:
          "Adjust live quantities via atomic PostgreSQL RPCs and inspect forecast-driven replenishment suggestions.",
      },
      {
        title: "Expiry & Safety-Stock Alerts",
        detail:
          "Track nearest expiry dates, critical days-remaining warnings, and Gemini stock risk explanations.",
      },
    ],
  },
  {
    id: "shelves",
    stepNumber: 3,
    title: "Ingredient Storage Shelves",
    speech:
      "These shelves are your ingredient catalog. It's where you keep unit costs, par levels and safety stock — basically, how much of everything you should always have on hand.",
    objectId: "shelves",
    gesture: "point",
    robotPosition: [-2.0, 0.45, -2.0],
    focusTarget: [-3.0, 1.6, -3.4],
    route: "/ingredients",
    pageHighlights: [
      {
        title: "Ingredient Catalog & Unit Costs",
        detail:
          "Add and search ingredients with units, storage type, par level, and safety stock thresholds.",
      },
    ],
  },
  {
    id: "prep_island",
    stepNumber: 4,
    title: "Central Preparation Island",
    speech:
      "Now this island is where the morning plan comes together. The AI looks at tomorrow's predicted demand and your current stock, and tells you how many portions of each dish to prep — so you're not cooking food nobody orders.",
    objectId: "prep_island",
    gesture: "nod",
    robotPosition: [0.0, 0.45, 1.8],
    focusTarget: [0.0, 1.0, 0.3],
    route: "/preparation-planner",
    pageHighlights: [
      {
        title: "Optimized Prep Checklist",
        detail:
          "Generate batch prep servings per dish, check off items during service, and record manager approval.",
      },
    ],
  },
  {
    id: "return_counter",
    stepNumber: 5,
    title: "Food-Return Counter",
    speech:
      "When plates come back from the dining room, this is where you log the leftovers. Just pick the dish, enter the weight, and TrayTrack works out what it cost you — no calculator needed.",
    objectId: "return_counter",
    gesture: "point",
    robotPosition: [1.9, 0.45, -1.2],
    focusTarget: [2.6, 1.1, -2.2],
    route: "/waste",
    pageHighlights: [
      {
        title: "Log Waste Event",
        detail:
          "Submit Zod-validated waste logs linked to menu items or ingredients with auto-computed cost.",
      },
    ],
  },
  {
    id: "waste_bins",
    stepNumber: 6,
    title: "Sorted Waste Bins",
    speech:
      "And these bins are your waste ledger. Every entry is sorted — plate leftovers, prep trimmings, spoilage — so you can quickly see where the food is really going.",
    objectId: "waste_bins",
    gesture: "point",
    robotPosition: [-1.4, 0.45, 2.2],
    focusTarget: [-2.2, 0.7, 2.5],
    route: "/waste",
    pageHighlights: [
      {
        title: "Waste Ledger & Categories",
        detail:
          "Filter 60 days of waste records across plate leftover, prep trim, spoilage, overproduction, and expiry.",
      },
    ],
  },
  {
    id: "analytics_screen",
    stepNumber: 7,
    title: "Digital Kitchen Analytics Screen",
    speech:
      "Up on the wall is the live analytics screen. Waste trends, meals served versus what the AI predicted, ingredient usage — and you can export any of it as a PDF report for your manager.",
    objectId: "analytics_screen",
    gesture: "nod",
    robotPosition: [0.3, 0.45, -2.2],
    focusTarget: [0.3, 2.3, -3.7],
    route: "/dashboard",
    pageHighlights: [
      {
        title: "Operations Overview & Reports",
        detail:
          "Inspect 7 to 90-day KPIs, category breakdowns, actual vs predicted demand, and export reports in /reports.",
      },
    ],
  },
  {
    id: "ai_station_wrap",
    stepNumber: 8,
    title: "Your AI Station",
    speech:
      "And we're back at my station. This is where all the AI lives — plate photo scanning, waste insights, demand forecasts, expiry warnings, prep suggestions, anomaly alerts and sustainability. Just ask me anything, in plain words. You're all set, {name}!",
    objectId: "robot_station",
    gesture: "wave",
    robotPosition: [4.2, 0.45, 2.2],
    focusTarget: [4.2, 1.3, 2.2],
    opensAiPanel: true,
  },
];

/**
 * ALL-CAPS words get spelled out letter by letter by speech engines ("T-E-J-A..."),
 * so title-case them. Short words (<= 3 letters, e.g. "PHD", "BBQ") stay as acronyms.
 */
function speakableCase(text: string): string {
  return text
    .split(/(\s+)/)
    .map((w) =>
      w.length > 3 && w === w.toUpperCase() && /[A-Z]/.test(w)
        ? w.charAt(0) + w.slice(1).toLowerCase()
        : w
    )
    .join("");
}

/** Fills {name} / {restaurant} placeholders so the guide talks to the signed-in user. */
export function personalizeSpeech(
  speech: string,
  ctx: { fullName?: string | null; restaurantName?: string | null }
): string {
  const first = speakableCase((ctx.fullName || "").trim().split(/\s+/)[0] || "") || "Chef";
  const restaurant = speakableCase((ctx.restaurantName || "").trim()) || "your kitchen";
  return speech.replace(/\{name\}/g, first).replace(/\{restaurant\}/g, restaurant);
}

/** File name (without extension) for the user's own recorded clip of a step, in public/voice/. */
export function tourClipId(stepId: string): string {
  return `tour-${stepId}`;
}
