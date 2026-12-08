import type { AppLanguage } from "@/lib/i18n/languages";

export type TourGesture = "wave" | "point" | "nod" | "idle";

/** Where the robot floats to in the realistic kitchen photo (see RealisticKitchen). */
export type KitchenSpot =
  | "station"
  | "fridge"
  | "shelves"
  | "island"
  | "stove"
  | "plates"
  | "rightShelves"
  | "front"
  | "plants";

type Localized = Record<AppLanguage, string>;

export interface TourStepConfig {
  id: string;
  stepNumber: number;
  kind: "intro" | "overview" | "feature" | "outro";
  /** 1-based feature number for kind === "feature" */
  featureNumber?: number;
  title: Localized;
  speech: Localized;
  /** Spot in the realistic kitchen the robot moves to */
  spot: KitchenSpot;
  /** Page the tour opens automatically while this step is narrated */
  route?: string;
  /** Opens the AI Assistant panel during this step */
  opensAiPanel?: boolean;
  // ---- 3D kitchen mode ----
  objectId:
    | "robot_station"
    | "refrigerator"
    | "shelves"
    | "prep_island"
    | "return_counter"
    | "waste_bins"
    | "analytics_screen";
  gesture: TourGesture;
  robotPosition: [number, number, number];
  focusTarget: [number, number, number];
}

const STATION_3D = {
  objectId: "robot_station" as const,
  robotPosition: [4.2, 0.45, 2.2] as [number, number, number],
  focusTarget: [4.2, 1.3, 2.2] as [number, number, number],
};
const FRIDGE_3D = {
  objectId: "refrigerator" as const,
  robotPosition: [-3.2, 0.45, 0.2] as [number, number, number],
  focusTarget: [-4.6, 1.4, -0.6] as [number, number, number],
};
const SHELVES_3D = {
  objectId: "shelves" as const,
  robotPosition: [-2.0, 0.45, -2.0] as [number, number, number],
  focusTarget: [-3.0, 1.6, -3.4] as [number, number, number],
};
const ISLAND_3D = {
  objectId: "prep_island" as const,
  robotPosition: [0.0, 0.45, 1.8] as [number, number, number],
  focusTarget: [0.0, 1.0, 0.3] as [number, number, number],
};
const RETURN_3D = {
  objectId: "return_counter" as const,
  robotPosition: [1.9, 0.45, -1.2] as [number, number, number],
  focusTarget: [2.6, 1.1, -2.2] as [number, number, number],
};
const BINS_3D = {
  objectId: "waste_bins" as const,
  robotPosition: [-1.4, 0.45, 2.2] as [number, number, number],
  focusTarget: [-2.2, 0.7, 2.5] as [number, number, number],
};
const SCREEN_3D = {
  objectId: "analytics_screen" as const,
  robotPosition: [0.3, 0.45, -2.2] as [number, number, number],
  focusTarget: [0.3, 2.3, -3.7] as [number, number, number],
};

type FeatureInput = Omit<TourStepConfig, "stepNumber" | "kind" | "featureNumber">;

