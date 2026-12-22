/**
 * Targets on a tablet. § 7.1, § 7.4, § 27.4 step 1
 *
 * A tablet has no Token placeables, so `game.user.targets` holds stand-ins: one lightweight object per
 * TokenDocument, carrying what PF1 and the mods read from a target (the document, its actor and
 * combatant, position, size, bounds). The set is core's own UserTargets, so `targetToken` fires as
 * usual. Every change is broadcast with the tablet's scene, so the canvas clients draw the markers in
 * this player's color.
 *
 * PF1 collects an action's targets only with a canvas, so the tablet collects them itself
 * (`collectTargets`, from area-place.mjs) and maps the picks of PF1's target limit dialog to stand-ins.
 */

import { MODULE_ID, log } from "./const.mjs";
import { tabletLevel, tabletScene } from "./scene.mjs";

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
    return this.document.getSize();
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
 * PF1 takes the acting token from `actor.getActiveTokens(true, true)`, linked tokens only (no-canvas.mjs
 * answers it from the tablet's scene). Without a token everything positional (flanking, range, cover,
 * an area's origin) switches off, so an unlinked token of the actor is supplied here. § 27.3
 */
function supplyUseToken() {
  Hooks.on("pf1.action.shared.init", (action, _useOptions, options) => {
    if (canvas?.ready || !action?.actor) return;
    options.token ??= tokenOfActor(action.actor);
  });
}

/**
 * The targets of a use from a tablet. PF1 collects them right after placing its area, but only with a
 * canvas (`shared.useTargets && canvas.scene`), so every attack from a tablet had none. The same step,
 * without the canvas test; called where PF1's skipped one would run (area-place.mjs).
 */
export async function collectTargets(actionUse) {
  const shared = actionUse.shared;
  shared.useTargets ??= actionUse.action.hasTargets;
  if (shared.useTargets) await actionUse.getTargets();
}

/**
 * MIXED on ActionUse#_filterTargets, tablet only. With more targets than the action allows PF1 opens a
 * pick dialog and maps the picks through `TokenDocument#object`, which is null without a canvas, so
 * every pick was lost. PF1 filters here with its limit lifted; then the same dialog runs, and the picks
 * become stand-ins. Cancelled, the targets stay as they were, as in PF1.
 */
async function filterTargets(wrapped, targets, ...rest) {
  if (canvas?.ready) return wrapped(targets, ...rest);
  const shared = this.shared;
  const limit = shared.maxTargets;
  shared.maxTargets = 0;
  let filtered;
  try {
    filtered = await wrapped(targets, ...rest);
  } finally {
    shared.maxTargets = limit;
  }
  if (!limit || filtered.size <= limit) return filtered;
  const { SECRET, NEUTRAL } = CONST.TOKEN_DISPOSITIONS;
  let picks = await pf1.utils.dialog.getToken({
    reference: this.token,
    tokens: [...filtered].map((t) => t.document).filter((doc) => doc.disposition !== SECRET || game.user.isGM),
    multiple: true,
    maximum: limit,
    selected: [...filtered].slice(0, limit).map((t) => t.id),
  }, [NEUTRAL, SECRET]);
  if (!picks) return filtered;
  if (!Array.isArray(picks)) picks = [picks];
  return new Set(picks.map((doc) => standIn(doc)).filter(Boolean));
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
  game.user.broadcastActivity({ sceneId: tabletScene()?.id ?? null, levelId: tabletLevel(), targets: targetIds() });
}

/** Tablet only, at `ready`. */
export function installTargets() {
  supplyUseToken();
  libWrapper.register(MODULE_ID, "pf1.components.ActionUse.prototype._filterTargets", filterTargets, "MIXED");

  Hooks.on("partyTablets.sceneChanged", () => {
    if (game.user.targets.size) setTargets([], { broadcast: false });
  });
  Hooks.on("deleteToken", (doc) => {
    const entry = standIns.get(doc);
    if (entry && game.user.targets.has(entry)) setTargets([doc.id], { mode: "release" });
  });
  log("targets ready");
}
