/**
 * Placing areas from a tablet. § 8, § 33
 *
 * PF1 places a use's area only with a canvas (`promptAreaPlacement` returns true at once without
 * `canvas.scene`), so on a tablet an area spell skips placement and hits the player's targets. For an
 * action astora's Area Templates claims, the tablet asks its handler to place it instead: the handler
 * gets a banner ("Matt (Kamaal): place Fireball") and astora's own placement tool, with the caster's
 * token from the request, and answers with what was placed. The tablet's use goes on from there
 * exactly as after a local placement: astora builds the Regions on the tablet, creates them through
 * the GM and sets `shared.template`, the creatures inside become the targets, and the chat card, rolls
 * and hooks all stay on the tablet (§ 8.2).
 *
 * The tablet steps in at `promptAreaPlacement` (one MIXED wrap), then collects the targets PF1 skips
 * without a canvas (targets.mjs). Returning false cancels the use before anything is spent or posted;
 * a use stopped later deletes `shared.template` through PF1 itself.
 *
 * Unclaimed actions (no Area section) keep PF1's no-canvas behavior: no template, the player's targets.
 */

import { MODULE_ID, isTablet, localize } from "./const.mjs";
import { handlerFor, tabletScene } from "./scene.mjs";
import { collectTargets } from "./targets.mjs";

const PLACE = `${MODULE_ID}.placeArea`;
const END = `${MODULE_ID}.endPlaceArea`;
const PLACE_TIMEOUT_MS = 10 * 60 * 1000;

const areas = () => game.astoraMod?.areas?.remote ?? null;

// --- Handler side ------------------------------------------------------------------------------------

/** The placement running on this (canvas) client for a tablet: { user }. One at a time. */
let session = null;

async function onPlace({ userId, sceneId, request, label } = {}) {
  const api = areas();
  if (!api) return { error: "unavailable" };
  if (!canvas?.ready || canvas.scene?.id !== sceneId) return { error: "scene" };
  const user = game.users.get(userId);
  if (!user) return { error: "user" };
  // One handoff at a time on a screen, targeting at the table included (§ 7.3).
  if (session || document.getElementById("pt-table-pick")) return { error: "busy", by: session?.user.name ?? "" };
  session = { user };
  const banner = showBanner(user, label);
  try {
    return await api.place({ ...request, title: localize("AreaPlace.Banner", { user: user.name, label }) });
  } catch (err) {
    console.error(`${MODULE_ID} | placing ${label} for ${user.name} failed`, err);
    return { error: "failed" };
  } finally {
    banner.remove();
    session = null;
  }
}

function onEnd({ userId } = {}) {
  if (session?.user.id !== userId) return false;
  return areas()?.cancel() ?? false;
}

/** The handler's banner, styled as targeting at the table's (#pt-table-pick). */
function showBanner(user, label) {
  const banner = document.createElement("div");
  banner.id = "pt-table-pick";
  banner.style.setProperty("--pt-pick-color", user.color?.css ?? String(user.color ?? "#ee9b3a"));
  banner.innerHTML = `
    <i class="fa-solid fa-bullseye" aria-hidden="true"></i>
    <div class="pt-table-pick-text"><strong></strong><span></span></div>
    <button type="button" data-pick="cancel"><i class="fa-solid fa-xmark"></i> <span></span></button>`;
  banner.querySelector("strong").textContent = localize("AreaPlace.Banner", { user: user.name, label });
  banner.querySelector(".pt-table-pick-text span").textContent = localize("AreaPlace.Hint");
  banner.querySelector("[data-pick=cancel] span").textContent = localize("TablePick.Cancel");
  banner.addEventListener("click", (event) => {
    if (event.target.closest("[data-pick=cancel]")) areas()?.cancel();
  });
  document.body.append(banner);
  return banner;
}

// --- Tablet side -------------------------------------------------------------------------------------

