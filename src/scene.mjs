import { MODULE_ID, log } from "./const.mjs";

/**
 * The tablet's designated handler: the GM or a display user who answers its requests and whose viewed
 * scene it follows. Assigned in the `handlers` world setting; otherwise the first active party-screens
 * display, otherwise the active GM. § 3.2
 */
export function handlerFor(user = game.user) {
  const assigned = game.settings.get(MODULE_ID, "handlers")?.[user.id];
  const assignedUser = assigned ? game.users.get(assigned) : null;
  if (assignedUser?.active) return assignedUser;
  const screens = game.modules.get("party-screens");
  if (screens?.active) {
    const display = screens.api?.displayUsers?.().find((u) => u.active);
    if (display) return display;
  }
  return game.users.activeGM ?? null;
}

/** The scene this tablet treats as its own: its handler's viewed scene, else the active scene. § 3.4 */
export function tabletScene() {
  const handler = handlerFor();
  const viewed = handler?.viewedScene ? game.scenes.get(handler.viewedScene) : null;
  return viewed ?? game.scenes.active ?? null;
}

/** The floor of the tablet's scene its handler is viewing, or null (the handler is elsewhere). (v14 plan PT-6) */
export function tabletLevel() {
  const handler = handlerFor();
  const scene = tabletScene();
  return (scene && (handler?.viewedScene === scene.id)) ? (handler.viewedLevel ?? null) : null;
}

let currentSceneId = null;
let currentLevelId = null;

function applyScene() {
  const scene = tabletScene();
  const id = scene?.id ?? null;
  const levelId = tabletLevel();
  if ((id === currentSceneId) && (levelId === currentLevelId)) return;
  const sceneChanged = id !== currentSceneId;
  currentSceneId = id;
  currentLevelId = levelId;
  // Only the canvas sets viewedScene and viewedLevel; without the broadcast, other clients drop this
  // user's targets.
  game.user.viewedScene = id;
  game.user.viewedLevel = levelId;
  game.user.broadcastActivity({ sceneId: id, levelId, ...(sceneChanged ? { targets: [] } : {}) });
  if (!sceneChanged) return;
  log(`following scene ${scene?.name ?? "(none)"}`);
  Hooks.callAll("partyTablets.sceneChanged", scene);
}

/** Runs at `ready` on a tablet. Core has no hook for another user's scene change, hence the socket. */
export function followHandlerScene() {
  applyScene();
  game.socket.on("userActivity", (userId, data) => {
    if (!data || (!("sceneId" in data) && !("levelId" in data))) return;
    if (userId === handlerFor()?.id) applyScene();
  });
  Hooks.on("userConnected", () => applyScene());
  Hooks.on("updateScene", (scene, changed) => {
    if ("active" in changed) applyScene();
  });
  Hooks.on("updateSetting", (setting) => {
    if (setting.key === `${MODULE_ID}.handlers`) applyScene();
  });
}
