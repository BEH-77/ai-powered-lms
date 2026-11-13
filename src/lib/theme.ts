// Appearance: two themes (Cedar Hall, Winter Quad) × light/dark mode.
// The choice is a per-browser preference kept in localStorage; it is applied
// to <html> as data-theme / data-mode before the first paint by THEME_SCRIPT,
// so pages never flash the wrong colours. globals.css holds the tokens.

export const THEMES = ["cedar", "winter"] as const;
export type Theme = (typeof THEMES)[number];
export const MODES = ["light", "dark", "system"] as const;
export type Mode = (typeof MODES)[number];

export const DEFAULT_THEME: Theme = "cedar";
export const DEFAULT_MODE: Mode = "system";

export const THEME_LABEL: Record<Theme, string> = { cedar: "Cedar Hall", winter: "Winter Quad" };
export const THEME_DESCRIPTION: Record<Theme, string> = {
  cedar: "Warm cedar, forest green and cream, from the campus lobby",
  winter: "Snow, slate and terracotta, from the campus in winter",
};
export const MODE_LABEL: Record<Mode, string> = { light: "Light", dark: "Dark", system: "System" };

const THEME_KEY = "schola-theme";
const MODE_KEY = "schola-mode";
const CHANGE_EVENT = "schola-appearance";

/**
 * Inline script for <head>: reads the stored choice and sets the attributes
 * before the page paints; with "system" it also follows the OS setting live.
 * Kept small and dependency-free because it runs before React.
 */
export const THEME_SCRIPT = `(function(){try{var d=document.documentElement,q=window.matchMedia("(prefers-color-scheme: dark)");function a(){var t=localStorage.getItem("${THEME_KEY}"),m=localStorage.getItem("${MODE_KEY}");t=t==="winter"?"winter":"cedar";if(m!=="light"&&m!=="dark")m=q.matches?"dark":"light";d.setAttribute("data-theme",t);d.setAttribute("data-mode",m)}a();q.addEventListener("change",a);window.addEventListener("storage",a);window.addEventListener("${CHANGE_EVENT}",a)}catch(e){}})();`;

function readTheme(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === "winter" ? "winter" : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

function readMode(): Mode {
  try {
    const mode = localStorage.getItem(MODE_KEY);
    return mode === "light" || mode === "dark" ? mode : DEFAULT_MODE;
  } catch {
    return DEFAULT_MODE;
  }
}

/** "cedar|system": one string, so React can compare snapshots. */
export function appearanceSnapshot(): string {
  return `${readTheme()}|${readMode()}`;
}

export const SERVER_SNAPSHOT = `${DEFAULT_THEME}|${DEFAULT_MODE}`;

export function parseSnapshot(snapshot: string): { theme: Theme; mode: Mode } {
  const [theme, mode] = snapshot.split("|") as [Theme, Mode];
  return { theme, mode };
}

/** For useSyncExternalStore: tells React when the choice changes (also in other tabs). */
export function subscribeAppearance(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Saves a new theme or mode and repaints, with a short cross-fade where supported. */
export function setAppearance(change: { theme?: Theme; mode?: Mode }): void {
  const apply = () => {
    try {
      if (change.theme) localStorage.setItem(THEME_KEY, change.theme);
      if (change.mode) localStorage.setItem(MODE_KEY, change.mode);
    } catch {
      // Storage blocked (private window): the change still applies to this page.
      const root = document.documentElement;
      if (change.theme) root.setAttribute("data-theme", change.theme);
      if (change.mode && change.mode !== "system") root.setAttribute("data-mode", change.mode);
    }
    // THEME_SCRIPT listens for this event and sets the attributes.
    window.dispatchEvent(new Event(CHANGE_EVENT));
  };
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!calm && typeof document.startViewTransition === "function") {
    document.startViewTransition(apply);
  } else {
    apply();
  }
}
