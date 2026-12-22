/**
 * The handler's side of targeting: answers a tablet's `targetFacts` query from its canvas. § 7.2, § 27.1
 *
 * Registered on every client (a GM or a display may be any tablet's handler). For the tablet's acting
 * token it returns each token that token can see, with distance and, when pf1-cover-and-sight is
 * active, cover (melee and ranged) and concealment. The tablet builds names and art from its own copy
 * of the scene, so only ids and facts travel.
 *
 * Seeing: the acting token's own vision source when this client has one (a party-screens display keeps
 * one per party token), run through that token's detection modes the way core's testVisibility does for
 * every source; otherwise a wall line-of-sight test from its center. The handler's own view (a GM sees
 * everything) is never used. Only tokens on, or visible from, the acting token's floor are listed.
 */

import { MODULE_ID } from "./const.mjs";

export const TARGET_FACTS = `${MODULE_ID}.targetFacts`;

/** At `init`, every client. */
export function registerQueries() {
  CONFIG.queries[TARGET_FACTS] = targetFacts;
}

/**
 * @param {{userId: string, sceneId: string, tokenId: string}} data
 * @returns {Promise<{sceneId, tokenId, facts: object[], ms: number}|{error: string}>}
 */
async function targetFacts({ userId, sceneId, tokenId } = {}) {
  const started = performance.now();
  if (!canvas?.ready || canvas.scene?.id !== sceneId) return { error: "scene" };
  const from = canvas.tokens.get(tokenId);
  const user = game.users.get(userId);
  // The asking user is not passed to query handlers; at least only owners get a token's view.
  if (!from || !user || !from.actor?.testUserPermission(user, "OWNER")) return { error: "token" };

  const coverApi = game.modules.get("pf1-cover-and-sight")?.active ? game.modules.get("pf1-cover-and-sight").api?.cover : null;
  const level = canvas.scene.levels.get(from.document.level) ?? canvas.level;
  const facts = [];
  for (const token of canvas.tokens.placeables) {
    if (token === from || token.isPreview || token.document.hidden || !token.actor) continue;
    if (!token.document.includedInLevel(level)) continue;
    if (!canSee(from, token, level)) continue;
    facts.push({ id: token.id, distance: distanceBetween(from, token), ...coverFacts(coverApi, from, token) });
  }
  return { sceneId, tokenId, facts, ms: Math.round(performance.now() - started) };
}

/**
 * Whether `from` sees `target`: its own vision source through its detection modes, else line of sight.
 * As in core's own test, blindness stops basic sight and light perception only, so a blinded creature
 * still lists what its tremorsense or blindsense finds.
 */
function canSee(from, target, level) {
  const source = from.vision;
  const tolerance = Math.min(target.w, target.h) / 4;
  if (source?.active) {
    const config = canvas.visibility._createVisibilityTestConfig([target.center], { tolerance, object: target });
    const modes = CONFIG.Canvas.detectionModes;
    for (const [id, mode] of Object.entries(from.document.detectionModes)) {
      if (source.isBlinded && ((id === "basicSight") || (id === "lightPerception"))) continue;
      if (modes[id]?.testVisibility(source, mode, config) === true) return true;
    }
    return false;
  }
  // No vision source on this client: walls only, to the center and the corners pulled in a little.
  const backend = CONFIG.Canvas.polygonBackends.sight;
  const origin = { ...from.center, elevation: from.document.elevation };
  const { x, y } = target.document;
  const { w, h } = target;
  const inset = tolerance;
  const points = [
    target.center,
    { x: x + inset, y: y + inset }, { x: x + w - inset, y: y + inset },
    { x: x + inset, y: y + h - inset }, { x: x + w - inset, y: y + h - inset },
  ];
  return points.some((p) => !backend.testCollision(origin, { ...p, elevation: target.document.elevation }, { type: "sight", mode: "any", level }));
}

/** Feet, the way roll-bonuses measures (PF edge to edge, with elevation) when it is active, else center to center. */
function distanceBetween(from, target) {
  const Helper = game.modules.get("ckl-roll-bonuses")?.api?.utils?.PositionalHelper;
  try {
    if (Helper) return Math.round(new Helper(from, target).distance());
  } catch {
    // Fall through to the grid.
  }
  return Math.round(canvas.grid.measurePath([from.center, target.center]).distance);
}

function coverFacts(api, from, target) {
  if (!api?.assess) return {};
  try {
    const melee = api.assess(from, target, { mode: "melee" });
    const ranged = api.assess(from, target, { mode: "ranged" });
    return {
      cover: { melee: melee?.cover?.grade ?? "none", ranged: ranged?.cover?.grade ?? "none" },
      concealment: ranged?.concealment?.grade ?? melee?.concealment?.grade ?? "none",
    };
  } catch (err) {
    console.error(`${MODULE_ID} | cover for ${target.name} failed`, err);
    return {};
  }
}
