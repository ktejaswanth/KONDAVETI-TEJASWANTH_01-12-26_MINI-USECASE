// Live "watch me enter data" demos for the guided tour.
//
// After Tray explains a feature, it fills in SYNTHETIC (sample) data field by field, explains what
// each part of the data means and which model uses it (and why), then really adds it through the
// same API the page uses — so the user sees the record appear on the page.

import type { AppLanguage } from "@/lib/i18n/languages";

type Localized = Record<AppLanguage, string>;

/** Fired when the tour adds data, so open pages reload. */
export const DATA_CHANGED_EVENT = "traytrack:data-changed";
/** Fired with the synthetic plate photo + scan result so the AI Vision page shows it. */
export const TOUR_VISION_EVENT = "traytrack:tour-vision-scan";

export interface TourVisionDetail {
  file: File;
  image: ({ estimated_weight_grams?: number | null } & Record<string, unknown>) | null;
}

/** One part of the data: what it's called, the sample value Tray types, and what it means. */
export interface DemoField {
  label: string;
  value: string;
  meaning: string;
}

export interface DemoModel {
  name: string;
  /** One line on how it works */
  how: string;
  /** One line on why this model was chosen */
  why: string;
}

export interface DemoPlan {
  fields: DemoField[];
  /** Saves the synthetic data; resolves with a short summary of what was added. Omit for explain-only steps. */
  commit?: () => Promise<string>;
}

export interface TourDemo {
  heading: Localized;
  /** Spoken while the data is being entered */
  speech: Localized;
  model?: DemoModel;
  plan: (ctx: { restaurantId: string }) => Promise<DemoPlan>;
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

async function api<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    cache: "no-store",
    ...init,
    headers: init?.body instanceof FormData ? init?.headers : { "Content-Type": "application/json", ...init?.headers },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string }).error || `Request failed (${res.status})`);
  return json as T;
}

const post = <T = Record<string, unknown>>(url: string, body: unknown) =>
  api<T>(url, { method: "POST", body: JSON.stringify(body) });

