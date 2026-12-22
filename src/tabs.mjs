/**
 * Actor tabs. § 5
 *
 * Owned actors have permanent tabs: closing one only closes its sheet, and the tab stays. Observed
 * actors are opened from the actor list and leave the bar when closed. Owned actors can be hidden
 * from the bar (user flag); the assigned character never is.
 */

import { HIDDEN_TABS_FLAG, MODULE_ID, OPEN_TABS_KEY } from "./const.mjs";

const transient = new Set(); // uuids of observed (or hidden owned) actors with an open tab

export const viewFor = (actor) => `actor:${actor.uuid}`;
export const uuidOfView = (view) => (view?.startsWith("actor:") ? view.slice(6) : null);

export function hiddenTabs() {
  return game.user.getFlag(MODULE_ID, HIDDEN_TABS_FLAG) ?? [];
}

export function isOwned(actor) {
  return actor.testUserPermission(game.user, "OWNER");
}

/** Owned actors with a permanent tab, the assigned character first. A GM gets only their character. */
export function permanentActors() {
  const character = game.user.character;
  if (game.user.isGM) return character ? [character] : [];
  const hidden = new Set(hiddenTabs());
  const owned = game.actors
    .filter((a) => isOwned(a) && a !== character && !hidden.has(a.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  return character && isOwned(character) ? [character, ...owned] : owned;
}

export function tabActors() {
  const permanent = permanentActors();
  const uuids = new Set(permanent.map((a) => a.uuid));
  const extra = [...transient]
    .filter((uuid) => !uuids.has(uuid))
    .map((uuid) => fromUuidSync(uuid))
    .filter((a) => a?.documentName === "Actor");
  return [...permanent, ...extra];
}

export function isPermanent(actor) {
  return permanentActors().some((a) => a.uuid === actor.uuid);
}

/** Records a sheet opened by any route as a tab (transient unless permanent). */
export function noteOpened(actor) {
  if (!isPermanent(actor)) transient.add(actor.uuid);
  save();
}

/** A sheet closed: a transient tab goes away; a permanent one stays, minimized. */
export function noteClosed(actor) {
  transient.delete(actor.uuid);
  save();
}

export async function setHidden(actor, hide) {
  const ids = new Set(hiddenTabs());
  if (hide) ids.add(actor.id);
  else ids.delete(actor.id);
  await game.user.setFlag(MODULE_ID, HIDDEN_TABS_FLAG, [...ids]);
}

let lastView = null;

// Per user: tablets pass between players, and one player's last sheet and extra tabs are not the next one's.
const storageKey = () => `${OPEN_TABS_KEY}.${game.user.id}`;

export function rememberView(view) {
  lastView = view;
  save();
}

function save() {
  try {
    localStorage.setItem(storageKey(), JSON.stringify({ view: lastView, transient: [...transient] }));
  } catch { /* storage unavailable */ }
}

/** The saved view and transient tabs from the last session on this device. */
export function restore() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey()) ?? "null");
    for (const uuid of data?.transient ?? []) {
      if (fromUuidSync(uuid)?.documentName === "Actor") transient.add(uuid);
    }
    return data?.view ?? null;
  } catch {
    return null;
  }
}
