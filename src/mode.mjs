import { MODULE_ID, isTablet, localize } from "./const.mjs";

// Client settings live in localStorage under "<namespace>.<key>" as JSON. Written directly where the
// value must be in place before code that runs later in the same load reads it. § 3.1
const writeClient = (namespace, key, value) => localStorage.setItem(`${namespace}.${key}`, JSON.stringify(value));
// Core registers its own settings after `init`, so core.noCanvas is read from storage here.
const storedNoCanvas = () => localStorage.getItem("core.noCanvas") === "true";

/**
 * `#tablet=1` / `#tablet=0` on the game URL sets the mode for this device. Runs at `init`. A fragment,
 * not a query: the server names the page's view from the path including any query string, and
 * `game?tablet=1` is not a view Foundry can start. § 3.1
 */
export function applyUrlMode() {
  const param = new URLSearchParams(window.location.hash.slice(1)).get("tablet");
  if (param !== "1" && param !== "0") return;
  history.replaceState(null, "", window.location.pathname + window.location.search);
  const wanted = param === "1";
  if (wanted === isTablet()) return;
  if (wanted) enterStorage();
  else leaveStorage();
}

/**
 * Turns the canvas off for this load. Runs at `setup`, before the canvas initializes; core reads
 * core.noCanvas fresh from localStorage. § 3.1
 */
export function applyNoCanvas() {
  if (!isTablet()) return;
  if (storedNoCanvas()) return;
  writeClient(MODULE_ID, "previousNoCanvas", false);
  writeClient("core", "noCanvas", true);
}

function enterStorage() {
  writeClient(MODULE_ID, "previousNoCanvas", storedNoCanvas());
  writeClient(MODULE_ID, "tabletMode", true);
  writeClient("core", "noCanvas", true);
}

function leaveStorage() {
  const previous = game.settings.get(MODULE_ID, "previousNoCanvas") === true;
  writeClient(MODULE_ID, "tabletMode", false);
  writeClient("core", "noCanvas", previous);
}

/** Leaves tablet mode on this device and reloads into the normal interface. */
export function leaveTabletMode() {
  leaveStorage();
  window.location.reload();
}

/** Enters tablet mode on this device and reloads into the shell. */
export function enterTabletMode() {
  enterStorage();
  window.location.reload();
}

/** On a touch-first device not in tablet mode, offers it once. Runs at `ready`. */
export async function offerTabletMode() {
  if (isTablet()) return;
  if (game.settings.get(MODULE_ID, "touchPromptDismissed")) return;
  if (!window.matchMedia("(pointer: coarse)").matches) return;
  const yes = await foundry.applications.api.DialogV2.confirm({
    window: { title: localize("Prompt.Title") },
    content: `<p>${localize("Prompt.Body")}</p>`,
    rejectClose: false,
  });
  if (yes) enterTabletMode();
  else await game.settings.set(MODULE_ID, "touchPromptDismissed", true);
}
