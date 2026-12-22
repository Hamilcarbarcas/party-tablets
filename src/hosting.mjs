/**
 * Window hosting. § 4.2, § 4.4
 *
 * Every framed window is either hosted (pinned to the pane, shown only while its view is active) or
 * an overlay (centered in the pane, above a backdrop). Hosted windows that are hidden do not
 * re-render; a render request marks them dirty and they render when shown again.
 */

const hosted = new Map();   // app → { view, slot }
const overlays = new Map(); // app → { owner }
let visible = new Set(); // hosted views on screen (§ 30: the base view plus panels)
let onHostedOpened = () => {};
let onHostedClosed = () => {};
let onHostedRendered = () => {};
let onOverlayChanged = () => {};
let backdrop = null;

const elementOf = (app) => (app.element instanceof HTMLElement ? app.element : app.element?.[0]) ?? null;
const isV1 = (app) => app instanceof foundry.appv1.api.Application;

function isFramed(app) {
  return isV1(app) ? app.options?.popOut !== false : app.hasFrame === true;
}

function actorOf(app) {
  const doc = app.document ?? app.object;
  return doc?.documentName === "Actor" ? doc : null;
}

function isActorSheet(app) {
  return app instanceof foundry.appv1.sheets.ActorSheet || app instanceof foundry.applications.sheets.ActorSheetV2;
}

function isCompendiumBrowser(app) {
  const cls = globalThis.pf1?.applications?.compendiumBrowser?.CompendiumBrowser;
  return !!cls && app instanceof cls;
}

/** Hosted view and slot for a window, or null for an overlay. */
function classify(app) {
  if (isActorSheet(app) && actorOf(app)) return { view: `actor:${actorOf(app).uuid}`, slot: "full" };
  if (isCompendiumBrowser(app)) return { view: "browse", slot: "browse" };
  const id = elementOf(app)?.id;
  if (id === "astora-token-bar") return { view: "party", slot: "party-cards" };
  if (id === "astora-action-tracker") return { view: "party", slot: "party-tracker" };
  return null;
}

/** The actor tab an overlay belongs to (an item sheet of that actor), or null for a global one. */
function ownerOf(app) {
  const doc = app.document ?? app.object;
  const actor = doc?.documentName === "Actor" ? doc : doc?.parent?.documentName === "Actor" ? doc.parent : null;
  if (!actor) return null;
  const view = `actor:${actor.uuid}`;
  return [...hosted.values()].some((h) => h.view === view) ? view : null;
}

function suppressWhileHidden(app) {
  if (app._ptRender) return;
  const render = app.render;
  app._ptRender = render;
  app.render = function (...args) {
    const entry = hosted.get(this);
    if (entry && this.rendered && !visible.has(entry.view)) {
      this._ptDirty = true;
      return isV1(this) ? this : Promise.resolve(this);
    }
    return render.apply(this, args);
  };
}

/** A sheet pinned to the pane is sized by CSS, so its own positioning is skipped. Core calls setPosition on
 *  every sheet tab change, which forces a layout of the whole sheet (100-330 ms on the Fire) and writes a
 *  size the CSS overrides anyway. § 38 */
function skipPositioning(app) {
  if (app._ptSetPosition) return;
  const setPosition = app.setPosition;
  app._ptSetPosition = setPosition;
  app.setPosition = function (...args) {
    if (hosted.get(this)?.slot === "full") return this.position;
    return setPosition.apply(this, args);
  };
}

function applyHostedClasses(app) {
  const el = elementOf(app);
  const entry = hosted.get(app);
  if (!el || !entry) return;
  el.classList.add("pt-hosted", `pt-slot-${entry.slot}`);
  el.classList.toggle("pt-shown", visible.has(entry.view));
}

/** Overlays that fill the pane, solid, instead of sitting centered (§ 37): PF1 Enhanced Spellbooks'
 *  spellbook, favored spells, known spells and prepare windows. */
const FULL_OVERLAY_CLASSES = ["pfesb-book", "pfesb-prep"];

function isFullOverlay(el) {
  return FULL_OVERLAY_CLASSES.some((cls) => el.classList.contains(cls));
}

function placeOverlay(app) {
  const el = elementOf(app);
  if (!el) return;
  const entry = overlays.get(app);
  el.classList.add("pt-overlay");
  el.classList.toggle("pt-elsewhere", !!entry?.owner && !visible.has(entry.owner));
  if (isFullOverlay(el)) {
    // Placed by CSS (pt-overlay-full); no centering or size cap.
    el.classList.add("pt-overlay-full");
    refreshBackdrop();
    return;
  }
  requestAnimationFrame(() => {
    if (!app.rendered) return;
    const pane = document.getElementById("pt-pane")?.getBoundingClientRect();
    if (!pane) return;
    const margin = 8;
    const position = {};
    let { width, height } = el.getBoundingClientRect();
    if (width > pane.width - 2 * margin) position.width = width = pane.width - 2 * margin;
    if (height > pane.height - 2 * margin) position.height = height = pane.height - 2 * margin;
    position.left = Math.round(pane.left + (pane.width - width) / 2);
    position.top = Math.round(pane.top + Math.max(margin, (pane.height - height) / 2));
    app.setPosition(position);
    // V1 windows reach the render hook before they count as rendered.
    refreshBackdrop();
  });
  refreshBackdrop();
}