const INTRO: Omit<TourStepConfig, "stepNumber"> = {
  id: "intro",
  kind: "intro",
  spot: "front",
  gesture: "wave",
  ...STATION_3D,
  title: { en: "Why TrayTrack exists", te: "ట్రేట్రాక్ ఎందుకు?", hi: "ट्रेट्रैक क्यों?" },
  speech: {
    en: "Hi {name}, I'm Tray, your AI kitchen assistant at {restaurant}. Let me first tell you why TrayTrack exists. Restaurants throw away a huge amount of food every day — oversized portions, plates coming back half-eaten, and ingredients that expire before anyone uses them. Most kitchens still track this in notebooks or Excel, so nobody really knows where the money is going. TrayTrack fixes that: it measures your waste, predicts how much to cook, and tells you exactly what to change — saving money and helping the planet.",
    te: "నమస్తే {name}! నేను ట్రే, {restaurant} లో మీ AI కిచెన్ అసిస్టెంట్‌ని. ట్రేట్రాక్ ఎందుకు తయారు చేశామో ముందు చెప్తాను. రెస్టారెంట్లలో ప్రతిరోజూ చాలా ఆహారం వృథా అవుతుంది — పెద్ద పోర్షన్లు, సగం తిని వదిలేసిన ప్లేట్లు, వాడకముందే పాడైపోయే పదార్థాలు. చాలా కిచెన్లు ఇప్పటికీ ఇవన్నీ నోట్‌బుక్‌లో లేదా ఎక్సెల్‌లో రాస్తాయి, అందుకే డబ్బు ఎక్కడ పోతుందో ఎవరికీ సరిగ్గా తెలియదు. ట్రేట్రాక్ మీ వృథాను కొలుస్తుంది, ఎంత వండాలో ముందే అంచనా వేస్తుంది, ఏం మార్చాలో స్పష్టంగా చెప్తుంది — దాంతో డబ్బు ఆదా అవుతుంది, పర్యావరణానికీ మంచిది.",
    hi: "नमस्ते {name}! मैं ट्रे हूँ, {restaurant} में आपका AI किचन असिस्टेंट। पहले बताता हूँ कि ट्रेट्रैक क्यों बनाया गया। रेस्टोरेंट में हर दिन बहुत सारा खाना बर्बाद होता है — बड़े पोर्शन, आधी खाई हुई प्लेटें, और ऐसी सामग्री जो इस्तेमाल से पहले ही ख़राब हो जाती है। ज़्यादातर किचन आज भी यह सब रजिस्टर या एक्सेल में लिखते हैं, इसलिए किसी को पता नहीं चलता कि पैसा कहाँ जा रहा है। ट्रेट्रैक आपकी बर्बादी को मापता है, पहले से बताता है कि कितना पकाना है, और साफ़ बताता है कि क्या बदलना है — इससे पैसा बचता है और पर्यावरण भी सुरक्षित रहता है।",
  },
};

const OVERVIEW: Omit<TourStepConfig, "stepNumber"> = {
  id: "overview",
  kind: "overview",
  spot: "station",
  gesture: "point",
  ...STATION_3D,
  title: { en: "{count} features", te: "{count} ఫీచర్లు", hi: "{count} फ़ीचर" },
  speech: {
    en: "TrayTrack has {count} features, and I'll show you every one of them, one by one. Watch me move around the kitchen — the fridge is your inventory, the shelves are your ingredients, the island is your prep planner, and my station is where all the AI lives. Let's go!",
    te: "ట్రేట్రాక్‌లో మొత్తం {count} ఫీచర్లు ఉన్నాయి, ఒక్కొక్కటిగా అన్నీ చూపిస్తాను. నేను కిచెన్‌లో తిరుగుతుంటే చూడండి — ఫ్రిజ్ మీ ఇన్వెంటరీ, షెల్ఫ్‌లు మీ పదార్థాలు, ఈ ఐలాండ్ మీ ప్రిపరేషన్ ప్లానర్, నా ఈ స్టేషన్‌లోనే AI అంతా ఉంటుంది. పదండి, మొదలుపెడదాం!",
    hi: "ट्रेट्रैक में कुल {count} फ़ीचर हैं, और मैं एक-एक करके सब दिखाऊँगा। मुझे किचन में घूमते हुए देखिए — फ़्रिज आपकी इन्वेंटरी है, शेल्फ़ आपकी सामग्री, यह आइलैंड आपका प्रेप प्लानर, और मेरे स्टेशन पर सारा AI रहता है। चलिए, शुरू करते हैं!",
  },
};

/** Spots the robot hops through while the overview line is spoken. */
export const OVERVIEW_HOPS: KitchenSpot[] = ["fridge", "shelves", "island", "station"];

