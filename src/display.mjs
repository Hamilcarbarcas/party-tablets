/**
 * Fullscreen and large display mode. § 6.4, § 10, § 20
 *
 * Large display raises only the small text: core's --font-size-10 to -16 variables, which PF1 uses for
 * labels, row text and section headers, are overridden in CSS per level (body[data-pt-large]); larger
 * text (titles, tabs, values) is left alone. It also locks the screen to landscape.
 *
 * (Chat used to lock the screen to portrait, § 22; since it became a side panel, § 29, it does not.)
 *
 * A page may only lock orientation while fullscreen, and may only go fullscreen from a tap, so a tap
 * that needs either (the first after load, or after leaving fullscreen) does both.
 */

import { MODULE_ID } from "./const.mjs";
import { hostedApps } from "./hosting.mjs";

const LEVELS = new Set(["large", "larger", "largest", "huge"]);

export const largeSize = () => {
  const level = game.settings.get(MODULE_ID, "largeDisplay");
  return LEVELS.has(level) ? level : null;
};
/** The orientation to hold: landscape in large display mode, otherwise none. */
const wantedOrientation = () => (largeSize() ? "landscape" : null);
const wantsFullscreen = () => game.settings.get(MODULE_ID, "fullscreen") || !!wantedOrientation();

/** Marks the body with the large display level; the CSS does the rest. */
export function applyTextSize() {
  const level = largeSize();
  document.body.classList.toggle("pt-large", !!level);
  if (level) document.body.dataset.ptLarge = level;
  else delete document.body.dataset.ptLarge;
}

/** Enters or leaves fullscreen and locks or unlocks the orientation to match the settings and view. */
async function applyScreen() {
  const orientation = wantedOrientation();
  try {
    if (!wantsFullscreen()) {
      if (document.fullscreenElement) await document.exitFullscreen();
      return;
    }
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    if (orientation) await screen.orientation?.lock?.(orientation);
    else screen.orientation?.unlock?.();
  } catch {
    // Refused (no user activation yet, or the browser does not allow it); the next tap tries again.
  }
}

const screenMismatch = () => {
  if (wantsFullscreen() && !document.fullscreenElement) return true;
  const orientation = wantedOrientation();
  return !!orientation && !screen.orientation?.type?.startsWith(orientation);
};

/** The shell switched views. Called from the tap that switched, so fullscreen may be requested. */
export function viewChanged() {
  applyScreen();
}

/** Re-applies after a settings change: text size now, fullscreen and orientation now or on the next tap. */
export function refreshDisplay() {
  const before = document.body.dataset.ptLarge;
  applyTextSize();
  // Column fits (astora's action rows) are measured at render; re-measure at the new text size.
  if (document.body.dataset.ptLarge !== before) {
    for (const app of hostedApps()) if (app.rendered && app.document?.documentName === "Actor") app.render();
  }
  applyScreen();
}

/** Tablet only, at `ready`. */
export function installDisplay() {
  applyTextSize();
  document.addEventListener("pointerup", () => {
    if (screenMismatch()) applyScreen();
  }, { capture: true, passive: true });
}
