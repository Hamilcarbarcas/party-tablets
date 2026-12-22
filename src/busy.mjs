/**
 * Busy guard. § 4.6
 *
 * A tap that starts work (a button, a link, a roll) puts a transparent layer over the screen until the
 * page has settled: no document request in flight, and the main thread idle for SETTLE_MS. Taps made
 * while the main thread is blocked are queued by the browser and dispatched once it frees up; by then
 * the layer is in place, so they land on it instead of repeating the action.
 *
 * The spinner is a CSS transform animation, which the compositor keeps running while scripts block.
 */

const TICK_MS = 50;
const LATE_MS = 40;
const SETTLE_MS = 150;
const MIN_MS = 200;
const MAX_MS = 20000;

const ACTIONABLE = [
  "button", "a", "[data-action]", ".rollable", ".item-name", ".item-control", ".item-image",
  "input[type=checkbox]", "input[type=radio]", ".pt-tab", ".pt-row",
].join(", ");
// Tab links inside a window only switch what is shown: no server work to wait for, and the layer's
// spinner halves the frame rate while the new tab draws (§ 38).
const PASSIVE = [
  "input:not([type=checkbox]):not([type=radio])", "textarea", "select", "[contenteditable]", ".pt-no-busy",
  "nav.tabs [data-tab]", "nav.sheet-navigation [data-tab]",
].join(", ");

let layer = null;
let shell = null;
let active = false;
let startedAt = 0;
let quietSince = 0;
let inflight = 0;
let pressTimer = null;

export function isBusy() {
  return active;
}

function begin() {
  if (active) return;
  active = true;
  startedAt = performance.now();
  quietSince = startedAt;
  layer.classList.add("active");
  let expected = startedAt + TICK_MS;
  const tick = () => {
    const now = performance.now();
    if (now - expected > LATE_MS || inflight > 0) quietSince = now;
    const settled = now - startedAt >= MIN_MS && now - quietSince >= SETTLE_MS;
    if (settled || now - startedAt >= MAX_MS) return end();
    expected = now + TICK_MS;
    setTimeout(tick, TICK_MS);
  };
  setTimeout(tick, TICK_MS);
}

function end() {
  active = false;
  layer.classList.remove("active");
  shell.classList.remove("pt-pressing");
}

/** Counts document requests in flight, so a tap stays busy through the server round trip. */
function trackRequests() {
  const SocketInterface = foundry.helpers.SocketInterface;
  const dispatch = SocketInterface.dispatch;
  SocketInterface.dispatch = function (...args) {
    inflight++;
    let result;
    try {
      result = dispatch.apply(this, args);
    } catch (err) {
      inflight--;
      throw err;
    }
    return Promise.resolve(result).finally(() => { inflight--; });
  };
}

export function installBusyGuard(shellElement, layerElement) {
  shell = shellElement;
  layer = layerElement;
  trackRequests();

  // Shown on touch, before the click lands, so feedback is painted before any work blocks the page.
  document.addEventListener("pointerdown", (event) => {
    if (active || !event.target.closest?.(ACTIONABLE) || event.target.closest(PASSIVE)) return;
    shell.classList.add("pt-pressing");
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => { if (!active) shell.classList.remove("pt-pressing"); }, 700);
  }, { capture: true, passive: true });

  // The layer goes up during the click's own dispatch: that click still reaches its target, and any
  // tap the browser queues while the work runs hits the layer.
  document.addEventListener("click", (event) => {
    if (event.target === layer || layer.contains(event.target)) return;
    if (!event.target.closest?.(ACTIONABLE) || event.target.closest(PASSIVE)) return;
    begin();
  }, { capture: true });

  for (const type of ["pointerdown", "pointerup", "click", "dblclick", "contextmenu", "touchstart", "touchend"]) {
    layer.addEventListener(type, (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
  }
}
