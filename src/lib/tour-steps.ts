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
      "Hi, I'm your TrayTrack assistant. Let me show you around our smart restaurant kitchen.",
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
      "Over here is the commercial refrigerator. Click it anytime to open Smart Inventory Prediction—track stock on hand, days remaining, incoming orders, and expiry alerts.",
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
      "These stainless shelves manage your Ingredient Catalog—unit costs, par levels, safety stock thresholds, and storage types across dry, chilled, and frozen goods.",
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
      "At the central preparation island, SciPy linear optimization builds your daily Preparation Planner—balancing predicted demand against live stock and leftover risk.",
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
      "When plates return from service, use the Food-Return Counter to log returned or wasted food by category, dish, weight, and meal period with automatic cost calculation.",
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
      "The sorted waste station opens Waste Management—audit every logged entry, filter by spoilage, prep trim, or plate leftover, and edit or soft-delete records.",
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
      "Up on the kitchen wall is your live Analytics Display—inspect waste trends, actual versus XGBoost predicted demand, ingredient consumption, and export CSV or PDF reports.",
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
    title: "All 9 AI Capabilities in One Station",
    speech:
      "Back at my smart station, all 9 AI tools live together: Food Waste Vision, Waste Insights, Demand Forecasting, Inventory & Expiry Predictions, Prep Recommendations, Decision Center, Anomaly Detection, and Sustainability Analysis. You're all set, Chef!",
    objectId: "robot_station",
    gesture: "wave",
    robotPosition: [4.2, 0.45, 2.2],
    focusTarget: [4.2, 1.3, 2.2],
    opensAiPanel: true,
  },
];