const FEATURES: FeatureInput[] = [
  {
    id: "inventory",
    spot: "fridge",
    route: "/inventory",
    gesture: "point",
    ...FRIDGE_3D,
    title: { en: "Smart Inventory", te: "స్మార్ట్ ఇన్వెంటరీ", hi: "स्मार्ट इन्वेंटरी" },
    speech: {
      en: "Feature one: Smart Inventory. This page shows everything in your fridge and store — how much is left, how many days it will last, what's arriving, and what's about to expire. When something drops below safety stock, the AI warns you before you run out.",
      te: "మొదటి ఫీచర్: స్మార్ట్ ఇన్వెంటరీ. మీ ఫ్రిజ్‌లో, స్టోర్‌లో ఏం ఉందో ఇక్కడ కనిపిస్తుంది — ఎంత మిగిలింది, ఇంకా ఎన్ని రోజులు సరిపోతుంది, ఏం రాబోతోంది, ఏది త్వరలో ఎక్స్‌పైర్ అవుతుంది. ఏదైనా సేఫ్టీ స్టాక్ కంటే తగ్గితే, అయిపోకముందే AI మిమ్మల్ని హెచ్చరిస్తుంది.",
      hi: "पहला फ़ीचर: स्मार्ट इन्वेंटरी। यहाँ आपके फ़्रिज और स्टोर का पूरा हाल दिखता है — कितना बचा है, कितने दिन चलेगा, क्या आने वाला है, और क्या जल्दी एक्सपायर होने वाला है। कोई चीज़ सेफ़्टी स्टॉक से नीचे जाए, तो ख़त्म होने से पहले ही AI आपको बता देता है।",
    },
  },
  {
    id: "ingredients",
    spot: "shelves",
    route: "/ingredients",
    gesture: "point",
    ...SHELVES_3D,
    title: { en: "Ingredient Catalog", te: "ఇంగ్రీడియంట్ కాటలాగ్", hi: "इंग्रीडिएंट कैटलॉग" },
    speech: {
      en: "Feature two: the Ingredient Catalog. Every ingredient with its unit cost, storage type, par level and safety stock. Get these right once, and every cost and forecast in TrayTrack becomes accurate.",
      te: "రెండో ఫీచర్: ఇంగ్రీడియంట్ కాటలాగ్. ప్రతి పదార్థం ధర, ఎక్కడ నిల్వ ఉంచాలి, ఎప్పుడూ ఎంత ఉండాలి — అన్నీ ఇక్కడే. ఇవి ఒక్కసారి సరిగ్గా పెడితే, ట్రేట్రాక్‌లో ప్రతి లెక్కా, ప్రతి అంచనా ఖచ్చితంగా వస్తుంది.",
      hi: "दूसरा फ़ीचर: इंग्रीडिएंट कैटलॉग। हर सामग्री की कीमत, स्टोरेज, पार लेवल और सेफ़्टी स्टॉक — सब यहीं। इन्हें एक बार सही भर दीजिए, फिर ट्रेट्रैक का हर हिसाब और हर अनुमान सटीक आएगा।",
    },
  },
  {
    id: "menu",
    spot: "stove",
    route: "/menu",
    gesture: "nod",
    ...ISLAND_3D,
    title: { en: "Menu & Recipes", te: "మెనూ & రెసిపీస్", hi: "मेन्यू और रेसिपी" },
    speech: {
      en: "Feature three: Menu and Recipes. Add your dishes, link ingredients to each recipe, and log how many plates you prepared and sold every day. TrayTrack then works out the real cost of every plate and which dishes lose you money.",
      te: "మూడో ఫీచర్: మెనూ అండ్ రెసిపీస్. మీ వంటకాలు జోడించి, ప్రతి రెసిపీకి పదార్థాలు లింక్ చేసి, రోజూ ఎన్ని ప్లేట్లు తయారు చేశారో, ఎన్ని అమ్మారో నమోదు చేయండి. దాంతో ప్రతి ప్లేట్ అసలు ఖర్చు ఎంతో, ఏ వంటకం నష్టం తెస్తుందో ట్రేట్రాక్ లెక్క కడుతుంది.",
      hi: "तीसरा फ़ीचर: मेन्यू और रेसिपी। अपनी डिश जोड़िए, हर रेसिपी से सामग्री लिंक कीजिए, और रोज़ कितनी प्लेटें बनीं और कितनी बिकीं, यह दर्ज कीजिए। फिर ट्रेट्रैक हर प्लेट की असली लागत और घाटे वाली डिश निकाल देता है।",
    },
  },
  {
    id: "forecasting",
    spot: "rightShelves",
    route: "/forecasting",
    gesture: "nod",
    ...SCREEN_3D,
    title: { en: "Demand Forecasting", te: "డిమాండ్ ఫోర్‌కాస్టింగ్", hi: "डिमांड फ़ोरकास्टिंग" },
    speech: {
      en: "Feature four: Demand Forecasting. A machine-learning model called XGBoost studies your past sales — weekdays, weekends, trends — and predicts how many plates of each dish you'll sell over the next 7, 14 or 30 days.",
      te: "నాలుగో ఫీచర్: డిమాండ్ ఫోర్‌కాస్టింగ్. XGBoost అనే మెషిన్ లెర్నింగ్ మోడల్ మీ పాత అమ్మకాలను — వారం రోజులు, వీకెండ్లు, ట్రెండ్లు — చదివి, రాబోయే 7, 14 లేదా 30 రోజుల్లో ఏ వంటకం ఎన్ని ప్లేట్లు అమ్ముడవుతుందో ముందే చెప్తుంది.",
      hi: "चौथा फ़ीचर: डिमांड फ़ोरकास्टिंग। XGBoost नाम का मशीन लर्निंग मॉडल आपकी पुरानी बिक्री — हफ़्ते के दिन, वीकेंड, ट्रेंड — पढ़कर बताता है कि अगले 7, 14 या 30 दिनों में हर डिश की कितनी प्लेटें बिकेंगी।",
    },
  },
  {
    id: "prep_planner",
    spot: "island",
    route: "/preparation-planner",
    gesture: "point",
    ...ISLAND_3D,
    title: { en: "Preparation Planner", te: "ప్రిపరేషన్ ప్లానర్", hi: "प्रिपरेशन प्लानर" },
    speech: {
      en: "Feature five: the Preparation Planner. Using that forecast and your live stock, an optimizer tells the kitchen exactly how many portions of each dish to prep today — enough to serve everyone, without cooking food that ends up in the bin.",
      te: "ఐదో ఫీచర్: ప్రిపరేషన్ ప్లానర్. ఆ అంచనా, మీ దగ్గర ఉన్న స్టాక్ చూసి, ఈరోజు ఏ వంటకం ఎన్ని పోర్షన్లు సిద్ధం చేయాలో ఆప్టిమైజర్ ఖచ్చితంగా చెప్తుంది — అందరికీ సరిపోయేంత, కానీ చెత్తబుట్టలోకి వెళ్ళేంత ఎక్కువ కాదు.",
      hi: "पाँचवाँ फ़ीचर: प्रिपरेशन प्लानर। उसी अनुमान और आपके मौजूदा स्टॉक से ऑप्टिमाइज़र बताता है कि आज हर डिश के कितने पोर्शन तैयार करने हैं — सबके लिए काफ़ी, पर इतना नहीं कि कूड़ेदान में जाए।",
    },
  },
  {
    id: "waste_logging",
    spot: "front",
    route: "/waste",
    gesture: "point",
    ...RETURN_3D,
    title: { en: "Waste Logging", te: "వేస్ట్ లాగింగ్", hi: "वेस्ट लॉगिंग" },
    speech: {
      en: "Feature six: Waste Logging. When plates come back or food is thrown out, log it here — the dish, the weight, and the reason: plate leftover, prep trim, spoilage or overproduction. The cost is calculated automatically.",
      te: "ఆరో ఫీచర్: వేస్ట్ లాగింగ్. ప్లేట్లు తిరిగి వచ్చినప్పుడు లేదా ఆహారం పారేసినప్పుడు ఇక్కడ నమోదు చేయండి — ఏ వంటకం, ఎంత బరువు, ఎందుకు: ప్లేట్‌లో మిగిలింది, కటింగ్ వేస్ట్, పాడైపోయింది, లేదా ఎక్కువ వండారు. ఖర్చు ఆటోమేటిక్‌గా లెక్కిస్తుంది.",
      hi: "छठा फ़ीचर: वेस्ट लॉगिंग। जब प्लेटें वापस आएँ या खाना फेंका जाए, यहाँ दर्ज कीजिए — कौन-सी डिश, कितना वज़न, और वजह: प्लेट में बचा, कटिंग वेस्ट, ख़राब हुआ या ज़्यादा बना। लागत अपने-आप निकल जाती है।",
    },
  },
  {
    id: "ai_vision",
    spot: "plates",
    route: "/ai-vision",
    gesture: "point",
    ...BINS_3D,
    title: { en: "AI Vision Plate Scan", te: "AI విజన్ ప్లేట్ స్కాన్", hi: "AI विज़न प्लेट स्कैन" },
    speech: {
      en: "Feature seven: AI Vision. Just take a photo of a returned plate. Computer vision finds the leftover food, estimates how much was wasted, and Gemini explains it — no weighing scale needed.",
      te: "ఏడో ఫీచర్: AI విజన్. తిరిగి వచ్చిన ప్లేట్‌ను ఫోటో తీస్తే చాలు. కంప్యూటర్ విజన్ మిగిలిన ఆహారాన్ని గుర్తించి, ఎంత వృథా అయిందో అంచనా వేస్తుంది, జెమినై దాన్ని వివరిస్తుంది — త్రాసు కూడా అక్కర్లేదు.",
      hi: "सातवाँ फ़ीचर: AI विज़न। बस वापस आई प्लेट की फ़ोटो लीजिए। कंप्यूटर विज़न बचा हुआ खाना पहचानकर बताता है कि कितना बर्बाद हुआ, और जेमिनी उसे समझाता है — तराज़ू की भी ज़रूरत नहीं।",
    },
  },
  {
    id: "dashboard",
    spot: "stove",
    route: "/dashboard",
    gesture: "nod",
    ...SCREEN_3D,
    title: { en: "Analytics Dashboard", te: "అనలిటిక్స్ డాష్‌బోర్డ్", hi: "एनालिटिक्स डैशबोर्ड" },
    speech: {
      en: "Feature eight: the Analytics Dashboard. Total waste, money lost, meals served and inventory health — with charts for waste trends, your most wasted dishes, and meals prepared versus served. At the top, I write you a daily briefing you can listen to.",
      te: "ఎనిమిదో ఫీచర్: అనలిటిక్స్ డాష్‌బోర్డ్. మొత్తం వృథా, పోయిన డబ్బు, సర్వ్ చేసిన భోజనాలు, స్టాక్ ఆరోగ్యం — వృథా ట్రెండ్లు, ఎక్కువ వృథా అయ్యే వంటకాలు, తయారు చేసినవి వర్సెస్ సర్వ్ చేసినవి చార్ట్‌లతో. పైన, మీరు వినగలిగే రోజువారీ బ్రీఫింగ్ నేనే రాస్తాను.",
      hi: "आठवाँ फ़ीचर: एनालिटिक्स डैशबोर्ड। कुल बर्बादी, नुकसान, परोसे गए खाने और इन्वेंटरी की सेहत — और चार्ट में बर्बादी का ट्रेंड, सबसे ज़्यादा बर्बाद होने वाली डिश, और बना बनाम परोसा। सबसे ऊपर मैं आपके लिए रोज़ की ब्रीफ़िंग लिखता हूँ, जिसे आप सुन भी सकते हैं।",
    },
  },
  {
    id: "ai_insights",
    spot: "rightShelves",
    route: "/ai-insights",
    gesture: "nod",
    ...STATION_3D,
    title: { en: "AI Insights & Anomalies", te: "AI ఇన్‌సైట్స్", hi: "AI इनसाइट्स" },
    speech: {
      en: "Feature nine: AI Insights. With one click, Gemini studies your waste, stock and costs and writes clear recommendations, while an anomaly detector flags anything unusual — like a sudden spike in waste or a strange drop in stock.",
      te: "తొమ్మిదో ఫీచర్: AI ఇన్‌సైట్స్. ఒక్క క్లిక్‌తో జెమినై మీ వృథా, స్టాక్, ఖర్చులను పరిశీలించి స్పష్టమైన సూచనలు రాస్తుంది. అలాగే అనామలీ డిటెక్టర్ ఏదైనా అసాధారణంగా జరిగితే — వృథా ఒక్కసారిగా పెరగడం, స్టాక్ వింతగా తగ్గడం లాంటివి — వెంటనే చూపిస్తుంది.",
      hi: "नौवाँ फ़ीचर: AI इनसाइट्स। एक क्लिक में जेमिनी आपकी बर्बादी, स्टॉक और लागत देखकर साफ़ सुझाव लिखता है, और एनॉमली डिटेक्टर कुछ भी असामान्य — जैसे अचानक बर्बादी बढ़ना या स्टॉक का अजीब तरह से घटना — तुरंत पकड़ लेता है।",
    },
  },
  {
    id: "decision_center",
    spot: "station",
    route: "/ai-decision-center",
    gesture: "nod",
    ...STATION_3D,
    title: { en: "AI Decision Center", te: "AI డెసిషన్ సెంటర్", hi: "AI डिसीज़न सेंटर" },
    speech: {
      en: "Feature ten: the AI Decision Center. The AI never changes anything on its own. Every suggestion waits here for you, with the evidence and the expected saving, and you approve or reject it. You stay in control.",
      te: "పదో ఫీచర్: AI డెసిషన్ సెంటర్. AI తనంతట తానుగా ఏదీ మార్చదు. ప్రతి సూచన ఆధారాలతో, ఎంత ఆదా అవుతుందో చూపిస్తూ ఇక్కడ మీ కోసం వేచి ఉంటుంది — మీరు ఒప్పుకోవచ్చు లేదా తిరస్కరించవచ్చు. నియంత్రణ ఎప్పుడూ మీ చేతుల్లోనే.",
      hi: "दसवाँ फ़ीचर: AI डिसीज़न सेंटर। AI अपने-आप कुछ नहीं बदलता। हर सुझाव सबूत और अनुमानित बचत के साथ यहाँ आपका इंतज़ार करता है, और आप उसे मंज़ूर या रद्द करते हैं। कंट्रोल हमेशा आपके हाथ में।",
    },
  },
  {
    id: "ai_assistant",
    spot: "station",
    opensAiPanel: true,
    gesture: "wave",
    ...STATION_3D,
    title: { en: "AI Assistant (me!)", te: "AI అసిస్టెంట్ (నేనే!)", hi: "AI असिस्टेंट (मैं!)" },
    speech: {
      en: "Feature eleven: me — the AI Assistant. Ask anything in plain words, like 'what did we waste most this week?' or 'what should I order tomorrow?'. I look up your real data and answer in seconds.",
      te: "పదకొండో ఫీచర్: నేనే — AI అసిస్టెంట్. 'ఈ వారం ఎక్కువగా ఏం వృథా అయింది?' లేదా 'రేపు ఏం ఆర్డర్ చేయాలి?' లాంటి ఏ ప్రశ్న అయినా మామూలు మాటల్లో అడగండి. మీ అసలు డేటా చూసి క్షణాల్లో సమాధానం చెప్తాను.",
      hi: "ग्यारहवाँ फ़ीचर: मैं — AI असिस्टेंट। कुछ भी आसान शब्दों में पूछिए, जैसे 'इस हफ़्ते सबसे ज़्यादा क्या बर्बाद हुआ?' या 'कल क्या ऑर्डर करना चाहिए?'। मैं आपका असली डेटा देखकर सेकंडों में जवाब देता हूँ।",
    },
  },
  {
    id: "reports",
    spot: "stove",
    route: "/reports",
    gesture: "point",
    ...SCREEN_3D,
    title: { en: "Reports & Exports", te: "రిపోర్ట్స్", hi: "रिपोर्ट्स" },
    speech: {
      en: "Feature twelve: Reports. Generate daily, weekly or monthly waste reports with an AI-written summary, and export them as PDF or CSV to share with owners or your team.",
      te: "పన్నెండో ఫీచర్: రిపోర్ట్స్. రోజువారీ, వారపు లేదా నెలవారీ వృథా రిపోర్ట్‌లను AI రాసిన సారాంశంతో తయారు చేసి, PDF లేదా CSV గా డౌన్‌లోడ్ చేసి ఓనర్లతో, టీమ్‌తో పంచుకోవచ్చు.",
      hi: "बारहवाँ फ़ीचर: रिपोर्ट्स। रोज़, हफ़्ते या महीने की बर्बादी रिपोर्ट AI-लिखित सारांश के साथ बनाइए, और PDF या CSV में निकालकर मालिकों या टीम के साथ शेयर कीजिए।",
    },
  },
  {
    id: "sustainability",
    spot: "plants",
    route: "/sustainability",
    gesture: "nod",
    ...BINS_3D,
    title: { en: "Sustainability", te: "సస్టైనబిలిటీ", hi: "सस्टेनेबिलिटी" },
    speech: {
      en: "Feature thirteen: Sustainability. Track waste against your monthly target and see the carbon emissions you avoided — so you can show customers that your kitchen really cares about the planet.",
      te: "పదమూడో ఫీచర్: సస్టైనబిలిటీ. నెలవారీ లక్ష్యంతో పోలిస్తే వృథా ఎంత ఉందో, ఎంత కార్బన్ ఉద్గారాన్ని తగ్గించారో చూడండి — మీ కిచెన్ నిజంగా పర్యావరణాన్ని పట్టించుకుంటుందని కస్టమర్లకు చూపించవచ్చు.",
      hi: "तेरहवाँ फ़ीचर: सस्टेनेबिलिटी। महीने के लक्ष्य के मुकाबले बर्बादी देखिए और जानिए कि कितना कार्बन उत्सर्जन बचाया — ताकि ग्राहकों को दिखा सकें कि आपका किचन सच में पर्यावरण की परवाह करता है।",
    },
  },
  {
    id: "settings_team",
    spot: "front",
    route: "/settings",
    gesture: "wave",
    ...STATION_3D,
    title: { en: "Settings, Team & Alerts", te: "సెట్టింగ్స్, టీమ్, అలర్ట్స్", hi: "सेटिंग्स, टीम और अलर्ट" },
    speech: {
      en: "Feature fourteen: Settings, Team and Alerts. Set your waste targets, invite your chefs and managers with the right roles, get notifications for low stock and anomalies, and choose my voice and language — you can even record your own voice for me.",
      te: "పద్నాలుగో ఫీచర్: సెట్టింగ్స్, టీమ్, అలర్ట్స్. వృథా లక్ష్యాలు పెట్టండి, మీ చెఫ్‌లను, మేనేజర్లను సరైన రోల్స్‌తో ఆహ్వానించండి, స్టాక్ తగ్గినప్పుడు, అసాధారణ మార్పులు వచ్చినప్పుడు నోటిఫికేషన్లు పొందండి, నా వాయిస్, భాష ఎంచుకోండి — మీ సొంత గొంతు కూడా రికార్డ్ చేయొచ్చు.",
      hi: "चौदहवाँ फ़ीचर: सेटिंग्स, टीम और अलर्ट। बर्बादी के लक्ष्य तय कीजिए, अपने शेफ़ और मैनेजर्स को सही रोल के साथ जोड़िए, कम स्टॉक और असामान्य बदलाव पर नोटिफ़िकेशन पाइए, और मेरी आवाज़ और भाषा चुनिए — आप अपनी ख़ुद की आवाज़ भी रिकॉर्ड कर सकते हैं।",
    },
  },
];