/** Shows the waiting banner (styled as targeting at the table's); returns its remover. */
function showWaiting(handler, itemName) {
  const banner = document.createElement("div");
  banner.id = "pt-picking";
  banner.innerHTML = `
    <i class="fa-solid fa-bullseye" aria-hidden="true"></i>
    <span class="pt-picking-text"></span>
    <button type="button" class="pt-no-busy" data-picking="cancel"><i class="fa-solid fa-xmark"></i> <span></span></button>`;
  banner.querySelector(".pt-picking-text").textContent = localize("AreaPlace.Waiting", { item: itemName, handler: handler.name });
  banner.querySelector("[data-picking=cancel] span").textContent = localize("TablePick.Cancel");
  banner.addEventListener("click", (event) => {
    if (!event.target.closest("[data-picking=cancel]")) return;
    handler.query(END, { userId: game.user.id }).catch(() => {});
  });
  document.body.append(banner);
  document.body.classList.add("pt-picking");
  return () => {
    banner.remove();
    document.body.classList.remove("pt-picking");
  };
}

/** Warns, and returns false: PF1 then stops the use before anything is spent or posted. */
function cancelUse(key, data) {
  if (key) ui.notifications.warn(localize(key, data));
  return false;
}

/**
 * Asks the handler to place a use's area and finishes it with the answer, which sets `shared.template`
 * as a local placement does. Resolves true when placed, skipped or unclaimed (the use goes on), false
 * when cancelled or failed.
 */
async function placeRemotely(actionUse) {
  const api = areas();
  const ask = api?.request(actionUse);
  if (!ask) return true;
  const { item } = actionUse;
  const handler = handlerFor();
  const scene = tabletScene();
  if (!handler || !scene) return cancelUse("Targets.Error.noHandler");
  if (!actionUse.token || actionUse.token.parent !== scene) {
    return cancelUse("Targets.Error.noToken", { name: item.actor?.name ?? "" });
  }
  if (document.getElementById("pt-picking")) return cancelUse("AreaPlace.Pending");

  const label = item.actor ? `${item.actor.name}, ${item.name}` : item.name;
  const close = showWaiting(handler, item.name);
  let answer;
  try {
    answer = await handler.query(PLACE, { userId: game.user.id, sceneId: scene.id, request: ask.request, label }, { timeout: PLACE_TIMEOUT_MS });
  } catch (err) {
    console.warn(`${MODULE_ID} | placing ${item.name} at the table failed`, err);
    answer = { error: "failed" };
  } finally {
    close();
  }

  if (answer?.skipped) return true; // Larger than the scene: PF1 skips its area too.
  if (answer?.cancelled) return cancelUse("AreaPlace.Cancelled", { item: item.name });
  if (answer?.error || !answer?.placed) {
    const key = answer?.error === "busy" ? "AreaPlace.Busy"
      : answer?.error === "scene" ? "Targets.Error.scene"
        : answer?.error === "unclaimed" ? "AreaPlace.Unclaimed"
          : "AreaPlace.Failed";
    return cancelUse(key, { user: answer?.by ?? "", item: item.name });
  }
  // astora warns itself when it cannot build the area.
  return (await api.commit(actionUse, ask.entry, ask.request, answer, scene)) === true;
}

/**
 * MIXED on ActionUse#promptAreaPlacement. With a canvas, PF1 (and astora's own wrap) place as usual.
 * Without one: place at the table, then collect the targets PF1 would collect next, were there a canvas.
 */
async function promptAreaPlacement(wrapped, ...args) {
  if (canvas?.ready) return wrapped(...args);
  if (this.shared.config.areaTemplate && !this.shared.template) {
    let placed;
    try {
      placed = await placeRemotely(this);
    } catch (err) {
      console.error(`${MODULE_ID} | placing an area from a tablet failed`, err);
      placed = cancelUse("AreaPlace.Failed", { item: this.item?.name ?? "" });
    }
    if (!placed) return false;
  }
  await collectTargets(this);
  return true;
}

// --- Registration --------------------------------------------------------------------------------------

/** At `init`, every client. */
export function registerAreaPlace() {
  CONFIG.queries[PLACE] = onPlace;
  CONFIG.queries[END] = onEnd;
}

/** Tablet only, at `ready` (astora's areas API is set at `ready`; it is read when used). */
export function installAreaPlace() {
  if (!isTablet()) return;
  libWrapper.register(MODULE_ID, "pf1.components.ActionUse.prototype.promptAreaPlacement", promptAreaPlacement, "MIXED");
}
