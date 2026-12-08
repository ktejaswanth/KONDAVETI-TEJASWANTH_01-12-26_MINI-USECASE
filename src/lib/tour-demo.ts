// Live "watch me enter data" demos for the guided tour.
//
// After Tray explains a feature, it types SYNTHETIC (sample) data straight into the page's own
// form fields (marked data-tour="..."), with a short note beside each field, then presses the page's
// own button — just like a person using the app.

import type { AppLanguage } from "@/lib/i18n/languages";
import type { FillOptions } from "@/lib/tour-typer";

type Localized = Record<AppLanguage, string>;

/** Fired when the tour adds data, so other open views reload. */
export const DATA_CHANGED_EVENT = "traytrack:data-changed";

/** Fill a real field, or press a real button, on the current page. */
export type DemoAction =
  | ({ kind: "fill" } & FillOptions)
  | { kind: "submit"; target: string; label: string; meaning: string };

export interface DemoPlan {
  actions: DemoAction[];
  /** Shown when everything was entered */
  done: string;
}

export interface TourDemo {
  heading: Localized;
  /** Spoken while the data is being entered */
  speech: Localized;
  plan: () => Promise<DemoPlan>;
}

/** Tag stored in notes so synthetic tour records are easy to find and remove. */
export const DEMO_TAG = "Tour demo · synthetic data";

// ---------------------------------------------------------------- helpers
function rand(min: number, max: number) {
  return min + Math.random() * (max - min);
}
function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}
function isoDate(daysFromToday: number) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}
function stamp() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
}

export function notifyDataChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT));
}

/** Draws a realistic-looking synthetic leftover plate (top view) and returns it as a JPEG. */
export async function syntheticPlatePhoto(): Promise<File> {
  const size = 640;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  // wooden table
  const wood = ctx.createLinearGradient(0, 0, size, size);
  wood.addColorStop(0, "#8a5a33");
  wood.addColorStop(1, "#5e3b20");
  ctx.fillStyle = wood;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 40; i++) {
    ctx.strokeStyle = `rgba(40,20,5,${rand(0.05, 0.15)})`;
    ctx.beginPath();
    const y = rand(0, size);
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(size / 3, y + rand(-20, 20), (2 * size) / 3, y + rand(-20, 20), size, y);
    ctx.stroke();
  }
  // plate with shadow and rim
  const cx = size / 2;
  const cy = size / 2;
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 30;
  ctx.fillStyle = "#f4f4f1";
  ctx.beginPath();
  ctx.arc(cx, cy, 250, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#fbfbf9";
  ctx.beginPath();
  ctx.arc(cx, cy, 200, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.08)";
  ctx.lineWidth = 3;
  ctx.stroke();

  const blob = (color: string, x: number, y: number, r: number, grains = 0, grainColor = "") => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.3) {
      const rr = r * rand(0.82, 1.12);
      const px = x + Math.cos(a) * rr;
      const py = y + Math.sin(a) * rr;
      if (a === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    for (let g = 0; g < grains; g++) {
      ctx.fillStyle = grainColor;
      const a = rand(0, Math.PI * 2);
      const d = rand(0, r * 0.9);
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d, 5, 2, rand(0, Math.PI), 0, Math.PI * 2);
      ctx.fill();
    }
  };
  // leftover rice, curry, dal and a few vegetables
  blob("#efe6cf", cx - 60, cy - 40, 85, 160, "#fffaf0");
  blob("#b4541f", cx + 75, cy + 20, 62);
  blob("#d08a2c", cx + 70, cy + 18, 38);
  blob("#d9b23a", cx - 40, cy + 95, 48);
  for (let i = 0; i < 7; i++) blob(pick(["#3f8f3a", "#e0502c", "#f2c14e"]), cx + rand(-120, 120), cy + rand(-120, 120), rand(8, 14));

  const out = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not draw plate"))), "image/jpeg", 0.9)
  );
  return new File([out], `synthetic-plate-${Date.now()}.jpg`, { type: "image/jpeg" });
}

