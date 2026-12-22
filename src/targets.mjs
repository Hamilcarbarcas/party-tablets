/**
 * Targets on a tablet. § 7.1, § 7.4, § 27.4 step 1
 *
 * A tablet has no Token placeables, so `game.user.targets` holds stand-ins: one lightweight object per
 * TokenDocument, carrying what PF1 and the mods read from a target (the document, its actor and
 * combatant, position, size, bounds). The set is core's own UserTargets, so `targetToken` fires as
 * usual. Every change is broadcast with the tablet's scene, so the canvas clients draw the markers in
 * this player's color.
 *
 * Core's `User#_onUpdateTokenTargets` (PF1 calls it to clear targets after an attack) reads
 * `canvas.scene.id`, which throws without a canvas; on a tablet it is redirected here.
 */

import { MODULE_ID, log } from "./const.mjs";
import { tabletScene } from "./scene.mjs";

const standIns = new WeakMap(); // TokenDocument → TokenStandIn, so a target keeps its identity

// The "selected" token on a tablet: the open sheet's actor's token (§ 35). Set by the shell.
let selectedDoc = () => null;
export function setSelectionSource(fn) {
  selectedDoc = fn;
}

/** What target readers use from a Token, from the document alone. */
export class TokenStandIn {
  constructor(document) {
    this.document = document;
    /** Users targeting this token; core's Token has the same set. */
    this.targeted = new Set();
  }

  get isStandIn() { return true; }
  get id() { return this.document.id; }
  get name() { return this.document.name; }
  get actor() { return this.document.actor; }
  get scene() { return this.document.parent; }
  get combatant() { return this.document.combatant; }
  get isOwner() { return this.document.isOwner; }
  get x() { return this.document.x; }
  get y() { return this.document.y; }
  get elevation() { return this.document.elevation; }
  get w() { return this.#size().width; }
  get h() { return this.#size().height; }
  get bounds() {
    const { width, height } = this.#size();
    return new PIXI.Rectangle(this.document.x, this.document.y, width, height);
  }
  get center() {
    const { width, height } = this.#size();
    return { x: this.document.x + width / 2, y: this.document.y + height / 2 };
  }
  // Placeable state that a no-canvas client answers the same way for every token.
  get visible() { return true; }
  get isVisible() { return true; }
  get isPreview() { return false; }
  get controlled() { return selectedDoc() === this.document; }
  get destroyed() { return false; }
  get rendered() { return true; }
  get mesh() { return null; }
  // Placeable methods callers use for show, here with nothing to draw (§ 35).
  refresh() { return this; }
  renderFlags = { set() {} };
  control() { return false; }
  release() { return false; }
  setTarget(targeted = true, { releaseOthers = true } = {}) {
    setTargets([this.id], { mode: targeted ? (releaseOthers ? "replace" : "acquire") : "release" });
  }

  #size() {
    const doc = this.document;
    if (typeof doc.getSize === "function") return doc.getSize();
    const grid = doc.parent?.grid?.size ?? 100;
    return { width: doc.width * grid, height: doc.height * grid };
  }
}

/** The stand-in for a TokenDocument (the same object every time), or null. */
export function standIn(document) {
  if (!document || document.documentName !== "Token") return null;
  let entry = standIns.get(document);
  if (!entry) standIns.set(document, (entry = new TokenStandIn(document)));
  return entry;
}

/** An actor's token on the tablet's scene (a synthetic actor's own token if it is there), or null. */
export function tokenOfActor(actor) {
  const scene = tabletScene();
  if (!actor || !scene) return null;
  if (actor.isToken) return actor.token?.parent === scene ? actor.token : null;
  return scene.tokens.find((t) => t.actorLink && t.actorId === actor.id) ?? scene.tokens.find((t) => t.actorId === actor.id) ?? null;
}

/**
 * PF1's `ItemPF#use` takes the acting token from the canvas (`actor.getActiveTokens`), which is empty
 * without one, so every use on a tablet had no token and everything positional (flanking, range, cover)
 * switched off or threw. Supplies the actor's TokenDocument on the tablet's scene when none was given.
 * § 27.3
 */
function supplyUseToken() {
  const ItemPF = globalThis.pf1?.documents?.item?.ItemPF;
  if (!ItemPF) return;
  const supply = function (wrapped, options = {}, ...rest) {
    if (!canvas?.ready && !options?.token && this.actor) {
      const token = tokenOfActor(this.actor);
      if (token) options = { ...options, token };
    }
    return wrapped(options, ...rest);
  };
  if (globalThis.libWrapper) {
    libWrapper.register(MODULE_ID, "pf1.documents.item.ItemPF.prototype.use", supply, libWrapper.WRAPPER);
  } else {
    const original = ItemPF.prototype.use;
    ItemPF.prototype.use = function (...args) { return supply.call(this, original.bind(this), ...args); };
  }
}

/** Target ids on the tablet's scene. */
export function targetIds() {
  return game.user.targets.ids;
}

/**
 * Replaces, adds to or removes from the tablet's targets, then broadcasts. Ids not on the tablet's
 * scene are skipped, as core skips ids it cannot find on the canvas.
 * @param {string[]} ids
 * @param {{mode?: "replace"|"acquire"|"release", broadcast?: boolean}} [options]
 */
export function setTargets(ids, { mode = "replace", broadcast = true } = {}) {
  const scene = tabletScene();
  const wanted = new Set(ids ?? []);
  const targets = game.user.targets;
  if (mode === "replace") {
    for (const t of [...targets]) if (!wanted.has(t.id)) release(t);
  }
  for (const id of wanted) {
    const doc = scene?.tokens.get(id);
    const entry = standIn(doc);
    if (!entry) continue;
    if (mode === "release") release(entry);
    else acquire(entry);
  }
  if (broadcast) broadcastTargets();
}

function acquire(entry) {
  entry.targeted.add(game.user);
  game.user.targets.add(entry);
}

function release(entry) {
  entry.targeted?.delete(game.user);
  game.user.targets.delete(entry);
}

/** Tells the canvas clients this tablet's scene and targets in one message (they need both). */
export function broadcastTargets() {
  game.user.broadcastActivity({ sceneId: tabletScene()?.id ?? null, targets: targetIds() });
}

/** Tablet only, at `ready`. */
export function installTargets() {
  const proto = foundry.documents.User.prototype;
  const original = proto._onUpdateTokenTargets;
  proto._onUpdateTokenTargets = function (targetIds = []) {
    if (canvas?.ready) return original.call(this, targetIds);
    // Callers broadcast themselves (PF1 does after clearing); only the local set changes here.
    if (this.isSelf) setTargets(targetIds, { broadcast: false });
  };

  supplyUseToken();

  Hooks.on("partyTablets.sceneChanged", () => {
    if (game.user.targets.size) setTargets([], { broadcast: false });
  });
  Hooks.on("deleteToken", (doc) => {
    const entry = standIns.get(doc);
    if (entry && game.user.targets.has(entry)) setTargets([doc.id], { mode: "release" });
  });
  log("targets ready");
}