function refreshBackdrop() {
  if (!backdrop) return;
  const visible = [...overlays.keys()].some((app) => {
    const el = elementOf(app);
    return app.rendered && el && !el.classList.contains("pt-elsewhere");
  });
  backdrop.classList.toggle("active", visible);
}

function onRender(app) {
  if (!isFramed(app)) return;
  // A sidebar tab popped out (chat, combat): on a tablet those live in the panel (§ 29).
  if (app.isPopout && app instanceof foundry.applications.sidebar.AbstractSidebarTab) {
    app.close({ animate: false });
    return;
  }
  if (hosted.has(app)) {
    applyHostedClasses(app);
    onHostedRendered(app, hosted.get(app), false);
    return;
  }
  if (overlays.has(app)) return placeOverlay(app);

  const entry = classify(app);
  if (entry) {
    hosted.set(app, entry);
    suppressWhileHidden(app);
    if (entry.slot === "full") skipPositioning(app);
    applyHostedClasses(app);
    onHostedOpened(app, entry);
    onHostedRendered(app, entry, true);
    return;
  }
  overlays.set(app, { owner: ownerOf(app) });
  placeOverlay(app);
  onOverlayChanged(app, true);
}

function onClose(app) {
  if (hosted.has(app)) {
    const entry = hosted.get(app);
    hosted.delete(app);
    const el = elementOf(app);
    el?.classList.remove("pt-hosted", "pt-shown", `pt-slot-${entry.slot}`);
    onHostedClosed(app, entry);
  }
  if (overlays.delete(app)) {
    refreshBackdrop();
    onOverlayChanged(app, false);
  }
}

/** Registered at `init` on a tablet, so windows rendered before the shell exists are classified too. */
export function registerHosting({ opened, closed, rendered, overlayChanged }) {
  onHostedOpened = opened;
  onHostedClosed = closed;
  onHostedRendered = rendered ?? onHostedRendered;
  onOverlayChanged = overlayChanged ?? onOverlayChanged;
  // V1 hooks stop at each window's baseApplication ("renderActorSheet", "renderDialog", ...), so there is
  // no V1 hook every window fires. Every V1 window does pass through _callHooks.
  const V1 = foundry.appv1.api.Application.prototype;
  const callHooks = V1._callHooks;
  V1._callHooks = function (hookName, ...args) {
    const result = callHooks.call(this, hookName, ...args);
    if (hookName === "render") onRender(this);
    else if (hookName === "close") onClose(this);
    return result;
  };
  Hooks.on("renderApplicationV2", (app) => onRender(app));
  Hooks.on("closeApplicationV2", (app) => onClose(app));
}

export function setBackdrop(element) {
  backdrop = element;
}

/** Shows the windows of these views, hides the rest, and renders any that went stale while hidden. */
export function showViews(views) {
  visible = new Set(views);
  for (const [app, entry] of hosted) {
    applyHostedClasses(app);
    if (visible.has(entry.view) && app._ptDirty) {
      app._ptDirty = false;
      app._ptRender.call(app, isV1(app) ? false : {});
    }
  }
  for (const [app, entry] of overlays) {
    elementOf(app)?.classList.toggle("pt-elsewhere", !!entry.owner && !visible.has(entry.owner));
  }
  refreshBackdrop();
}

/** Makes an overlay belong to a view (hidden elsewhere), or global again with `null`. */
export function setOverlayOwner(app, view) {
  const entry = overlays.get(app);
  if (!entry) return;
  entry.owner = view;
  elementOf(app)?.classList.toggle("pt-elsewhere", !!view && !visible.has(view));
  refreshBackdrop();
}

export function isOverlay(app) {
  return overlays.has(app);
}

/** The innermost open window, V1 or V2, whose element contains `el`. */
export function appContaining(el) {
  const candidates = [...Object.values(ui.windows ?? {}), ...(foundry.applications.instances?.values() ?? [])];
  let best = null;
  let bestSize = Infinity;
  for (const app of candidates) {
    const root = elementOf(app);
    if (!root?.contains(el)) continue;
    const size = root.getElementsByTagName("*").length;
    if (size < bestSize) { best = app; bestSize = size; }
  }
  return best;
}

export { elementOf };

export function hostedApps(view) {
  return [...hosted].filter(([, entry]) => !view || entry.view === view).map(([app]) => app);
}

export function hostedEntry(app) {
  return hosted.get(app) ?? null;
}