const OUTRO: Omit<TourStepConfig, "stepNumber"> = {
  id: "outro",
  kind: "outro",
  spot: "station",
  gesture: "wave",
  ...STATION_3D,
  title: { en: "You're all set!", te: "అంతా సిద్ధం!", hi: "सब तैयार है!" },
  speech: {
    en: "That's all {count} features, {name}! Each day, log your waste, check my briefing, and approve the suggestions that make sense. Less waste, lower costs, a happier planet. I'm always right here at my station — just tap me.",
    te: "ఇవీ మొత్తం {count} ఫీచర్లు, {name}! రోజూ వృథా నమోదు చేయండి, నా బ్రీఫింగ్ చూడండి, సరైన సూచనలను ఒప్పుకోండి. తక్కువ వృథా, తక్కువ ఖర్చు, ఆరోగ్యమైన భూమి. నేను ఎప్పుడూ నా స్టేషన్‌లోనే ఉంటాను — నన్ను నొక్కితే చాలు.",
    hi: "ये थे सारे {count} फ़ीचर, {name}! रोज़ बर्बादी दर्ज कीजिए, मेरी ब्रीफ़िंग देखिए, और सही सुझाव मंज़ूर कीजिए। कम बर्बादी, कम लागत, ख़ुश धरती। मैं हमेशा अपने स्टेशन पर हूँ — बस मुझे टैप कीजिए।",
  },
};

