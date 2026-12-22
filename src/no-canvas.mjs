/**
 * Canvas stand-ins on a tablet. § 35
 *
 * A tablet has no canvas, so everything that asks the canvas for tokens got nothing, or threw:
 *
 * - `Actor#getActiveTokens` returns [] without a canvas, so PF1 gives item scripts `token` undefined
 *   (`actor.token?.object ?? actor.getActiveTokens()[0]`) and every script needing it stopped.
 * - `canvas.tokens` does not exist, so "apply to selected" buttons (PF1's damage and healing, astora's
 *   Buff Delivery and Quick Damage), `canvas.tokens.placeables` and `canvas.tokens.setTargets` threw.
 * - `canvas.grid` and `canvas.dimensions` follow the drawn scene, so they are null.
 *
 * On a tablet these answer from the tablet's scene (§ 3.4) with token stand-ins (§ 7.4). The selected
 * token is the token of the actor whose sheet is open. `canvas.scene` and `canvas.ready` are left as
 * they are: PF1 and core decide "is there a map to draw on" from them, and there is none.
 *
 * Sequencer: effects are broadcast to the other clients before the local one plays; locally there is
 * nothing to draw on, so the local play is a no-op and the rest of a sequence (thenDo, a teleport's
 * move) still runs here, where its variables live.
 */

import { MODULE_ID, log } from "./const.mjs";
import { tabletScene } from "./scene.mjs";
import { setSelectionSource, setTargets, standIn, tokenOfActor } from "./targets.mjs";
import { pickedSelection } from "./actor-pick.mjs";

const sceneTokens = () => tabletScene()?.tokens.contents ?? [];

/** The token stand-in layer that answers for `canvas.tokens`. */
const tokenLayer = {
  get isStandIn() { return true; },
  get placeables() { return sceneTokens().map(standIn); },
  // The character chosen for an apply-to-selected tap (§ 36.1), else the open sheet's.
  get controlled() { return pickedSelection()?.list ?? this.placeables.filter((t) => t.controlled); },
  get ownedTokens() { return sceneTokens().filter((t) => t.isOwner).map(standIn); },
  get(id) { return standIn(tabletScene()?.tokens.get(id)) ?? undefined; },
  setTargets(ids, { mode = "replace" } = {}) { setTargets(ids, { mode }); },
  // Calls core makes on the token layer (an actor's ownership changing), with nothing to draw.
  releaseAll() { return 0; },
  cycleTokens() { return null; },
};

function defineCanvasStandIns() {
  const define = (name, get) => {
    if (Object.getOwnPropertyDescriptor(canvas, name)) return;
    Object.defineProperty(canvas, name, { get, configurable: true });
  };
  define("tokens", () => tokenLayer);
  define("grid", () => tabletScene()?.grid ?? null);
  define("dimensions", () => tabletScene()?.dimensions ?? null);
}

/** MIXED on `Actor#getActiveTokens`: from the tablet's scene, documents or stand-ins for the placeables. */
function patchActiveTokens() {
  libWrapper.register(MODULE_ID, "CONFIG.Actor.documentClass.prototype.getActiveTokens", function (wrapped, linked = false, document = false) {
    if (canvas?.ready) return wrapped(linked, document);
    const scene = tabletScene();
    if (!scene) return [];
    const tokens = [];
    for (const t of this.getDependentTokens({ linked, scenes: scene })) {
      if (t !== scene.tokens.get(t.id)) continue;
      tokens.push(document ? t : standIn(t));
    }
    return tokens;
  }, "MIXED");
}

/**
 * Core floats "+Bless" over an actor's tokens when an effect changes, with no check for a canvas
 * (`canvas.interface`); with tokens to hand it now, it would draw on one that is not there. No hook.
 */
function quietScrollingStatus() {
  if (typeof CONFIG.ActiveEffect.documentClass.prototype._displayScrollingStatus !== "function") return;
  libWrapper.register(MODULE_ID, "CONFIG.ActiveEffect.documentClass.prototype._displayScrollingStatus", function (wrapped, ...args) {
    if (!canvas?.ready) return;
    return wrapped(...args);
  }, "MIXED");
}

/** Sequencer effects from a tablet: broadcast as usual, nothing to draw locally. */
function quietSequencer() {
  const manager = globalThis.Sequencer?.EffectManager;
  if (!manager?._playEffect) return;
  const original = manager._playEffect;
  manager._playEffect = function (data, ...rest) {
    if (canvas?.ready) return original.call(this, data, ...rest);
    return { duration: Promise.resolve(Number(data?.duration) || 0), promise: Promise.resolve() };
  };
}

/** Tablet only, at `ready`. `getSelectedActor` returns the actor whose sheet is open. */
export function installNoCanvas({ getSelectedActor }) {
  setSelectionSource(() => {
    const picked = pickedSelection();
    if (picked) return picked.doc;
    const actor = getSelectedActor();
    return actor ? tokenOfActor(actor) : null;
  });
  defineCanvasStandIns();
  patchActiveTokens();
  quietScrollingStatus();
  quietSequencer();
  log("canvas stand-ins ready");
}

