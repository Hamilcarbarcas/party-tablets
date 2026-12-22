import { error, log } from "./const.mjs";

const PLACEABLE_DOCUMENTS = [
  "Token", "MeasuredTemplate", "Tile", "Drawing", "Wall", "AmbientLight", "AmbientSound", "Note", "Region",
];

/**
 * PIXI tickers stay off: nothing draws PIXI on a tablet, but a module's own PIXI app (Sequencer's
 * full-screen UI layer) otherwise renders every frame and forces a page repaint 60 times a second.
 * § 17.2 (P1). autoStart off at `init` stops a ticker restarting when a listener is added.
 */
export function holdTickers() {
  for (const ticker of [PIXI.Ticker.shared, PIXI.Ticker.system]) ticker.autoStart = false;
}

export function stopTickers() {
  for (const ticker of [PIXI.Ticker.shared, PIXI.Ticker.system]) {
    ticker.autoStart = false;
    ticker.stop();
  }
}

/**
 * Core's CanvasDocument#_onDelete ends with `this.layer.clipboard...`, and `layer` is null without a
 * canvas, so every placeable deletion throws on a tablet before the delete hooks run. The throw comes
 * after the rest of the method, so it is caught and dropped when there is no layer. § 17.1 (A5)
 */
export function guardPlaceableDelete() {
  const patched = new Set();
  for (const name of PLACEABLE_DOCUMENTS) {
    const cls = CONFIG[name]?.documentClass;
    if (!cls) continue;
    let proto = cls.prototype;
    while (proto && !(Object.hasOwn(proto, "_onDelete") && Object.getOwnPropertyDescriptor(proto, "layer")?.get)) {
      proto = Object.getPrototypeOf(proto);
    }
    if (!proto || patched.has(proto)) continue;
    const original = proto._onDelete;
    proto._onDelete = function (...args) {
      try {
        return original.apply(this, args);
      } catch (err) {
        if (!this.layer) return;
        throw err;
      }
    };
    patched.add(proto);
  }
  if (patched.size) log(`guarded _onDelete on ${patched.size} placeable document classes`);
  else error("placeable _onDelete guard found no CanvasDocument prototype; deletions may throw");
}

/**
 * The shell owns the layout, so core's "window too small" error is noise on a tablet. § 10
 * Runs at `ready`, before core's usability checks.
 */
export function skipResolutionCheck() {
  if (typeof game.issues?._detectUsabilityIssues === "function") game.issues._detectUsabilityIssues = () => {};
}
