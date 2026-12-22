/**
 * On-screen keyboard. § 23
 *
 * While the keyboard is up, the pane fits the space above it and the tab bar steps aside, so a chat
 * log (or a sheet being typed into) shows whole instead of half hidden behind the keys. Chrome is
 * told to shrink the page for the keyboard (`interactive-widget=resizes-content`) rather than slide it
 * up under the address bar; the pane height also follows the visual viewport for browsers that ignore
 * that (Safari).
 *
 * "Keyboard up" is a text field with focus and the viewport at least KEYBOARD_MIN shorter than the
 * tallest seen for the same orientation and fullscreen state.
 *
 * Windows that focus a text field when they open (a roll dialog's formula, the compendium browser's
 * search, the chat box) bring the keyboard up over them unasked. A text field may take focus only from
 * a tap: on it or its label, or elsewhere in the same window that was already open (a sheet that turns
 * a tapped value into a field). Any other focus on a text field is dropped. § 23.1
 */

import { appContaining } from "./hosting.mjs";

const KEYBOARD_MIN = 150;
const TEXT_INPUT = 'textarea, [contenteditable=""], [contenteditable="true"], '
  + 'input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=reset], [type=range], [type=color], [type=file], [type=image], [type=hidden])';

const tallest = new Map(); // "<orientation>|<fullscreen>" → largest viewport height seen
let open = false;

function viewportHeight() {
  return window.visualViewport?.height ?? window.innerHeight;
}

function update() {
  const key = `${screen.orientation?.type ?? (innerWidth > innerHeight ? "landscape" : "portrait")}|${!!document.fullscreenElement}`;
  const height = viewportHeight();
  const max = Math.max(tallest.get(key) ?? 0, height);
  tallest.set(key, max);
  const typing = !!document.activeElement?.matches?.(TEXT_INPUT);
  const now = typing && max - height >= KEYBOARD_MIN;
  document.body.style.setProperty("--pt-vvh", `${Math.round(height)}px`);
  if (now === open) return;
  open = now;
  document.body.classList.toggle("pt-keyboard", open);
  // The log keeps its scroll offset while it shrinks; bring the newest messages back into view.
  if (open && document.body.dataset.ptRight === "chat") requestAnimationFrame(() => ui.chat?.scrollBottom?.());
}

/** Shrink the page for the keyboard instead of panning it. Chrome 108+; others ignore the key. */
function resizeForKeyboard() {
  const meta = document.querySelector('meta[name="viewport"]');
  if (!meta || /interactive-widget/.test(meta.content)) return;
  meta.content = `${meta.content}, interactive-widget=resizes-content`;
}

const TAP_WINDOW_MS = 1000;
let lastTap = { el: null, app: null, at: 0 };

/** Whether the latest tap asked for this text field. */
function tapAsked(input) {
  if (performance.now() - lastTap.at > TAP_WINDOW_MS || !lastTap.el) return false;
  const el = lastTap.el;
  if (input === el || input.contains(el)) return true;
  const label = el.closest?.("label");
  if (label && (label.control === input || label.contains(input))) return true;
  // A tap elsewhere in a window open before it: a click-to-edit value, a button that reveals a field.
  return !!lastTap.app && appContaining(input) === lastTap.app;
}

function guardFocus() {
  document.addEventListener("pointerdown", (event) => {
    lastTap = { el: event.target, app: appContaining(event.target), at: performance.now() };
  }, { capture: true, passive: true });
  document.addEventListener("focusin", (event) => {
    const input = event.target;
    if (!input?.matches?.(TEXT_INPUT) || tapAsked(input)) return;
    input.blur();
  }, { capture: true });
}

/** Tablet only, at `ready`. */
export function installKeyboard() {
  resizeForKeyboard();
  guardFocus();
  window.visualViewport?.addEventListener("resize", update);
  window.addEventListener("resize", update);
  document.addEventListener("focusin", update);
  // Focus has moved by the time a zero-delay timer runs; on focusout alone activeElement is still body.
  document.addEventListener("focusout", () => setTimeout(update, 0));
  update();
}
