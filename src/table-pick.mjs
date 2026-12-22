/**
 * Targeting at the table. § 7.3, § 27.4 step 5
 *
 * A tablet asks its handler to pick targets on the table screen. The handler shows a banner ("Matt
 * (Kamaal): choose targets") and, until Done or Cancel, a click on any token on its canvas toggles that
 * token as one of the player's targets: drawn there at once in the player's color, and sent to the
 * tablet, which applies and broadcasts it like a target set on the tablet itself. The tablet shows a
 * waiting banner with its own Done and Cancel, so either side can finish; Cancel on either side puts
 * the targets back as they were before picking.
 *
 * Queries (registered on every client): `pickTargets` (tablet → handler, resolves when picking ends),
 * `endPick` (tablet → handler, the tablet finished), `applyPick` (handler → tablet, each toggle).
 */

import { MODULE_ID, isTablet, localize } from "./const.mjs";
import { handlerFor, tabletScene } from "./scene.mjs";
import { setTargets, targetIds, tokenOfActor } from "./targets.mjs";

const PICK = `${MODULE_ID}.pickTargets`;
const END = `${MODULE_ID}.endPick`;
const APPLY = `${MODULE_ID}.applyPick`;
const PICK_TIMEOUT_MS = 10 * 60 * 1000;

// --- Handler side ------------------------------------------------------------------------------------

/** The pick in progress on this (canvas) client: { user, label, resolve, banner }. One at a time. */
let session = null;

async function startPick({ userId, sceneId, label } = {}) {
  if (!canvas?.ready || canvas.scene?.id !== sceneId) return { error: "scene" };
  const user = game.users.get(userId);
  if (!user) return { error: "user" };
  // One handoff at a time on a screen, an area placement for a tablet included (§ 33).
  if (session) return { error: "busy", by: session.user.name };
  if (document.getElementById("pt-table-pick")) return { error: "busy", by: "" };
  return new Promise((resolve) => {
    session = { user, label, resolve, banner: null };
    showBanner();
  });
}

function finish(result) {
  const current = session;
  session = null;
  current?.banner?.remove();
  current?.resolve(result);
}

function endPick({ userId } = {}) {
  if (session?.user.id !== userId) return false;
  finish({ ended: true });
  return true;
}

function toggle(token) {
  const user = session.user;
  const ids = new Set(user.targets.ids);
  if (ids.has(token.id)) ids.delete(token.id);
  else ids.add(token.id);
  const list = [...ids];
  // Drawn here at once (as core draws any user's targets); the tablet applies and broadcasts.
  user._onUpdateTokenTargets(list);
  user.query(APPLY, { ids: list }).catch((err) => console.warn(`${MODULE_ID} | sending picked targets failed`, err));
}

function showBanner() {
  const { user, label } = session;
  const banner = document.createElement("div");
  banner.id = "pt-table-pick";
  banner.style.setProperty("--pt-pick-color", user.color?.css ?? String(user.color ?? "#ee9b3a"));
  banner.innerHTML = `
    <i class="fa-solid fa-crosshairs" aria-hidden="true"></i>
    <div class="pt-table-pick-text"><strong></strong><span></span></div>
    <button type="button" data-pick="done"><i class="fa-solid fa-check"></i> <span></span></button>
    <button type="button" data-pick="cancel"><i class="fa-solid fa-xmark"></i> <span></span></button>`;
  banner.querySelector("strong").textContent = localize("TablePick.Banner", { user: user.name, actor: label || user.name });
  banner.querySelector(".pt-table-pick-text span").textContent = localize("TablePick.Hint");
  banner.querySelector("[data-pick=done] span").textContent = localize("TablePick.Done");
  banner.querySelector("[data-pick=cancel] span").textContent = localize("TablePick.Cancel");
  banner.addEventListener("click", (event) => {
    const choice = event.target.closest("[data-pick]")?.dataset.pick;
    if (choice === "done") finish({ done: true, ids: user.targets.ids });
    else if (choice === "cancel") finish({ cancelled: true });
  });
  document.body.append(banner);
  session.banner = banner;
}

