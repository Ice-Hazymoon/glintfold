import { lang } from "./i18n";
import type { Pull } from "./film";
import { origin } from "./deployment.json";

const id = String(import.meta.env.VITE_GA4_ID ?? "");
const disableKey = `ga-disable-${id}` as const;
const production =
  import.meta.env.PROD &&
  typeof window !== "undefined" &&
  location.origin === origin &&
  /^G-[0-9A-Z]+$/.test(id);

type Choice = "yes" | "no" | "ask";
type Action =
  | ["film_preset", "sleeve" | "stretch" | "crinkle" | "flow" | "twist" | "zip"]
  | ["film_source", "sample" | "device"]
  | ["film_sculpt", Pull["mode"]]
  | ["film_compare", "hold" | "split"]
  | ["film_randomize" | "film_install"]
  | ["film_export_rendered", "overlay" | "png" | "jpg"];

type TagWindow = Window & {
  dataLayer?: IArguments[];
};
const listeners = new Set<() => void>();
function preference(): Choice {
  if (!production) return "no";
  try {
    return (
      (document.cookie.match(/(?:^|;\s*)__Host-gf_metrics=(yes|no)(?:;|$)/)?.[1] as Choice) || "ask"
    );
  } catch {
    return "no";
  }
}
let choice = preference();
let started = false;
export const available = production;
export const consent = () => choice;
export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// The Google tag consumes Arguments objects. Never pass editor state, file
// names, media URLs, brush coordinates, user text, query strings or hashes.
function gtag(..._args: unknown[]) {
  ((window as TagWindow).dataLayer ??= []).push(arguments);
}
function activate() {
  if (!production || choice !== "yes") return;
  Reflect.set(window, disableKey, false);
  if (started) {
    gtag("consent", "update", { analytics_storage: "granted" });
    return;
  }
  started = true;
  gtag("consent", "default", {
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  const settings = {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    cookie_domain: "none",
    cookie_prefix: "glintfold",
    cookie_flags: "SameSite=Lax;Secure",
    page_location: location.origin + "/" + lang + "/",
    page_referrer: "",
  };
  // A Google tag can initialize its linked destination before the per-ID
  // config runs. Apply the cleaned URL and host-only cookie settings first.
  gtag("set", settings);
  gtag("js", new Date());
  gtag("config", id, settings);
  gtag("event", "page_view", { send_to: id, language: lang });
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + id;
  document.head.append(script);
}
export function decide(next: "yes" | "no") {
  if (!production || next === choice) return;
  try {
    document.cookie = "__Host-gf_metrics=" + next + "; Max-Age=15552000; Path=/; Secure; SameSite=Lax";
  } catch {
    /* Browsers without cookies can still use the editor. */
  }
  apply(next);
}
function apply(next: Choice) {
  if (choice === next) return;
  choice = next;
  if (next === "yes") activate();
  else if (started) {
    Reflect.set(window, disableKey, true);
    gtag("consent", "update", { analytics_storage: "denied" });
    try {
      for (const part of document.cookie.split(";")) {
        const name = part.trim().split("=")[0];
        if (/^glintfold_[_A-Za-z0-9]+$/.test(name))
          document.cookie = name + "=; Path=/; Max-Age=0; Secure; SameSite=Lax";
      }
    } catch {
      /* storage unavailable */
    }
  }
  listeners.forEach((listener) => listener());
}
const used = new Set<string>();
export function track(...[event, variant]: Action) {
  if (!started || choice !== "yes") return;
  // Count first use of each brush and comparison mode, never pointer moves.
  if (event === "film_sculpt" || event === "film_compare") {
    const key = event + "/" + variant;
    if (used.has(key)) return;
    used.add(key);
  }
  gtag("event", event, { send_to: id, language: lang, ...(variant ? { method: variant } : {}) });
}
if (production) {
  activate();
  const sync = () => apply(preference());
  window.addEventListener("pageshow", sync);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) sync();
  });
  window.addEventListener("appinstalled", () => track("film_install"));
}
