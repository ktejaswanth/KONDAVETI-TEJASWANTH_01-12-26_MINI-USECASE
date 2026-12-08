// Languages the AI guide can speak. Chosen at sign-up / sign-in and stored in the
// user's Supabase auth metadata (`preferred_language`), with a localStorage mirror.

export const APP_LANGUAGES = [
  { id: "en", label: "English", native: "English", bcp47: "en-IN", ttsInstruction: "in natural Indian English" },
  { id: "te", label: "Telugu", native: "తెలుగు", bcp47: "te-IN", ttsInstruction: "in natural, fluent spoken Telugu" },
  { id: "hi", label: "Hindi", native: "हिन्दी", bcp47: "hi-IN", ttsInstruction: "in natural, fluent spoken Hindi" },
] as const;

export type AppLanguage = (typeof APP_LANGUAGES)[number]["id"];
export const DEFAULT_LANGUAGE: AppLanguage = "en";

export function isAppLanguage(v: unknown): v is AppLanguage {
  return typeof v === "string" && APP_LANGUAGES.some((l) => l.id === v);
}

export function languageInfo(lang: AppLanguage) {
  return APP_LANGUAGES.find((l) => l.id === lang) ?? APP_LANGUAGES[0];
}

const LANGUAGE_KEY = "traytrack_language_v1";

export function getStoredLanguage(): AppLanguage | null {
  if (typeof window === "undefined") return null;
  const v = window.localStorage.getItem(LANGUAGE_KEY);
  return isAppLanguage(v) ? v : null;
}

export function storeLanguage(lang: AppLanguage) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(LANGUAGE_KEY, lang);
}

/** Short UI strings used by the guided tour and robot. */
export const TOUR_UI: Record<
  AppLanguage,
  {
    step: (n: number, total: number) => string;
    next: string;
    back: string;
    skip: string;
    finish: string;
    pause: string;
    resume: string;
    preparing: string;
    tapToHear: string;
    replay: string;
    greeting: string;
    autoPlay: string;
    language: string;
    openPage: string;
    stay: string;
    openingIn: string;
  }
> = {
  en: {
    step: (n, t) => `Step ${n} of ${t}`,
    next: "Next",
    back: "Back",
    skip: "Skip tour",
    finish: "Finish",
    pause: "Pause",
    resume: "Resume",
    preparing: "Preparing voice…",
    tapToHear: "Tap to hear the guide",
    replay: "Replay",
    greeting: "Hello Chef! How can I help you today?",
    autoPlay: "Auto tour",
    language: "Language",
    openPage: "Open page",
    stay: "Stay here",
    openingIn: "Opening…",
  },
  te: {
    step: (n, t) => `దశ ${n} / ${t}`,
    next: "తర్వాత",
    back: "వెనక్కి",
    skip: "టూర్ దాటవేయి",
    finish: "పూర్తి",
    pause: "ఆపు",
    resume: "కొనసాగించు",
    preparing: "వాయిస్ సిద్ధమవుతోంది…",
    tapToHear: "గైడ్ వినడానికి నొక్కండి",
    replay: "మళ్ళీ వినండి",
    greeting: "నమస్తే చెఫ్! ఈరోజు నేను మీకు ఎలా సహాయం చేయగలను?",
    autoPlay: "ఆటో టూర్",
    openPage: "పేజీ తెరువు",
    stay: "ఇక్కడే ఉండు",
    openingIn: "తెరుస్తున్నాను…",
    language: "భాష",
  },
  hi: {
    step: (n, t) => `चरण ${n} / ${t}`,
    next: "आगे",
    back: "पीछे",
    skip: "टूर छोड़ें",
    finish: "पूरा करें",
    pause: "रोकें",
    resume: "जारी रखें",
    preparing: "आवाज़ तैयार हो रही है…",
    tapToHear: "गाइड सुनने के लिए टैप करें",
    replay: "फिर से सुनें",
    greeting: "नमस्ते शेफ़! आज मैं आपकी कैसे मदद कर सकता हूँ?",
    autoPlay: "ऑटो टूर",
    openPage: "पेज खोलें",
    stay: "यहीं रहें",
    openingIn: "खोल रहा हूँ…",
    language: "भाषा",
  },
};

const TOUR_ON_LOGIN_KEY = "traytrack_tour_on_login_v1";
/** Step of a tour in progress, kept per browser tab so it survives page changes. */
export const TOUR_ACTIVE_SESSION_KEY = "traytrack_tour_active_step";

/** Forget any half-finished tour (on sign-in / sign-out) so a new login starts at step 1. */
export function resetTourSession() {
  try {
    window.sessionStorage.removeItem(TOUR_ACTIVE_SESSION_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** Ask the home page to start the guided voice tour right after this sign-in. */
export function requestTourOnLogin() {
  resetTourSession();
  try {
    window.sessionStorage.setItem(TOUR_ON_LOGIN_KEY, "1");
  } catch {
    /* storage unavailable */
  }
}

/** Returns true once if a tour was requested by the latest sign-in. */
export function consumeTourOnLogin(): boolean {
  try {
    const v = window.sessionStorage.getItem(TOUR_ON_LOGIN_KEY);
    window.sessionStorage.removeItem(TOUR_ON_LOGIN_KEY);
    return v === "1";
  } catch {
    return false;
  }
}