// ---------------------------------------------------------------- demos
export const TOUR_DEMOS: Record<string, TourDemo> = {
  inventory: {
    heading: { en: "Entering a sample delivery", te: "శాంపిల్ డెలివరీ నమోదు", hi: "सैंपल डिलीवरी दर्ज कर रहा हूँ" },
    speech: {
      en: "Now I'll enter a sample delivery right in this form: the ingredient, the new quantity and the reason.",
      te: "ఇప్పుడు ఈ ఫారమ్‌లోనే ఒక శాంపిల్ డెలివరీ ఎంటర్ చేస్తాను: పదార్థం, కొత్త పరిమాణం, కారణం.",
      hi: "अब मैं इसी फ़ॉर्म में एक सैंपल डिलीवरी भरता हूँ: सामग्री, नई मात्रा और वजह।",
    },
    async plan() {
      const received = Math.round(rand(5, 15));
      return {
        actions: [
          { kind: "fill", target: "inventory.ingredient", label: "Ingredient", meaning: "Which stock item changed", value: "__first__" },
          {
            kind: "fill",
            target: "inventory.newQuantity",
            label: "New on-hand quantity",
            meaning: `Current stock + a synthetic delivery of ${received}`,
            value: () => {
              const sel = document.querySelector<HTMLSelectElement>('[data-tour="inventory.ingredient"]');
              const current = Number(sel?.selectedOptions[0]?.text.match(/\(([\d.]+)/)?.[1] ?? 0);
              return String(Number((current + received).toFixed(2)));
            },
          },
          { kind: "fill", target: "inventory.reason", label: "Reason", meaning: "Why it changed — kept for the audit trail", value: "received_stock" },
          { kind: "fill", target: "inventory.notes", label: "Notes", meaning: "Marks this as sample data", value: DEMO_TAG },
          { kind: "submit", target: "inventory.submit", label: "Apply Stock Adjustment", meaning: "Saves it as a stock transaction" },
        ],
        done: `Sample delivery of ${received} saved through the stock form`,
      };
    },
  },

  ingredients: {
    heading: { en: "Adding a sample ingredient", te: "శాంపిల్ పదార్థం జోడిస్తున్నా", hi: "सैंपल सामग्री जोड़ रहा हूँ" },
    speech: {
      en: "Watch me add a sample ingredient: name, unit, storage, cost, safety stock and opening stock.",
      te: "ఇప్పుడు ఒక శాంపిల్ పదార్థం జోడిస్తాను: పేరు, యూనిట్, స్టోరేజ్, ధర, సేఫ్టీ స్టాక్, ప్రారంభ స్టాక్.",
      hi: "देखिए, मैं एक सैंपल सामग्री जोड़ता हूँ: नाम, यूनिट, स्टोरेज, कीमत, सेफ़्टी स्टॉक और शुरुआती स्टॉक।",
    },
    async plan() {
      const base = pick([
        { name: "Tomatoes", unit: "kg", cost: "32", storage: "chilled" },
        { name: "Paneer", unit: "kg", cost: "360", storage: "chilled" },
        { name: "Basmati Rice", unit: "kg", cost: "95", storage: "dry" },
        { name: "Onions", unit: "kg", cost: "28", storage: "dry" },
      ] as const);
      const name = `${base.name} (sample ${stamp()})`;
      const safety = String(Math.round(rand(5, 10)));
      const initial = String(Math.round(rand(15, 30)));
      return {
        actions: [
          { kind: "fill", target: "ingredients.name", label: "Name", meaning: "What the item is called on recipes and orders", value: name },
          { kind: "fill", target: "ingredients.unit", label: "Unit", meaning: "How it's measured — every cost is per unit", value: base.unit },
          { kind: "fill", target: "ingredients.storage", label: "Storage type", meaning: "Where it is kept: chilled, dry or frozen", value: base.storage },
          { kind: "fill", target: "ingredients.unitCost", label: "Unit cost", meaning: "Turns every gram used or wasted into money", value: base.cost },
          { kind: "fill", target: "ingredients.safetyStock", label: "Safety stock", meaning: "Below this, Tray warns you before you run out", value: safety },
          { kind: "fill", target: "ingredients.initialQty", label: "Opening stock", meaning: "Starting quantity on hand", value: initial },
          { kind: "submit", target: "ingredients.submit", label: "Add Ingredient", meaning: "Saves it to the catalog and inventory" },
        ],
        done: `${name} added through the Add Ingredient form`,
      };
    },
  },

  menu: {
    heading: { en: "Generating synthetic sales history", te: "సింథటిక్ అమ్మకాల డేటా తయారీ", hi: "सिंथेटिक बिक्री डेटा बना रहा हूँ" },
    speech: {
      en: "Now I'll log three days of sample sales — how many plates were prepared and how many were sold.",
      te: "ఇప్పుడు మూడు రోజుల శాంపిల్ అమ్మకాలు నమోదు చేస్తాను — ఎన్ని ప్లేట్లు తయారు చేశారు, ఎన్ని అమ్ముడయ్యాయి.",
      hi: "अब मैं तीन दिन की सैंपल बिक्री दर्ज करता हूँ — कितनी प्लेटें बनीं और कितनी बिकीं।",
    },
    async plan() {
      const base = Math.round(rand(35, 55));
      const actions: DemoAction[] = [];
      for (let d = 3; d >= 1; d--) {
        const date = isoDate(-d);
        const dow = new Date(date + "T12:00:00").getDay();
        const sold = Math.max(5, Math.round(base * (dow === 0 || dow === 6 ? 1.35 : 1) + rand(-6, 6)));
        const prepared = sold + Math.round(rand(2, 9));
        actions.push(
          { kind: "fill", target: "menu.dish", label: "Dish", meaning: "The menu item these counts belong to", value: "__first__" },
          { kind: "fill", target: "menu.date", label: "Service date", meaning: "Which day these counts are for", value: date },
          { kind: "fill", target: "menu.prepared", label: "Prepared", meaning: "Plates cooked — prepared minus sold = overproduction", value: String(prepared) },
          { kind: "fill", target: "menu.sold", label: "Sold / served", meaning: "Real demand for the dish", value: String(sold) },
          { kind: "submit", target: "menu.submit", label: "Record Service Counts", meaning: `Saves day ${4 - d} of 3` }
        );
      }
      return { actions, done: "3 days of synthetic sales recorded through the service form" };
    },
  },

  forecasting: {
    heading: { en: "Training the forecast", te: "ఫోర్‌కాస్ట్ మోడల్ రన్ చేస్తున్నా", hi: "फ़ोरकास्ट मॉडल चला रहा हूँ" },
    speech: {
      en: "Now I'll pick seven days and run the forecast on that sales data.",
      te: "ఇప్పుడు ఏడు రోజులు ఎంచుకుని, ఆ అమ్మకాల డేటాతో ఫోర్‌కాస్ట్ రన్ చేస్తాను.",
      hi: "अब मैं सात दिन चुनकर उस बिक्री डेटा पर फ़ोरकास्ट चलाता हूँ।",
    },
    async plan() {
      return {
        actions: [
          { kind: "fill", target: "forecast.horizon", label: "Horizon", meaning: "How far ahead to forecast (7, 14 or 30 days)", value: "7" },
          { kind: "submit", target: "forecast.submit", label: "Generate forecast", meaning: "Predicts plates per dish for the next days" },
        ],
        done: "7-day forecast generated with the page's Generate button",
      };
    },
  },

  prep_planner: {
    heading: { en: "Optimizing tomorrow's prep", te: "రేపటి ప్రిప్ ఆప్టిమైజ్ చేస్తున్నా", hi: "कल की तैयारी ऑप्टिमाइज़ कर रहा हूँ" },
    speech: {
      en: "Now I'll choose tomorrow's date and generate the prep plan.",
      te: "ఇప్పుడు రేపటి తేదీ ఎంచుకుని ప్రిప్ ప్లాన్ తయారు చేస్తాను.",
      hi: "अब मैं कल की तारीख़ चुनकर प्रेप प्लान बनाता हूँ।",
    },
    async plan() {
      return {
        actions: [
          { kind: "fill", target: "prep.date", label: "Plan date", meaning: "Which service the plan is for (tomorrow)", value: isoDate(1) },
          { kind: "fill", target: "prep.meal", label: "Meal period", meaning: "Breakfast, lunch, dinner or all day", value: "all_day" },
          { kind: "submit", target: "prep.submit", label: "Generate prep plan", meaning: "Works out how many portions to cook" },
        ],
        done: "Tomorrow's prep plan generated with the page's button",
      };
    },
  },

  waste_logging: {
    heading: { en: "Logging a sample waste entry", te: "శాంపిల్ వేస్ట్ ఎంట్రీ నమోదు", hi: "सैंपल वेस्ट एंट्री दर्ज कर रहा हूँ" },
    speech: {
      en: "Now I'll log a sample waste entry: the reason, the dish, the weight, the cost and the meal.",
      te: "ఇప్పుడు ఒక శాంపిల్ వేస్ట్ ఎంట్రీ నమోదు చేస్తాను: కారణం, వంటకం, బరువు, ఖర్చు, మీల్ పీరియడ్.",
      hi: "अब मैं एक सैंपल वेस्ट एंट्री दर्ज करता हूँ: वजह, डिश, वज़न, लागत और मील पीरियड।",
    },
    async plan() {
      const servings = Math.round(rand(2, 6));
      const kg = (servings * rand(0.18, 0.3)).toFixed(2);
      const cost = String(Math.round(servings * rand(40, 70)));
      return {
        actions: [
          { kind: "fill", target: "waste.category", label: "Category", meaning: "Why it was wasted: plate leftover, prep trim, spoilage…", value: "plate_leftover" },
          { kind: "fill", target: "waste.dish", label: "Menu item", meaning: "Links the waste to a dish and its recipe cost", value: "__first__" },
          { kind: "fill", target: "waste.kg", label: "Weight (kg)", meaning: "How much was thrown away", value: kg },
          { kind: "fill", target: "waste.cost", label: "Cost", meaning: "Money lost (auto-calculated when an ingredient is linked)", value: cost },
          { kind: "fill", target: "waste.meal", label: "Meal period", meaning: "When it happened", value: "lunch" },
          { kind: "fill", target: "waste.notes", label: "Notes", meaning: "Marks this as sample data", value: DEMO_TAG },
          { kind: "submit", target: "waste.submit", label: "Record Waste Entry", meaning: "Saves it to the waste ledger" },
        ],
        done: `${kg} kg plate leftover recorded through the waste form`,
      };
    },
  },

  ai_vision: {
    heading: { en: "Scanning a synthetic plate photo", te: "సింథటిక్ ప్లేట్ ఫోటో స్కాన్", hi: "सिंथेटिक प्लेट फ़ोटो स्कैन" },
    speech: {
      en: "Now I'll add a sample plate photo, enter the tray weight and analyze it. You can also use Take Photo with your camera.",
      te: "ఇప్పుడు ఒక శాంపిల్ ప్లేట్ ఫోటో పెట్టి, ట్రే బరువు ఎంటర్ చేసి అనలైజ్ చేస్తాను. మీరు టేక్ ఫోటోతో మీ కెమెరా కూడా వాడొచ్చు.",
      hi: "अब मैं एक सैंपल प्लेट फ़ोटो डालकर, ट्रे का वज़न भरकर उसे एनालाइज़ करता हूँ। आप टेक फ़ोटो से अपना कैमरा भी इस्तेमाल कर सकते हैं।",
    },
    async plan() {
      const trayGrams = String(Math.round(rand(450, 650)));
      return {
        actions: [
          {
            kind: "fill",
            target: "vision.file",
            label: "Plate photo",
            meaning: "A sample photo of a returned plate",
            file: syntheticPlatePhoto,
          },
          { kind: "fill", target: "vision.grams", label: "Calibrated tray weight (g)", meaning: "Turns the leftover % into grams", value: trayGrams },
          { kind: "submit", target: "vision.submit", label: "Analyze Waste Image", meaning: "Finds the leftover food on the plate" },
        ],
        done: "Photo analyzed — the result is waiting for staff verification",
      };
    },
  },

  ai_insights: {
    heading: { en: "Running the anomaly scan", te: "అనామలీ స్కాన్ రన్ చేస్తున్నా", hi: "एनॉमली स्कैन चला रहा हूँ" },
    speech: {
      en: "Now I'll run the analysis to find anything unusual in the data.",
      te: "ఇప్పుడు డేటాలో ఏదైనా అసాధారణంగా ఉందేమో చూడటానికి అనాలిసిస్ రన్ చేస్తాను.",
      hi: "अब मैं डेटा में कुछ असामान्य है या नहीं, यह देखने के लिए एनालिसिस चलाता हूँ।",
    },
    async plan() {
      return {
        actions: [{ kind: "submit", target: "insights.submit", label: "Run analysis", meaning: "Looks for unusual waste or stock changes" }],
        done: "Analysis finished — new insights are on the page",
      };
    },
  },
};

export function demoClipId(stepId: string, lang: AppLanguage) {
  return `tour-${lang}-${stepId}-data`;
}