/** While picking, any token on the canvas can be clicked, a click toggles it, and nothing is dragged or opened. */
function wrapTokenClicks() {
  const target = "foundry.canvas.placeables.Token.prototype";
  const picking = (token) => !!session && !token.isPreview && token.document?.parent === canvas.scene;
  const wrappers = {
    _canControl(wrapped, ...args) { return picking(this) ? true : wrapped(...args); },
    _canDrag(wrapped, ...args) { return picking(this) ? false : wrapped(...args); },
    _onClickLeft(wrapped, event, ...args) {
      if (!picking(this)) return wrapped(event, ...args);
      event?.stopPropagation?.();
      toggle(this);
    },
    _onClickLeft2(wrapped, event, ...args) {
      if (!picking(this)) return wrapped(event, ...args);
      event?.stopPropagation?.();
    },
  };
  const proto = foundry.canvas.placeables.Token.prototype;
  for (const [name, fn] of Object.entries(wrappers)) {
    if (typeof proto[name] !== "function") continue;
    if (globalThis.libWrapper) libWrapper.register(MODULE_ID, `${target}.${name}`, fn, libWrapper.MIXED);
    else {
      const original = proto[name];
      proto[name] = function (...args) { return fn.call(this, original.bind(this), ...args); };
    }
  }
}

// --- Tablet side -------------------------------------------------------------------------------------

/** The pick this tablet is waiting on: { before: ids, banner }. */
let waiting = null;

function applyPick({ ids } = {}) {
  if (!isTablet() || !waiting) return false;
  setTargets(ids ?? []);
  return true;
}

function closeWaiting({ restore }) {
  const current = waiting;
  waiting = null;
  current?.banner.remove();
  document.body.classList.remove("pt-picking");
  if (restore && current) setTargets(current.before);
}

/** Asks the handler to pick targets at the table for the acting actor's token. */
export async function startTablePick(actor) {
  // Also waiting on an area placement (its banner is the same element, § 33).
  if (waiting || document.getElementById("pt-picking")) return;
  const handler = handlerFor();
  const scene = tabletScene();
  if (!handler || !scene) return ui.notifications.warn(localize("Targets.Error.noHandler"));
  if (!tokenOfActor(actor)) return ui.notifications.warn(localize("Targets.Error.noToken", { name: actor?.name ?? "" }));

  const banner = document.createElement("div");
  banner.id = "pt-picking";
  banner.innerHTML = `
    <i class="fa-solid fa-hand-pointer" aria-hidden="true"></i>
    <span class="pt-picking-text"></span>
    <button type="button" data-picking="done"><i class="fa-solid fa-check"></i> <span></span></button>
    <button type="button" data-picking="cancel"><i class="fa-solid fa-xmark"></i> <span></span></button>`;
  banner.querySelector(".pt-picking-text").textContent = localize("TablePick.Waiting", { handler: handler.name });
  banner.querySelector("[data-picking=done] span").textContent = localize("TablePick.Done");
  banner.querySelector("[data-picking=cancel] span").textContent = localize("TablePick.Cancel");
  banner.addEventListener("click", (event) => {
    const choice = event.target.closest("[data-picking]")?.dataset.picking;
    if (!choice) return;
    closeWaiting({ restore: choice === "cancel" });
    handler.query(END, { userId: game.user.id }).catch(() => {});
  });
  document.body.append(banner);
  document.body.classList.add("pt-picking");
  waiting = { before: targetIds(), banner };

  let result;
  try {
    result = await handler.query(PICK, { userId: game.user.id, sceneId: scene.id, label: actor?.name ?? "" }, { timeout: PICK_TIMEOUT_MS });
  } catch (err) {
    console.warn(`${MODULE_ID} | picking at the table failed`, err);
    result = { error: "failed" };
  }
  if (!waiting) return; // finished here already
  if (result?.error) {
    closeWaiting({ restore: false });
    const key = result.error === "busy" ? "TablePick.Busy" : result.error === "scene" ? "Targets.Error.scene" : "Targets.Error.failed";
    return ui.notifications.warn(localize(key, { user: result.by ?? "" }));
  }
  if (result?.done) setTargets(result.ids ?? []);
  closeWaiting({ restore: !!result?.cancelled });
}

// --- Registration --------------------------------------------------------------------------------------

/** At `init`, every client. */
export function registerTablePick() {
  CONFIG.queries[PICK] = startPick;
  CONFIG.queries[END] = endPick;
  CONFIG.queries[APPLY] = applyPick;
}

/** At `setup` on a client with a canvas: before tokens are drawn (their mouse managers keep these functions). */
export function installTablePickClicks() {
  if (!isTablet()) wrapTokenClicks();
}