/** Number of product features the tour walks through. */
export const FEATURE_COUNT = FEATURES.length;

export const ROBOT_TOUR_STEPS: TourStepConfig[] = [
  INTRO,
  OVERVIEW,
  ...FEATURES.map((f, i) => ({ ...f, kind: "feature" as const, featureNumber: i + 1 })),
  OUTRO,
].map((s, i) => ({ ...s, stepNumber: i + 1 }));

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

/** Fills {name} / {restaurant} / {count} placeholders so the guide talks to the signed-in user. */
export function personalizeSpeech(
  speech: string,
  ctx: { fullName?: string | null; restaurantName?: string | null }
): string {
  const first = speakableCase((ctx.fullName || "").trim().split(/\s+/)[0] || "") || "Chef";
  const restaurant = speakableCase((ctx.restaurantName || "").trim()) || "your kitchen";
  return speech
    .replace(/\{name\}/g, first)
    .replace(/\{restaurant\}/g, restaurant)
    .replace(/\{count\}/g, String(FEATURE_COUNT));
}

/** Localized, personalised title + speech for a step. */
export function stepText(
  step: TourStepConfig,
  lang: AppLanguage,
  ctx: { fullName?: string | null; restaurantName?: string | null }
) {
  return {
    title: personalizeSpeech(step.title[lang] || step.title.en, ctx),
    speech: personalizeSpeech(step.speech[lang] || step.speech.en, ctx),
  };
}

/** File name (without extension) for the user's own recorded clip of a step, in public/voice/. */
export function tourClipId(stepId: string, lang: AppLanguage = "en"): string {
  return `tour-${lang}-${stepId}`;
}
