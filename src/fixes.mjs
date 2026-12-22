import { warn } from "./const.mjs";

/** Core's minimum Chromium (client-issues.mjs `#BROWSER_TESTS`), whose warning skipResolutionCheck hides too. */
const MIN_CHROMIUM = 146;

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
 * The shell owns the layout, so core's "window too small" error is noise on a tablet: an 800-pixel
 * screen always fails it. § 10. Runs at `ready`, before core's usability checks. Core runs its browser
 * version check in the same call, so an old browser is logged here instead.
 */
export function skipResolutionCheck() {
  if (typeof game.issues?._detectUsabilityIssues === "function") game.issues._detectUsabilityIssues = () => {};
  const chromium = Number(navigator.userAgent.match(/Chrom(?:e|ium)\/(\d+)\./)?.[1]);
  if (chromium && (chromium < MIN_CHROMIUM)) warn(`Chromium ${chromium} is below core's minimum (${MIN_CHROMIUM})`);
}
