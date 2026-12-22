import { MODULE_ID, isTablet } from "./const.mjs";
import { registerSettings } from "./settings.mjs";
import { applyNoCanvas, applyUrlMode, offerTabletMode } from "./mode.mjs";
import { guardPlaceableDelete, holdTickers, skipResolutionCheck, stopTickers } from "./fixes.mjs";
import { buildShell, currentActor, registerShellHosting } from "./shell.mjs";
import { followHandlerScene } from "./scene.mjs";
import { registerDeferral } from "./deferral.mjs";
import { installDisplay } from "./display.mjs";
import { installKeyboard } from "./keyboard.mjs";
import { installTargets } from "./targets.mjs";
import { registerQueries } from "./responder.mjs";
import { installTablePickClicks, registerTablePick } from "./table-pick.mjs";
import { installAreaPlace, registerAreaPlace } from "./area-place.mjs";
import { installNoCanvas } from "./no-canvas.mjs";
import { installTableTasks, registerTableTasks } from "./table-task.mjs";
import { installActorPick } from "./actor-pick.mjs";
import { api } from "./api.mjs";

Hooks.once("init", () => {
  registerSettings();
  applyUrlMode();
  game.modules.get(MODULE_ID).api = api;
  // Any client may be a tablet's handler (§ 3.2).
  registerQueries();
  registerTablePick();
  registerAreaPlace();
  registerTableTasks();
  if (!isTablet()) return;
  linkAppManifest();
  holdTickers();
  registerDeferral();
  registerShellHosting();
});

/**
 * A web app manifest asking for fullscreen, so Chrome's "Add to Home screen" makes an icon that opens
 * the game fullscreen without the first tap a page needs (§ 32). Foundry's pages declare none.
 *
 * Built here rather than served, so the icon carries the world's title (NawcDnD, Stormbreakers) and
 * icons for different worlds can be told apart (§ 40). A `data:` URL has no base for relative URLs,
 * hence the absolute ones; each address still gets its own app.
 */
function linkAppManifest() {
  if (document.querySelector('link[rel="manifest"]')) return;
  const origin = location.origin;
  const title = game.world?.title || "Foundry";
  const manifest = {
    name: title,
    short_name: title,
    id: `${origin}/game`,
    start_url: `${origin}/game#tablet=1`,
    scope: `${origin}/`,
    display: "fullscreen",
    background_color: "#0b0a13",
    theme_color: "#0b0a13",
    icons: [{ src: `${origin}/icons/vtt-512.png`, sizes: "512x512", type: "image/png", purpose: "any" }],
  };
  const link = document.createElement("link");
  link.rel = "manifest";
  link.href = `data:application/manifest+json,${encodeURIComponent(JSON.stringify(manifest))}`;
  document.head.append(link);
}

// Before the canvas initializes, so this load already runs without it (§ 3.1).
Hooks.once("setup", () => {
  installTablePickClicks();
  if (!isTablet()) return;
  applyNoCanvas();
  guardPlaceableDelete();
});

Hooks.once("ready", () => {
  if (!isTablet()) {
    offerTabletMode();
    return;
  }
  // Core runs its usability checks right after `ready` returns.
  skipResolutionCheck();
  stopTickers();
  installDisplay();
  installKeyboard();
  buildShell();
  installNoCanvas({ getSelectedActor: currentActor });
  followHandlerScene();
  installTargets();
  installAreaPlace();
  installActorPick();
});

// Every client: the tablet's wrapper, and the handler's own crosshair (§ 36.2).
Hooks.once("ready", () => installTableTasks());
