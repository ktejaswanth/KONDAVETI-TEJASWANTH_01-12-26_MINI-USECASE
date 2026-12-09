"use client";

// Types the tour's sample data into the page's REAL form fields (marked with data-tour="...")
// and presses the page's own buttons, so it looks exactly like a person filling the form.
// Works with React-controlled inputs and react-hook-form by using the native value setter
// and dispatching input/change events.

const TYPE_CHAR_MS = 55;

export const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

function el(target: string) {
  return document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
}

/** Waits for a tagged element to appear (the page may still be loading). */
export async function waitForTarget(target: string, timeoutMs = 10000): Promise<HTMLElement | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const found = el(target);
    if (found && found.offsetParent !== null) return found;
    await sleep(200);
  }
  return null;
}

function setNativeValue(node: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const proto =
    node instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : node instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(node, value);
}

function fire(node: HTMLElement, types: string[] = ["input", "change"]) {
  for (const t of types) node.dispatchEvent(new Event(t, { bubbles: true }));
}

// ---------------------------------------------------------------- spotlight
let spot: { box: HTMLDivElement; bubble: HTMLDivElement; raf: number } | null = null;

export function clearSpotlight() {
  if (!spot) return;
  cancelAnimationFrame(spot.raf);
  spot.box.remove();
  spot.bubble.remove();
  spot = null;
}

/** Glowing outline around the field plus a bubble saying what this part of the data means. */
function spotlight(node: HTMLElement, label: string, meaning: string) {
  clearSpotlight();
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  Object.assign(box.style, {
    position: "fixed",
    zIndex: "70",
    pointerEvents: "none",
    borderRadius: "12px",
    border: "2px solid #2ecc71",
    boxShadow: "0 0 0 4px rgba(46,204,113,0.18), 0 0 24px rgba(46,204,113,0.45)",
    transition: "all 180ms ease",
  });
  const bubble = document.createElement("div");
  bubble.setAttribute("role", "status");
  Object.assign(bubble.style, {
    position: "fixed",
    zIndex: "71",
    pointerEvents: "none",
    maxWidth: "280px",
    padding: "6px 10px",
    borderRadius: "10px",
    background: "rgba(9,20,15,0.96)",
    border: "1px solid rgba(46,204,113,0.55)",
    color: "#e2e8f0",
    fontSize: "11px",
    lineHeight: "1.35",
    boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
  });
  const title = document.createElement("div");
  title.textContent = label;
  Object.assign(title.style, { fontWeight: "600", color: "#86efac" });
  const body = document.createElement("div");
  body.textContent = meaning;
  bubble.append(title, body);
  document.body.append(box, bubble);

  const place = () => {
    const r = node.getBoundingClientRect();
    Object.assign(box.style, {
      left: `${r.left - 4}px`,
      top: `${r.top - 4}px`,
      width: `${r.width + 8}px`,
      height: `${r.height + 8}px`,
    });
    const bh = bubble.offsetHeight;
    const above = r.top - bh - 10;
    bubble.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - bubble.offsetWidth - 8))}px`;
    bubble.style.top = `${above > 8 ? above : r.bottom + 10}px`;
    if (spot) spot.raf = requestAnimationFrame(place);
  };
  spot = { box, bubble, raf: 0 };
  place();
}

/** Scrolls the field into view above the tour dock at the bottom of the screen. */
async function bringIntoView(node: HTMLElement) {
  const dock = document.querySelector<HTMLElement>('[aria-label="Guided Kitchen Tour"]');
  const prev = node.style.scrollMarginBottom;
  node.style.scrollMarginBottom = `${(dock?.offsetHeight ?? 0) + 24}px`;
  node.scrollIntoView({ block: "nearest", behavior: "smooth" });
  await sleep(420);
  node.style.scrollMarginBottom = prev;
}

// ---------------------------------------------------------------- actions
export interface FillOptions {
  target: string;
  label: string;
  meaning: string;
  /** Text to type, an option value/label for selects ("__first__" = first real option), or computed at fill time */
  value?: string | (() => string);
  /** For file inputs */
  file?: () => Promise<File>;
}

/** Fills one real field like a person would. Resolves with the value shown in the field. */
export async function fillField(opts: FillOptions, alive: () => boolean): Promise<string> {
  const node = await waitForTarget(opts.target);
  if (!node) throw new Error(`Couldn't find the "${opts.label}" field on this page`);
  if (!alive()) return "";
  await bringIntoView(node);
  spotlight(node, opts.label, opts.meaning);
  node.focus({ preventScroll: true });
  await sleep(250);

  if (node instanceof HTMLSelectElement) {
    // Dynamic options (dishes, ingredients) may still be loading
    for (let i = 0; i < 50 && !Array.from(node.options).some((o) => o.value); i++) {
      if (!alive()) return "";
      await sleep(200);
    }
    const wanted = typeof opts.value === "function" ? opts.value() : (opts.value ?? "__first__");
    const options = Array.from(node.options);
    const match =
      wanted === "__first__"
        ? options.find((o) => o.value)
        : options.find((o) => o.value === wanted) ||
          options.find((o) => o.text.toLowerCase().includes(wanted.toLowerCase()));
    // Nothing to choose (e.g. no dishes yet): keep the field as it is and carry on
    if (!match) {
      await sleep(300);
      return node.selectedOptions[0]?.text ?? "";
    }
    setNativeValue(node, match.value);
    fire(node);
    await sleep(500);
    return match.text;
  }

  if (node instanceof HTMLInputElement && node.type === "file") {
    if (!opts.file) return "";
    const file = await opts.file();
    const dt = new DataTransfer();
    dt.items.add(file);
    node.files = dt.files;
    fire(node, ["input", "change"]);
    await sleep(700);
    return file.name;
  }

  if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
    const text = typeof opts.value === "function" ? opts.value() : (opts.value ?? "");
    if (node instanceof HTMLInputElement && ["date", "time", "datetime-local"].includes(node.type)) {
      setNativeValue(node, text);
      fire(node);
      await sleep(500);
      return text;
    }
    setNativeValue(node, "");
    fire(node, ["input"]);
    for (let c = 1; c <= text.length; c++) {
      if (!alive()) return "";
      setNativeValue(node, text.slice(0, c));
      fire(node, ["input"]);
      await sleep(TYPE_CHAR_MS);
    }
    fire(node, ["change"]);
    await sleep(300);
    node.blur();
    return text;
  }
  return "";
}

/** Presses the page's own button, then waits while the page shows it as busy. */
export async function pressButton(
  opts: { target: string; label: string; meaning: string },
  alive: () => boolean,
  maxWaitMs = 90000
) {
  const node = await waitForTarget(opts.target);
  if (!node) throw new Error(`Couldn't find the "${opts.label}" button on this page`);
  if (!alive()) return;
  await bringIntoView(node);
  spotlight(node, opts.label, opts.meaning);
  // Some buttons enable only after the form is valid (e.g. a photo was chosen)
  for (let i = 0; i < 20 && (node as HTMLButtonElement).disabled; i++) await sleep(200);
  await sleep(600);
  if (!alive()) return;
  node.click();
  await sleep(500);
  const start = Date.now();
  while ((node as HTMLButtonElement).disabled && Date.now() - start < maxWaitMs) {
    if (!alive()) return;
    await sleep(300);
  }
  await sleep(700);
}
