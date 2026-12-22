/**
 * Doing something at the table for a tablet. § 35.2, § 36.2
 *
 * A tablet has no map, so anything that needs a pick on one (a spot for a teleport, a seat on a mount)
 * is run on the tablet's handler instead: the handler gets a banner ("Matt: pick a spot for Shadow
 * Jump") and the module's own picker, and the tablet waits with a Cancel button and goes on with the
 * answer. One handoff at a time on a screen, with targeting (§ 7.3) and area placement (§ 33).
 *
 * Modules register a task by name on every client, and a tablet asks for it:
 *
 *   api.atTable.register("my-mod.pickSeat", { run: async (args, { user, signal }) => answer });
 *   const answer = await api.atTable.ask("my-mod.pickSeat", args, { label: "pick a seat on Horse" });
 *
 * `run` gets the arguments as sent (plain data: uuids, not documents) and resolves with plain data;
 * `signal` aborts when the tablet or the handler cancels, and `run` should then stop and resolve
 * (null is fine). `ask` resolves with that answer, or null when cancelled or refused (with a warning).
 *
 * Built in: Sequencer's crosshair (`Sequencer.Crosshair.show` on a tablet asks for it), for scripts
 * that pick a spot with it. Callbacks are functions and stay behind, so the crosshair on the handler
 * has Sequencer's own look; a feature that recolors its crosshair registers its own task (astora's
 * teleport does).
 */

import { MODULE_ID, isTablet, localize } from "./const.mjs";
import { handlerFor, tabletScene } from "./scene.mjs";

const ASK = `${MODULE_ID}.tableTask`;
const END = `${MODULE_ID}.endTableTask`;
const TASK_TIMEOUT_MS = 10 * 60 * 1000;
const CROSSHAIR = `${MODULE_ID}.crosshair`;

const tasks = new Map();

const plain = (value) => JSON.parse(JSON.stringify(value ?? null, (key, v) => (typeof v === "function" ? undefined : v)));

/** Registers a task this client can run for a tablet. Every client, at `init` or `ready`. */
export function registerTableTask(name, { run, hint = "", icon = "fa-solid fa-location-crosshairs" } = {}) {
  if (typeof run !== "function") throw new Error(`${MODULE_ID} | table task ${name} needs a run function`);
  tasks.set(name, { run, hint, icon });
}

// --- Handler side ------------------------------------------------------------------------------------

/** The task running here for a tablet: { user, controller }. */
let session = null;

async function onAsk({ userId, sceneId, name, args, label, hint } = {}) {
  const task = tasks.get(name);
  if (!task) return { error: "unavailable" };
  if (!canvas?.ready || canvas.scene?.id !== sceneId) return { error: "scene" };
  const user = game.users.get(userId);
  if (!user) return { error: "user" };
  if (session || document.getElementById("pt-table-pick")) return { error: "busy", by: session?.user.name ?? "" };

  const controller = new AbortController();
  session = { user, controller };
  const banner = showBanner(user, label, hint || task.hint, task.icon, () => controller.abort());
  try {
    const answer = await task.run(args ?? {}, { user, signal: controller.signal });
    if (controller.signal.aborted || answer == null || answer === false) return { cancelled: true };
    return { answer: plain(answer) };
  } catch (err) {
    console.error(`${MODULE_ID} | ${name} for ${user.name} failed`, err);
    return { error: "failed" };
  } finally {
    banner.remove();
    session = null;
  }
}

function onEnd({ userId } = {}) {
  if (session?.user.id !== userId) return false;
  session.controller.abort();
  return true;
}

function showBanner(user, label, hint, iconClass, cancel) {
  const banner = document.createElement("div");
  banner.id = "pt-table-pick";
  banner.style.setProperty("--pt-pick-color", user.color?.css ?? String(user.color ?? "#ee9b3a"));
  banner.innerHTML = `
    <i class="${iconClass}" aria-hidden="true"></i>
    <div class="pt-table-pick-text"><strong></strong><span></span></div>
    <button type="button" data-pick="cancel"><i class="fa-solid fa-xmark"></i> <span></span></button>`;
  banner.querySelector("strong").textContent = localize("TableTask.Banner", { user: user.name, label });
  banner.querySelector(".pt-table-pick-text span").textContent = hint || localize("TableTask.Hint");
  banner.querySelector("[data-pick=cancel] span").textContent = localize("TablePick.Cancel");
  banner.addEventListener("click", (event) => {
    if (event.target.closest("[data-pick=cancel]")) cancel();
  });
  document.body.append(banner);
  return banner;
}

// --- Tablet side -------------------------------------------------------------------------------------

function showWaiting(handler, label, iconClass) {
  const banner = document.createElement("div");
  banner.id = "pt-picking";
  banner.innerHTML = `
    <i class="${iconClass}" aria-hidden="true"></i>
    <span class="pt-picking-text"></span>
    <button type="button" class="pt-no-busy" data-picking="cancel"><i class="fa-solid fa-xmark"></i> <span></span></button>`;
  banner.querySelector(".pt-picking-text").textContent = localize("TableTask.Waiting", { label, handler: handler.name });
  banner.querySelector("[data-picking=cancel] span").textContent = localize("TablePick.Cancel");
  document.body.append(banner);
  document.body.classList.add("pt-picking");
  const close = () => {
    banner.remove();
    document.body.classList.remove("pt-picking");
  };
  const cancelled = new Promise((resolve) => {
    banner.addEventListener("click", (event) => {
      if (!event.target.closest("[data-picking=cancel]")) return;
      handler.query(END, { userId: game.user.id }).catch(() => {});
      resolve({ cancelled: true });
    });
  });
  return { close, cancelled };
}