interface MenuItemRow {
  id: string;
  name: string;
  costPerServing?: number;
  selling_price?: number;
}
async function firstMenuItem(restaurantId: string): Promise<MenuItemRow | null> {
  const json = await api<{ items?: MenuItemRow[] }>(`/api/v1/menu?restaurantId=${restaurantId}`);
  return json.items?.[0] ?? null;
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
      en: "Let me record a sample delivery. I pick an ingredient, enter the new quantity on hand, and the reason — received stock. Every change is saved as a stock transaction with a reason, so the history is auditable. Days of cover is simply the quantity on hand divided by the forecast daily usage — that's how I know when you'll run out.",
      te: "ఇప్పుడు ఒక శాంపిల్ డెలివరీ నమోదు చేస్తాను. ఒక పదార్థాన్ని ఎంచుకుని, కొత్త స్టాక్ పరిమాణం, కారణం — స్టాక్ వచ్చింది — ఎంటర్ చేస్తాను. ప్రతి మార్పూ కారణంతో సహా స్టాక్ ట్రాన్సాక్షన్‌గా సేవ్ అవుతుంది, కాబట్టి చరిత్ర అంతా తనిఖీ చేయొచ్చు. ఎన్ని రోజులు సరిపోతుంది అంటే — ఉన్న స్టాక్‌ని రోజువారీ అంచనా వినియోగంతో భాగిస్తే వచ్చేది. అలాగే స్టాక్ ఎప్పుడు అయిపోతుందో నాకు తెలుస్తుంది.",
      hi: "अब मैं एक सैंपल डिलीवरी दर्ज करता हूँ। एक सामग्री चुनता हूँ, नई मौजूदा मात्रा और वजह — स्टॉक आया — भरता हूँ। हर बदलाव वजह के साथ स्टॉक ट्रांज़ैक्शन के रूप में सेव होता है, इसलिए पूरा इतिहास जाँचा जा सकता है। कितने दिन चलेगा — यह मौजूदा मात्रा को रोज़ के अनुमानित इस्तेमाल से भाग देकर निकलता है। इसी से मुझे पता चलता है कि स्टॉक कब ख़त्म होगा।",
    },
    async plan({ restaurantId }) {
      const json = await api<{
        inventory?: Array<{ quantity_on_hand?: number; unit?: string; ingredient?: { id: string; name: string }; ingredients?: { id: string; name: string } }>;
      }>(`/api/v1/inventory?restaurantId=${restaurantId}`);
      const row = json.inventory?.[0];
      const ing = row?.ingredient || row?.ingredients;
      if (!row || !ing) {
        return {
          fields: [{ label: "Ingredient", value: "— none yet —", meaning: "Add ingredients first (next step) and stock appears here." }],
        };
      }
      const current = Number(row.quantity_on_hand || 0);
      const received = Math.round(rand(5, 15));
      const next = Number((current + received).toFixed(2));
      const unit = row.unit || "kg";
      return {
        fields: [
          { label: "Ingredient", value: ing.name, meaning: "Which stock item changed" },
          { label: "Quantity on hand", value: `${current} → ${next} ${unit}`, meaning: `Synthetic delivery of ${received} ${unit}` },
          { label: "Reason", value: "received_stock", meaning: "Why it changed — kept for the audit trail" },
          { label: "Notes", value: DEMO_TAG, meaning: "Marks this as sample data" },
        ],
        commit: async () => {
          await post("/api/v1/inventory/adjust", {
            restaurantId,
            ingredientId: ing.id,
            newQuantity: next,
            reason: "received_stock",
            notes: DEMO_TAG,
          });
          return `Stock of ${ing.name} updated to ${next} ${unit}`;
        },
      };
    },
  },

  ingredients: {
    heading: { en: "Adding a sample ingredient", te: "శాంపిల్ పదార్థం జోడిస్తున్నా", hi: "सैंपल सामग्री जोड़ रहा हूँ" },
    speech: {
      en: "Now watch me add an ingredient with sample data. The name and category tell TrayTrack what it is. The unit and unit cost turn every gram into money. The par level is how much you like to keep, and safety stock is the minimum before I warn you. Shelf life and storage type tell me when it will spoil. These fields are the foundation — the forecasting and planning models all read from here.",
      te: "ఇప్పుడు నేను శాంపిల్ డేటాతో ఒక పదార్థాన్ని జోడిస్తాను చూడండి. పేరు, కేటగిరీ — అది ఏ పదార్థమో చెప్తాయి. యూనిట్, యూనిట్ ధర — ప్రతి గ్రాముని డబ్బుగా మారుస్తాయి. పార్ లెవల్ అంటే ఎప్పుడూ ఉంచుకోవాలనుకునే స్టాక్, సేఫ్టీ స్టాక్ అంటే దానికంటే తగ్గితే నేను హెచ్చరించే కనీస పరిమాణం. షెల్ఫ్ లైఫ్, స్టోరేజ్ రకం — ఎప్పుడు పాడవుతుందో చెప్తాయి. ఈ డేటానే పునాది — ఫోర్‌కాస్టింగ్, ప్లానింగ్ మోడళ్లన్నీ ఇక్కడి నుంచే చదువుతాయి.",
      hi: "अब देखिए, मैं सैंपल डेटा से एक सामग्री जोड़ता हूँ। नाम और कैटेगरी बताते हैं कि यह क्या है। यूनिट और यूनिट कीमत हर ग्राम को पैसे में बदलते हैं। पार लेवल वह मात्रा है जो आप हमेशा रखना चाहते हैं, और सेफ़्टी स्टॉक वह न्यूनतम मात्रा है जिससे नीचे जाने पर मैं चेतावनी देता हूँ। शेल्फ़ लाइफ़ और स्टोरेज टाइप बताते हैं कि यह कब ख़राब होगी। यही डेटा नींव है — फ़ोरकास्टिंग और प्लानिंग के सारे मॉडल यहीं से पढ़ते हैं।",
    },
    async plan({ restaurantId }) {
      const base = pick([
        { name: "Tomatoes", category: "vegetables", unit: "kg", cost: 32, storage: "chilled", life: 6 },
        { name: "Paneer", category: "dairy", unit: "kg", cost: 360, storage: "chilled", life: 5 },
        { name: "Basmati Rice", category: "grains", unit: "kg", cost: 95, storage: "dry", life: 240 },
        { name: "Onions", category: "vegetables", unit: "kg", cost: 28, storage: "dry", life: 30 },
      ] as const);
      const name = `${base.name} (sample ${stamp()})`;
      const par = Math.round(rand(15, 30));
      const safety = Math.round(par * 0.3);
      const initial = Math.round(rand(par * 0.6, par * 1.1));
      return {
        fields: [
          { label: "Name", value: name, meaning: "What the item is called on recipes and orders" },
          { label: "Category", value: base.category, meaning: "Groups items for reports" },
          { label: "Unit · Unit cost", value: `${base.unit} · ₹${base.cost}`, meaning: "Turns every gram used or wasted into money" },
          { label: "Par level", value: `${par} ${base.unit}`, meaning: "How much you normally like to keep" },
          { label: "Safety stock", value: `${safety} ${base.unit}`, meaning: "Below this, Tray warns you before you run out" },
          { label: "Shelf life · Storage", value: `${base.life} days · ${base.storage}`, meaning: "Predicts spoilage and expiry alerts" },
          { label: "Opening stock", value: `${initial} ${base.unit}`, meaning: "Starting quantity on hand" },
        ],
        commit: async () => {
          await post("/api/v1/ingredients", {
            restaurantId,
            name,
            category: base.category,
            unit: base.unit,
            unitCost: base.cost,
            parLevel: par,
            safetyStock: safety,
            shelfLifeDays: base.life,
            storageType: base.storage,
            supplierName: "Sample Supplier",
            initialQuantity: initial,
          });
          return `${name} added to the catalog`;
        },
      };
    },
  },

  menu: {
    heading: { en: "Generating synthetic sales history", te: "సింథటిక్ అమ్మకాల డేటా తయారీ", hi: "सिंथेटिक बिक्री डेटा बना रहा हूँ" },
    speech: {
      en: "Forecasting needs history, so I'll create synthetic sales data: fourteen days for one dish, with how many plates were prepared and how many were sold, and busier weekends — just like a real restaurant. The gap between prepared and sold is your overproduction. This synthetic history is exactly what the forecasting model trains on in the next step.",
      te: "ఫోర్‌కాస్టింగ్‌కి పాత డేటా కావాలి, అందుకే నేను సింథటిక్ అమ్మకాల డేటా తయారు చేస్తాను: ఒక వంటకానికి పద్నాలుగు రోజులు — ఎన్ని ప్లేట్లు తయారు చేశారు, ఎన్ని అమ్ముడయ్యాయి, వీకెండ్లలో ఎక్కువ రద్దీ — అచ్చం నిజమైన రెస్టారెంట్ లాగే. తయారు చేసినదానికీ అమ్మినదానికీ మధ్య తేడానే ఓవర్‌ప్రొడక్షన్. తర్వాతి దశలో ఫోర్‌కాస్టింగ్ మోడల్ ఈ సింథటిక్ డేటాతోనే నేర్చుకుంటుంది.",
      hi: "फ़ोरकास्टिंग को पुराना डेटा चाहिए, इसलिए मैं सिंथेटिक बिक्री डेटा बनाता हूँ: एक डिश के चौदह दिन — कितनी प्लेटें बनीं, कितनी बिकीं, और वीकेंड पर ज़्यादा भीड़ — बिल्कुल असली रेस्टोरेंट की तरह। बनी और बिकी प्लेटों का अंतर ही ओवरप्रोडक्शन है। अगले चरण में फ़ोरकास्टिंग मॉडल इसी सिंथेटिक डेटा से सीखता है।",
    },
    async plan({ restaurantId }) {
      const item = await firstMenuItem(restaurantId);
      if (!item) {
        return { fields: [{ label: "Dish", value: "— no dishes yet —", meaning: "Add a dish with Add Menu Item to log its sales." }] };
      }
      const base = Math.round(rand(35, 55));
      const days = Array.from({ length: 14 }, (_, i) => {
        const date = isoDate(-(14 - i));
        const dow = new Date(date + "T12:00:00").getDay();
        const weekend = dow === 0 || dow === 6;
        const sold = Math.max(5, Math.round(base * (weekend ? 1.35 : 1) + rand(-6, 6)));
        const prepared = sold + Math.round(rand(2, 9));
        return { date, sold, prepared };
      });
      const avgSold = Math.round(days.reduce((s, d) => s + d.sold, 0) / days.length);
      const avgOver = Math.round(days.reduce((s, d) => s + d.prepared - d.sold, 0) / days.length);
      return {
        fields: [
          { label: "Dish", value: item.name, meaning: "The menu item the sales belong to" },
          { label: "Service dates", value: `${days[0].date} → ${days[13].date}`, meaning: "14 days of history (the model's time axis)" },
          { label: "Quantity sold", value: `~${avgSold} plates/day`, meaning: "Real demand — the value the model learns to predict" },
          { label: "Quantity prepared", value: `sold + ~${avgOver}`, meaning: "Prepared minus sold = overproduction" },
          { label: "Weekend boost", value: "+35% Sat/Sun", meaning: "A weekly pattern for the model to discover" },
        ],
        commit: async () => {
          const results = await Promise.allSettled(
            days.map((d) =>
              post("/api/v1/menu", {
                restaurantId,
                kind: "meal_record",
                menuItemId: item.id,
                serviceDate: d.date,
                mealPeriod: "lunch",
                quantityPrepared: d.prepared,
                quantitySold: d.sold,
                specialEvent: DEMO_TAG,
              })
            )
          );
          const ok = results.filter((r) => r.status === "fulfilled").length;
          if (ok === 0) {
            const first = results[0];
            throw new Error(first?.status === "rejected" ? String((first.reason as Error)?.message) : "Nothing saved");
          }
          return `${ok} days of synthetic sales logged for ${item.name}`;
        },
      };
    },
  },

  forecasting: {
    heading: { en: "Training the forecast", te: "ఫోర్‌కాస్ట్ మోడల్ రన్ చేస్తున్నా", hi: "फ़ोरकास्ट मॉडल चला रहा हूँ" },
    model: {
      name: "XGBoost (gradient-boosted trees)",
      how: "Builds many small decision trees; each new tree corrects the errors of the previous ones.",
      why: "Learns weekly patterns from small restaurant datasets fast, and reports its error (MAE) honestly.",
    },
    speech: {
      en: "Now I run the forecast. The data parts are: the date, the day of the week, a weekend flag, holidays, and the sales from the last seven and fourteen days — called lag features. Why XGBoost? It's a gradient-boosted decision tree model: it builds many small trees, each one fixing the mistakes of the last, so it learns weekly patterns from small restaurant data quickly, and it shows its accuracy as the mean absolute error. If there isn't enough history, it says so honestly instead of guessing.",
      te: "ఇప్పుడు ఫోర్‌కాస్ట్ రన్ చేస్తాను. డేటాలో భాగాలు: తేదీ, వారంలో ఏ రోజు, వీకెండా కాదా, పండుగలు, ఇంకా గత ఏడు, పద్నాలుగు రోజుల అమ్మకాలు — వీటిని ల్యాగ్ ఫీచర్లు అంటారు. XGBoost ఎందుకు? ఇది గ్రేడియంట్ బూస్టెడ్ డెసిషన్ ట్రీ మోడల్: చాలా చిన్న ట్రీలు కడుతుంది, ప్రతిదీ ముందుదాని తప్పుల్ని సరిదిద్దుతుంది. అందుకే చిన్న రెస్టారెంట్ డేటా నుంచి కూడా వారపు ప్యాటర్న్లు త్వరగా నేర్చుకుంటుంది, దాని ఖచ్చితత్వాన్ని మీన్ అబ్సల్యూట్ ఎర్రర్‌గా చూపిస్తుంది. డేటా సరిపోకపోతే, ఊహించకుండా నిజాయితీగా చెప్తుంది.",
      hi: "अब मैं फ़ोरकास्ट चलाता हूँ। डेटा के हिस्से हैं: तारीख़, हफ़्ते का दिन, वीकेंड है या नहीं, छुट्टियाँ, और पिछले सात और चौदह दिनों की बिक्री — इन्हें लैग फ़ीचर कहते हैं। XGBoost क्यों? यह ग्रेडिएंट बूस्टेड डिसीज़न ट्री मॉडल है: यह कई छोटे ट्री बनाता है, और हर ट्री पिछले की ग़लतियाँ सुधारता है। इसलिए छोटे रेस्टोरेंट डेटा से भी हफ़्ते के पैटर्न जल्दी सीख लेता है, और अपनी सटीकता मीन एब्सोल्यूट एरर के रूप में दिखाता है। डेटा कम हो, तो अंदाज़ा लगाने के बजाय साफ़ बता देता है।",
    },
    async plan({ restaurantId }) {
      return {
        fields: [
          { label: "Target", value: "quantity_sold", meaning: "What the model predicts: plates per dish per day" },
          { label: "Calendar features", value: "date, day of week, weekend, holiday", meaning: "Capture weekly and festival patterns" },
          { label: "Lag features", value: "sales 7 & 14 days ago", meaning: "Recent demand is the strongest signal" },
          { label: "Horizon", value: "7 days", meaning: "How far ahead to forecast (7, 14 or 30)" },
          { label: "Accuracy metric", value: "MAE / RMSE", meaning: "Average plates the forecast is off by" },
        ],
        commit: async () => {
          const json = await post<{ forecast?: { insufficient_data?: boolean; data_points_used?: number } }>(
            "/api/v1/forecasting/generate",
            { restaurantId, horizonDays: 7 }
          );
          const f = json.forecast;
          return f?.insufficient_data
            ? `Forecast saved — flagged as low-history (${f.data_points_used ?? 0} data points)`
            : `7-day forecast generated from ${f?.data_points_used ?? "the"} data points`;
        },
      };
    },
  },

  prep_planner: {
    heading: { en: "Optimizing tomorrow's prep", te: "రేపటి ప్రిప్ ఆప్టిమైజ్ చేస్తున్నా", hi: "कल की तैयारी ऑप्टिमाइज़ कर रहा हूँ" },
    model: {
      name: "Linear programming (SciPy linprog)",
      how: "Finds the portion counts that best match demand while obeying hard limits.",
      why: "Guarantees you never plan more than your stock allows, and trims dishes that usually come back.",
    },
    speech: {
      en: "Next I generate tomorrow's prep plan. The inputs are the forecast servings, each recipe's ingredients per serving, the stock on hand, and each dish's past leftover rate. Why linear programming? It's an optimizer that finds the best number of portions under hard limits — never use more stock than you have, cover the forecast demand, and cut the portions that usually come back as waste. You can still change and approve every number.",
      te: "ఇప్పుడు రేపటి ప్రిప్ ప్లాన్ తయారు చేస్తాను. ఇన్‌పుట్‌లు: అంచనా వేసిన సర్వింగ్స్, ప్రతి రెసిపీకి ఒక్క సర్వింగ్‌కి కావాల్సిన పదార్థాలు, ఉన్న స్టాక్, ప్రతి వంటకం పాత మిగులు రేటు. లీనియర్ ప్రోగ్రామింగ్ ఎందుకు? ఇది ఒక ఆప్టిమైజర్ — కఠినమైన పరిమితుల్లో ఉత్తమ పోర్షన్ల సంఖ్యను కనుగొంటుంది: ఉన్న స్టాక్ కంటే ఎక్కువ వాడదు, అంచనా డిమాండ్‌ని కవర్ చేస్తుంది, సాధారణంగా వృథా అయ్యే పోర్షన్లను తగ్గిస్తుంది. ప్రతి సంఖ్యనీ మీరు మార్చి ఆమోదించవచ్చు.",
      hi: "अब मैं कल का प्रेप प्लान बनाता हूँ। इनपुट हैं: अनुमानित सर्विंग्स, हर रेसिपी में प्रति सर्विंग सामग्री, मौजूदा स्टॉक, और हर डिश का पुराना बचा-खुचा रेट। लीनियर प्रोग्रामिंग क्यों? यह एक ऑप्टिमाइज़र है जो सख़्त सीमाओं में सबसे अच्छी पोर्शन संख्या निकालता है — मौजूद स्टॉक से ज़्यादा इस्तेमाल नहीं, अनुमानित माँग पूरी, और जो पोर्शन अक्सर बर्बाद होते हैं उन्हें कम। हर संख्या आप बदल कर मंज़ूर कर सकते हैं।",
    },
    async plan({ restaurantId }) {
      const planDate = isoDate(1);
      return {
        fields: [
          { label: "Forecast servings", value: "from the 7-day forecast", meaning: "Demand the plan must cover" },
          { label: "Recipe quantities", value: "ingredient per serving", meaning: "Converts portions into stock needed" },
          { label: "Stock on hand", value: "live inventory", meaning: "Hard limit — can't cook what you don't have" },
          { label: "Leftover rate", value: "past waste % per dish", meaning: "Trims dishes that usually come back" },
          { label: "Plan date · Meal", value: `${planDate} · all day`, meaning: "Which service the plan is for" },
        ],
        commit: async () => {
          const json = await post<{ plan?: { preparation_plan_items?: unknown[] } }>("/api/v1/preparation-planner", {
            restaurantId,
            action: "generate",
            planDate,
            mealPeriod: "all_day",
          });
          const n = json.plan?.preparation_plan_items?.length ?? 0;
          return `Prep plan for ${planDate} created with ${n} dish${n === 1 ? "" : "es"}`;
        },
      };
    },
  },

  waste_logging: {
    heading: { en: "Logging a sample waste entry", te: "శాంపిల్ వేస్ట్ ఎంట్రీ నమోదు", hi: "सैंपल वेस्ट एंट्री दर्ज कर रहा हूँ" },
    speech: {
      en: "Watch me log a sample waste entry. The dish links the waste to a menu item. The category says why it was wasted — here, plate leftover. The weight in kilograms and the servings wasted measure how much, and the meal period tells me when. The cost is calculated from the dish's real ingredient cost. These records feed the dashboard, the anomaly detector and the reports.",
      te: "ఇప్పుడు ఒక శాంపిల్ వేస్ట్ ఎంట్రీ నమోదు చేస్తాను చూడండి. వంటకం — వృథాని మెనూ ఐటమ్‌కి కలుపుతుంది. కేటగిరీ — ఎందుకు వృథా అయిందో చెప్తుంది, ఇక్కడ ప్లేట్‌లో మిగిలింది. కిలోల్లో బరువు, వృథా అయిన సర్వింగ్స్ — ఎంత అని కొలుస్తాయి, మీల్ పీరియడ్ — ఎప్పుడు అని చెప్తుంది. ఖర్చు వంటకం అసలు పదార్థాల ధర నుంచి లెక్కిస్తుంది. ఈ రికార్డులే డాష్‌బోర్డ్, అనామలీ డిటెక్టర్, రిపోర్ట్‌లకు ఆధారం.",
      hi: "देखिए, मैं एक सैंपल वेस्ट एंट्री दर्ज करता हूँ। डिश बर्बादी को मेन्यू आइटम से जोड़ती है। कैटेगरी बताती है कि क्यों बर्बाद हुआ — यहाँ, प्लेट में बचा। किलो में वज़न और बर्बाद सर्विंग्स बताते हैं कितना, और मील पीरियड बताता है कब। लागत डिश की असली सामग्री लागत से निकलती है। यही रिकॉर्ड डैशबोर्ड, एनॉमली डिटेक्टर और रिपोर्ट्स को चलाते हैं।",
    },
    async plan({ restaurantId }) {
      const item = await firstMenuItem(restaurantId);
      const servings = Math.round(rand(2, 6));
      const kg = Number((servings * rand(0.18, 0.3)).toFixed(2));
      const cost = Number((servings * (item?.costPerServing || 45)).toFixed(2));
      return {
        fields: [
          { label: "Dish", value: item?.name || "Unassigned", meaning: "Links waste to the menu item (and its recipe cost)" },
          { label: "Category", value: "plate_leftover", meaning: "Why: plate leftover, prep trim, spoilage, overproduction…" },
          { label: "Weight", value: `${kg} kg`, meaning: "How much was thrown away" },
          { label: "Servings wasted", value: String(servings), meaning: "Same amount in portions" },
          { label: "Meal period", value: "lunch", meaning: "When it happened" },
          { label: "Estimated cost", value: `₹${cost}`, meaning: "Servings × cost per serving" },
        ],
        commit: async () => {
          await post("/api/v1/waste", {
            restaurantId,
            menuItemId: item?.id ?? null,
            wasteCategory: "plate_leftover",
            quantityWastedKg: kg,
            estimatedCost: cost,
            servingsWasted: servings,
            mealPeriod: "lunch",
            reasonNotes: DEMO_TAG,
            source: "manual",
          });
          return `${kg} kg of plate leftover logged (₹${cost})`;
        },
      };
    },
  },

  ai_vision: {
    heading: { en: "Scanning a synthetic plate photo", te: "సింథటిక్ ప్లేట్ ఫోటో స్కాన్", hi: "सिंथेटिक प्लेट फ़ोटो स्कैन" },
    model: {
      name: "YOLOv8 + OpenCV + Gemini Vision",
      how: "YOLO finds the plate and food, OpenCV measures leftover pixels, Gemini names the food.",
      why: "Fast enough for every plate, and the confidence score tells staff when to double-check.",
    },
    speech: {
      en: "Now I'll scan a synthetic plate photo — you can also tap Take Photo to use your camera. First, YOLO, a real-time object detector, finds the food items and the plate. Then OpenCV segments the leftover pixels to estimate the leftover percentage. Gemini names the food category. If you entered a calibrated tray weight, the percentage becomes grams. Why YOLO? It's fast enough to run on every plate, and the confidence score tells staff when to double-check. Nothing is saved to the waste ledger until a person verifies it.",
      te: "ఇప్పుడు ఒక సింథటిక్ ప్లేట్ ఫోటోని స్కాన్ చేస్తాను — మీరు టేక్ ఫోటో నొక్కి మీ కెమెరాతో కూడా తీయొచ్చు. ముందుగా YOLO అనే రియల్-టైమ్ ఆబ్జెక్ట్ డిటెక్టర్ ప్లేట్‌ని, ఆహారాన్ని గుర్తిస్తుంది. తర్వాత OpenCV మిగిలిన ఆహారం పిక్సెల్స్‌ని వేరు చేసి, ఎంత శాతం మిగిలిందో అంచనా వేస్తుంది. జెమినై ఆహారం రకాన్ని చెప్తుంది. మీరు ట్రే బరువు ఇచ్చి ఉంటే, ఆ శాతం గ్రాములుగా మారుతుంది. YOLO ఎందుకు? ప్రతి ప్లేట్‌కీ రన్ చేసేంత వేగంగా ఉంటుంది, కాన్ఫిడెన్స్ స్కోర్ ఎప్పుడు మళ్ళీ చెక్ చేయాలో సిబ్బందికి చెప్తుంది. ఒక మనిషి వెరిఫై చేసే వరకు ఏదీ వేస్ట్ రికార్డులో సేవ్ కాదు.",
      hi: "अब मैं एक सिंथेटिक प्लेट फ़ोटो स्कैन करता हूँ — आप टेक फ़ोटो दबाकर अपने कैमरे से भी फ़ोटो ले सकते हैं। पहले YOLO, एक रियल-टाइम ऑब्जेक्ट डिटेक्टर, प्लेट और खाने को पहचानता है। फिर OpenCV बचे हुए खाने के पिक्सेल अलग करके बचा प्रतिशत निकालता है। जेमिनी खाने की कैटेगरी बताता है। अगर आपने ट्रे का वज़न दिया है, तो प्रतिशत ग्राम में बदल जाता है। YOLO क्यों? यह हर प्लेट पर चलने लायक तेज़ है, और कॉन्फ़िडेंस स्कोर बताता है कि स्टाफ़ को कब दोबारा जाँचना है। जब तक कोई इंसान वेरिफ़ाई न करे, वेस्ट रिकॉर्ड में कुछ सेव नहीं होता।",
    },
    async plan({ restaurantId }) {
      const trayGrams = Math.round(rand(450, 650));
      return {
        fields: [
          { label: "Image", value: "synthetic plate (640×640 JPEG)", meaning: "Top-down photo — the model's input" },
          { label: "Detected items", value: "rice, curry, dal…", meaning: "YOLO bounding boxes with confidence" },
          { label: "Leftover %", value: "OpenCV segmentation", meaning: "Food pixels ÷ plate pixels" },
          { label: "Calibrated tray weight", value: `${trayGrams} g`, meaning: "Turns leftover % into grams" },
          { label: "Confidence", value: "0–100%", meaning: "Low confidence ⇒ staff must verify" },
        ],
        commit: async () => {
          const file = await syntheticPlatePhoto();
          const fd = new FormData();
          fd.append("restaurantId", restaurantId);
          fd.append("file", file);
          fd.append("calibratedPlateAreaGrams", String(trayGrams));
          const json = await api<{ image?: TourVisionDetail["image"] & { estimated_leftover_percentage?: number | null } }>(
            "/api/v1/ai/vision/analyze",
            { method: "POST", body: fd }
          );
          const image = json.image ?? null;
          window.dispatchEvent(new CustomEvent<TourVisionDetail>(TOUR_VISION_EVENT, { detail: { file, image } }));
          const pct = image?.estimated_leftover_percentage;
          return pct != null ? `Scan done: about ${pct}% left on the plate — waiting for staff verification` : "Scan done — waiting for staff verification";
        },
      };
    },
  },

  dashboard: {
    heading: { en: "The parts of your data", te: "మీ డేటాలోని భాగాలు", hi: "आपके डेटा के हिस्से" },
    speech: {
      en: "Here are the parts of the data on this dashboard. Total waste in kilograms and money lost come from the waste records. Meals prepared versus served come from the daily sales log. Inventory health comes from stock levels against safety stock. Every chart is just these same records grouped by day, by dish or by reason — including the sample data I just added.",
      te: "ఈ డాష్‌బోర్డ్‌లో డేటా భాగాలు ఇవి. మొత్తం వృథా కిలోల్లో, పోయిన డబ్బు — వేస్ట్ రికార్డుల నుంచి. తయారు చేసిన వర్సెస్ సర్వ్ చేసిన భోజనాలు — రోజువారీ అమ్మకాల లాగ్ నుంచి. ఇన్వెంటరీ ఆరోగ్యం — సేఫ్టీ స్టాక్‌తో పోల్చిన స్టాక్ స్థాయిల నుంచి. ప్రతి చార్ట్ ఇవే రికార్డుల్ని రోజు వారీగా, వంటకం వారీగా, కారణం వారీగా కలిపి చూపిస్తుంది — నేను ఇప్పుడే జోడించిన శాంపిల్ డేటాతో సహా.",
      hi: "इस डैशबोर्ड पर डेटा के हिस्से ये हैं। कुल बर्बादी किलो में और नुकसान — वेस्ट रिकॉर्ड से। बने बनाम परोसे गए खाने — रोज़ की बिक्री लॉग से। इन्वेंटरी की सेहत — सेफ़्टी स्टॉक के मुकाबले स्टॉक स्तर से। हर चार्ट इन्हीं रिकॉर्ड को दिन, डिश या वजह के हिसाब से जोड़कर दिखाता है — अभी जोड़े गए सैंपल डेटा समेत।",
    },
    async plan() {
      return {
        fields: [
          { label: "Waste records", value: "kg · ₹ · category · dish · time", meaning: "Total waste, money lost, most-wasted dishes" },
          { label: "Meal records", value: "prepared · sold · date", meaning: "Prepared vs served chart, forecasting history" },
          { label: "Inventory", value: "on hand · safety stock · expiry", meaning: "Inventory health and low-stock alerts" },
          { label: "AI outputs", value: "forecasts · plans · anomalies", meaning: "Model results shown beside your data" },
        ],
      };
    },
  },

  ai_insights: {
    heading: { en: "Running the anomaly scan", te: "అనామలీ స్కాన్ రన్ చేస్తున్నా", hi: "एनॉमली स्कैन चला रहा हूँ" },
    model: {
      name: "Isolation Forest + Gemini",
      how: "Randomly splits the data; unusual days get isolated in fewer splits and score as anomalies.",
      why: "Needs no labelled examples of 'bad days' — perfect for a new kitchen's data.",
    },
    speech: {
      en: "Now I run the anomaly scan. It looks at daily waste in kilograms, waste cost, the gap between prepared and served meals, and stock adjustments. Why Isolation Forest? It finds unusual days without needing labelled examples — odd days are easier to isolate from the rest, so they get a high anomaly score. Gemini then turns the findings into plain-language recommendations, which wait in the Decision Center for your approval.",
      te: "ఇప్పుడు అనామలీ స్కాన్ రన్ చేస్తాను. ఇది రోజువారీ వృథా కిలోలు, వృథా ఖర్చు, తయారు చేసిన, సర్వ్ చేసిన భోజనాల మధ్య తేడా, స్టాక్ సర్దుబాట్లు చూస్తుంది. ఐసొలేషన్ ఫారెస్ట్ ఎందుకు? లేబుల్ చేసిన ఉదాహరణలు అవసరం లేకుండానే అసాధారణ రోజుల్ని కనుగొంటుంది — విచిత్రమైన రోజుల్ని మిగతావాటి నుంచి వేరు చేయడం సులభం, అందుకే వాటికి ఎక్కువ అనామలీ స్కోర్ వస్తుంది. తర్వాత జెమినై వాటిని సులభమైన మాటల్లో సూచనలుగా మారుస్తుంది, అవి మీ ఆమోదం కోసం డెసిషన్ సెంటర్‌లో వేచి ఉంటాయి.",
      hi: "अब मैं एनॉमली स्कैन चलाता हूँ। यह रोज़ की बर्बादी किलो में, बर्बादी की लागत, बने और परोसे खाने का अंतर, और स्टॉक एडजस्टमेंट देखता है। आइसोलेशन फ़ॉरेस्ट क्यों? इसे लेबल किए उदाहरणों की ज़रूरत नहीं — अजीब दिनों को बाक़ी दिनों से अलग करना आसान होता है, इसलिए उन्हें ऊँचा एनॉमली स्कोर मिलता है। फिर जेमिनी नतीजों को आसान भाषा के सुझावों में बदलता है, जो डिसीज़न सेंटर में आपकी मंज़ूरी का इंतज़ार करते हैं।",
    },
    async plan({ restaurantId }) {
      return {
        fields: [
          { label: "Daily waste", value: "kg per day", meaning: "Spikes = possible over-prep or a bad batch" },
          { label: "Waste cost", value: "₹ per day", meaning: "Weights anomalies by money lost" },
          { label: "Prepared − served", value: "plates per day", meaning: "Overproduction gaps" },
          { label: "Stock adjustments", value: "size · reason", meaning: "Unusual stock drops" },
          { label: "Anomaly score", value: "0 → 1", meaning: "Higher = more unusual (no blame, just a flag)" },
        ],
        commit: async () => {
          const json = await post<{ anomaliesDetected?: number; recommendationsCreated?: number }>(
            "/api/v1/ai/insights/generate",
            { restaurantId, mode: "anomalies" }
          );
          return `Scan finished: ${json.anomaliesDetected ?? 0} anomal${json.anomaliesDetected === 1 ? "y" : "ies"} found`;
        },
      };
    },
  },
};

export function demoClipId(stepId: string, lang: AppLanguage) {
  return `tour-${lang}-${stepId}-data`;
}
