/**
 * Deferred preparation of hidden NPCs on a tablet. § 17.4 (candidate 1), § 18
 *
 * An actor the user cannot see (no permission) and no player owns is not prepared when core asks
 * (login, and every update). Its `system`, and each of its items' `system`, becomes an accessor:
 * the first read prepares the actor, puts the plain values back, and marks the actor hot. Hot actors
 * prepare normally from then on. Core reassigns `system` in `_initialize`; the setter turns the
 * accessor back into a plain property, and the next skipped preparation arms it again.
 */

import { MODULE_ID, error, log } from "./const.mjs";

const hot = new Set();   // actor uuids prepared on demand at least once
const armed = new Set(); // actor uuids currently waiting for a first read
let skipped = 0;
let peeking = 0;         // > 0: reads of an armed `system` get the unprepared values (§ 39)
/** On-demand preparations logged with the reading call's stack: what made a deferred actor prepare. */
const TRACED = 5;

function shouldDefer(actor) {
  if (hot.has(actor.uuid)) return false;
  try {
    if (game.user.isGM) return false;
    if (actor.testUserPermission(game.user, "LIMITED")) return false;
    if (actor.hasPlayerOwner) return false;
  } catch {
    return false;
  }
  return true;
}

function plain(doc, value) {
  Object.defineProperty(doc, "system", { value, writable: true, configurable: true, enumerable: true });
}

/** Puts plain `system` values back on the actor and its items, then prepares it. */
function materialize(actor, prepare) {
  if (!armed.has(actor.uuid)) return;
  armed.delete(actor.uuid);
  hot.add(actor.uuid);
  if (hot.size <= TRACED) log(`prepared ${actor.name} on demand`, new Error().stack);
  for (const doc of [actor, ...(actor.items ?? [])]) {
    const descriptor = Object.getOwnPropertyDescriptor(doc, "system");
    if (descriptor?.get) plain(doc, descriptor.get.raw);
  }
  prepare.call(actor);
}

function arm(doc, actor, prepare) {
  const current = Object.getOwnPropertyDescriptor(doc, "system");
  const raw = current?.get ? current.get.raw : doc.system;
  const get = function () {
    if (peeking) return raw;
    materialize(actor, prepare);
    return this.system;
  };
  get.raw = raw;
  Object.defineProperty(doc, "system", {
    get,
    set(value) { plain(this, value); },
    configurable: true,
    enumerable: true,
  });
}

/** MIXED on the Actor class's `_safePrepareData`. Runs at `init` on a tablet, before documents load. */
export function registerDeferral() {
  if (!game.settings.get(MODULE_ID, "deferHiddenActors")) return;
  if (typeof CONFIG.Actor.documentClass.prototype._safePrepareData !== "function") {
    error("deferred preparation: no _safePrepareData on the Actor class; disabled");
    return;
  }
  libWrapper.register(MODULE_ID, "CONFIG.Actor.documentClass.prototype._safePrepareData", function (wrapped, ...args) {
    if (this.documentName !== "Actor" || !shouldDefer(this)) return wrapped(...args);
    skipped++;
    armed.add(this.uuid);
    const prepare = () => wrapped(...args);
    arm(this, this, prepare);
    for (const item of this.items ?? []) arm(item, this, prepare);
  }, "MIXED");
  registerTokenSenses();
  registerCombatantResource();
  registerEffectPeek();
  Hooks.once("ready", () => log(`deferred preparation of ${armed.size} hidden actors at login`));
}

/**
 * Tokens of deferred actors skip PF1's senses sync. § 39
 *
 * PF1 builds a token's sight and detection modes from its actor's senses (`_syncSenses`, run from the
 * token's `prepareDerivedData` and from actor updates). Reading `actor.system` there prepared every
 * deferred NPC standing on any scene: 91 of 133 s at login on a world with 268 unlinked tokens. A
 * tablet draws no canvas, so those modes are never read. MIXED, so it holds with pf1-lighting's own
 * wrap of the same method.
 */
function registerTokenSenses() {
  if (typeof CONFIG.Token?.documentClass?.prototype?._syncSenses !== "function") return;
  libWrapper.register(MODULE_ID, "CONFIG.Token.documentClass.prototype._syncSenses", function (wrapped, ...args) {
    let actor = null;
    try {
      actor = this.actor;
    } catch {
      // A broken actor reference is PF1's to report; run it unchanged.
    }
    if (actor && shouldDefer(actor)) return;
    return wrapped(...args);
  }, "MIXED");
}

/**
 * Combatants of deferred actors track no resource. § 39
 *
 * `Combatant#updateResource` (core and PF1) reads the tracked resource from `actor.system` in every
 * combatant's `prepareDerivedData`: 28 s at login with a 76-combatant combat. The tracker shows a
 * combatant's resource only at Observer permission or above, and a deferred actor has not even
 * Limited, so null is what the player would see anyway.
 */
function registerCombatantResource() {
  if (typeof CONFIG.Combatant?.documentClass?.prototype?.updateResource !== "function") return;
  libWrapper.register(MODULE_ID, "CONFIG.Combatant.documentClass.prototype.updateResource", function (wrapped, ...args) {
    let actor = null;
    try {
      actor = this.actor;
    } catch {
      // As for tokens: leave a broken reference to the original.
    }
    if (!actor || !shouldDefer(actor)) return wrapped(...args);
    return (this.resource = null);
  }, "MIXED");
}

/**
 * A deferred actor's temporary effects come from its stored data. § 39
 *
 * The combat tracker lists each combatant's `actor.temporaryEffects` as status icons, which players
 * see on enemies too. PF1 decides an item effect is active from its parent item (`isSuppressed` →
 * `isActive`), reading `system.active`, `disabled`, `equipped`, `quantity`, `hp.value`, `implanted`,
 * `slot` and `hideFromToken`: stored fields that preparation does not change. Reading them through
 * the accessor prepared every combatant's actor (22 s for a 76-combatant combat), so for the length of
 * this getter an armed `system` answers with the unprepared values instead.
 */
function registerEffectPeek() {
  libWrapper.register(MODULE_ID, "CONFIG.Actor.documentClass.prototype.temporaryEffects", function (wrapped) {
    if (!armed.has(this.uuid)) return wrapped();
    peeking++;
    try {
      return wrapped();
    } finally {
      peeking--;
    }
  }, "WRAPPER");
}

/** For checks and benchmarks: how many actors are waiting, prepared on demand, and skips so far. */
export function deferralStats() {
  return { waiting: armed.size, preparedOnDemand: hot.size, skippedPreparations: skipped };
}