/**
 * Asks the handler to run a task. Resolves with its answer, or null (cancelled, refused or failed; a
 * refusal or failure warns). `label` finishes "Matt: …" on the handler and "… on Sam's screen" here.
 */
export async function askTable(name, args = {}, { label = "", hint = "", icon = "fa-solid fa-location-crosshairs" } = {}) {
  const handler = handlerFor();
  const scene = tabletScene();
  if (!handler || !scene) {
    ui.notifications.warn(localize("Targets.Error.noHandler"));
    return null;
  }
  if (document.getElementById("pt-picking")) {
    ui.notifications.warn(localize("AreaPlace.Pending"));
    return null;
  }
  label ||= localize("TablePoint.Spot");
  const waiting = showWaiting(handler, label, icon);
  let reply;
  try {
    reply = await Promise.race([
      handler.query(ASK, { userId: game.user.id, sceneId: scene.id, name, args: plain(args), label, hint }, { timeout: TASK_TIMEOUT_MS }),
      waiting.cancelled,
    ]);
  } catch (err) {
    console.warn(`${MODULE_ID} | ${name} at the table failed`, err);
    reply = { error: "failed" };
  } finally {
    waiting.close();
  }
  if (reply?.answer != null) return reply.answer;
  if (reply?.error) {
    const key = reply.error === "busy" ? "AreaPlace.Busy" : reply.error === "scene" ? "Targets.Error.scene" : "TablePoint.Failed";
    ui.notifications.warn(localize(key, { user: reply.by ?? "", item: label }));
  }
  return null;
}

// --- Sequencer's crosshair -----------------------------------------------------------------------------

/**
 * Shows Sequencer's crosshair and resolves with what it picked (a CrosshairsDocument) or false. The
 * signal closes it: Sequencer has no cancel call, but destroying the crosshair removes its listeners.
 */
export function showCrosshair(config, callbacks = {}, signal = null) {
  const crosshair = globalThis.Sequencer.Crosshair;
  let placeable = null;
  const showKey = crosshair.CALLBACKS?.SHOW ?? "show";
  const given = callbacks[showKey];
  const wrapped = {
    ...callbacks,
    [showKey]: (shown, ...rest) => {
      placeable = shown;
      return given?.(shown, ...rest);
    },
  };
  const shown = original(config, wrapped);
  if (!signal) return shown;
  return new Promise((resolve, reject) => {
    const abort = () => {
      try {
        if (placeable && !placeable.destroyed) placeable.destroy();
      } catch (err) {
        console.warn(`${MODULE_ID} | closing the crosshair`, err);
      }
      resolve(false);
    };
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    shown.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

// Sequencer's own show, before the tablet's wrapper below.
let original = (config, callbacks) => globalThis.Sequencer.Crosshair.show(config, callbacks);

async function runCrosshair({ config, objUuid } = {}, { signal }) {
  if (!globalThis.Sequencer?.Crosshair?.show) throw new Error("Sequencer is not active here");
  const obj = objUuid ? fromUuidSync(objUuid)?.object ?? null : null;
  if (objUuid && !obj) throw new Error(`no token for ${objUuid}`);
  if (obj) config = { ...config, location: { ...(config.location ?? {}), obj } };
  const picked = await showCrosshair(config, {}, signal);
  if (!picked) return null;
  return { point: typeof picked.toObject === "function" ? picked.toObject() : picked };
}

/** Sequencer.Crosshair.show on a tablet: the same crosshair on the handler's screen. */
async function crosshairAtTable(config = {}) {
  const location = config.location ?? {};
  const obj = location.obj;
  const objUuid = obj ? (obj.document?.uuid ?? obj.uuid ?? null) : null;
  const sent = { ...config, location: { ...location, obj: undefined } };
  const label = config.label?.text ? localize("TablePoint.For", { label: config.label.text }) : "";
  const answer = await askTable(CROSSHAIR, { config: sent, objUuid }, { label, hint: localize("TablePoint.Hint") });
  return answer?.point ?? false;
}

// --- Registration --------------------------------------------------------------------------------------

/** At `init`, every client. */
export function registerTableTasks() {
  CONFIG.queries[ASK] = onAsk;
  CONFIG.queries[END] = onEnd;
  registerTableTask(CROSSHAIR, { run: runCrosshair, hint: "" });
}

/** At `ready` (Sequencer sets its API at `init`); the wrapper is tablet only. */
export function installTableTasks() {
  const crosshair = globalThis.Sequencer?.Crosshair;
  if (!crosshair?.show) return;
  const show = crosshair.show.bind(crosshair);
  original = show;
  if (!isTablet()) return;
  crosshair.show = function (config, callbacks) {
    if (canvas?.ready) return show(config, callbacks);
    return crosshairAtTable(config);
  };
}
