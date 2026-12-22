/**
 * Picking from a compendium browser opened by a sheet's browse button. § 19
 *
 * The element tapped just before a browser renders is the origin: the browse button and the window it
 * sits in. While a browser has an origin, tapping an entry asks: View details, Add to <origin>, Cancel.
 * Add dispatches a real drop event carrying the entry's drag data at the origin button, so the drop
 * lands where dragging onto that section would: the PF1 sheet's own drop handling, or the list of a
 * pf1-enhanced-spellbooks window. If nothing claims the drop there, it is offered to the window's main
 * drop area. The browser stays open for further picks.
 */

import { localize } from "./const.mjs";
import { appContaining, elementOf, isOverlay, setOverlayOwner } from "./hosting.mjs";

const ORIGIN_WINDOW_MS = 1500;
// Drop areas tried when the origin button itself sits outside one (a header button).
const FALLBACK_DROP_AREAS = [".pfesb-body", "form", ".window-content"];

let lastTap = { el: null, at: 0 };
let origin = null; // { app, path, el, label, view }
let menu = null;

/** Child-index path from root to el, to find the same button again after its window re-renders. */
function pathFrom(root, el) {
  const path = [];
  for (let node = el; node && node !== root; node = node.parentElement) {
    path.unshift([...node.parentElement.children].indexOf(node));
  }
  return path;
}

function resolvePath(root, path) {
  let node = root;
  for (const i of path) {
    node = node?.children?.[i];
    if (!node) return null;
  }
  return node;
}

/**
 * The window's name, then the tabs holding the button, outer to inner, at most two (sheet tab and a
 * sub-tab such as a spellbook): "Kamaal / Spells / Sorcerer". Each tab's name is its nav link's text
 * without a trailing count ("Wizard (8)" or "Wizard 8").
 */
function crumbsFor(root, el, first) {
  const parts = [first];
  const panels = [];
  for (let node = el.parentElement; node && node !== root; node = node.parentElement) {
    if (node.matches(".tab[data-tab]")) panels.unshift(node);
  }
  for (const panel of panels.slice(0, 2)) {
    const { tab, group } = panel.dataset;
    const links = root.querySelectorAll(`[data-tab="${CSS.escape(tab)}"]${group ? `[data-group="${CSS.escape(group)}"]` : ""}`);
    const link = [...links].find((node) => node !== panel && !node.classList.contains("tab"));
    const text = link?.textContent.replace(/\s+/g, " ").replace(/\s*\(?\s*\d+\s*\)?\s*$/, "").trim();
    if (text) parts.push(text);
  }
  return parts.filter(Boolean);
}

function originElement() {
  if (!origin) return null;
  if (origin.el?.isConnected) return origin.el;
  const root = elementOf(origin.app);
  return root ? resolvePath(root, origin.path) : null;
}

export function currentOrigin() {
  return origin;
}

export function clearOrigin() {
  origin = null;
}

/**
 * A compendium browser rendered. Returns true when a tap outside the shell opened it (it should take
 * the screen); records that tap as the origin. A tap on the shell's own Browse strip clears the origin.
 */
export function browserRendered(previousView) {
  const fresh = performance.now() - lastTap.at < ORIGIN_WINDOW_MS ? lastTap.el : null;
  lastTap = { el: null, at: 0 };
  if (!fresh) return false;
  if (fresh.closest("#pt-bar, .pt-shell")) {
    origin = null;
    return false;
  }
  const app = appContaining(fresh);
  if (!app || app instanceof (globalThis.pf1?.applications?.compendiumBrowser?.CompendiumBrowser ?? class {})) return false;
  const root = elementOf(app);
  const actor = app.document?.documentName === "Actor" ? app.document : app.actor ?? null;
  const label = actor?.name ?? app.title ?? "";
  origin = {
    app,
    el: fresh,
    path: pathFrom(root, fresh),
    label,
    crumbs: crumbsFor(root, fresh, label),
    view: previousView,
  };
  // A spellbook window the browser came from waits on its tab while the browser is in front.
  if (isOverlay(app)) setOverlayOwner(app, previousView);
  return true;
}

function dropAt(target, uuid) {
  const transfer = new DataTransfer();
  transfer.setData("text/plain", JSON.stringify({ type: "Item", uuid }));
  const event = new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true, composed: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

async function addToOrigin(uuid, name) {
  const target = originElement();
  const root = origin ? elementOf(origin.app) : null;
  if (!target || !root?.isConnected) {
    ui.notifications.warn(localize("Pick.OriginGone"));
    return;
  }
  let claimed = dropAt(target, uuid);
  for (const selector of FALLBACK_DROP_AREAS) {
    if (claimed) break;
    const area = root.querySelector(selector);
    if (area) claimed = dropAt(area, uuid);
  }
  if (claimed) ui.notifications.info(localize("Pick.Added", { item: name, target: origin.label }));
  else ui.notifications.warn(localize("Pick.NotTaken", { target: origin.label }));
}

function closeMenu() {
  menu?.remove();
  menu = null;
}

function openMenu(entry) {
  closeMenu();
  const uuid = entry.dataset.uuid;
  const name = entry.querySelector(".entry-name, .name, h4, a")?.textContent?.trim() || entry.textContent.trim().split("\n")[0];
  const img = entry.querySelector("img")?.getAttribute("src");
  menu = document.createElement("div");
  menu.id = "pt-pick";
  menu.innerHTML = `
    <div class="pt-pick-card" role="dialog">
      <div class="pt-pick-head">${img ? `<img src="${img}" alt="">` : ""}<span></span></div>
      <button type="button" data-pick="view"><i class="fa-solid fa-eye"></i> <span>${localize("Pick.View")}</span></button>
      <button type="button" data-pick="add"><i class="fa-solid fa-plus"></i> <span></span></button>
      <button type="button" data-pick="cancel"><i class="fa-solid fa-xmark"></i> <span>${localize("Pick.Cancel")}</span></button>
    </div>`;
  menu.querySelector(".pt-pick-head span").textContent = name;
  menu.querySelector("[data-pick=add] span").textContent = localize("Pick.Add", { target: origin.label });
  menu.addEventListener("click", async (event) => {
    const choice = event.target.closest("[data-pick]")?.dataset.pick;
    if (!choice && event.target !== menu) return;
    closeMenu();
    // PF1 opens a compendium item read-only by itself.
    if (choice === "view") (await fromUuid(uuid))?.sheet?.render({ force: true });
    else if (choice === "add") await addToOrigin(uuid, name);
  });
  document.body.append(menu);
}

/** Tablet only, at `ready`. */
export function installPicking() {
  document.addEventListener("pointerdown", (event) => {
    const el = event.target.closest?.("a, button, [data-action]");
    if (el) lastTap = { el, at: performance.now() };
  }, { capture: true, passive: true });

  // Ahead of the browser's own handler on .directory-list, which opens the item sheet.
  document.addEventListener("click", (event) => {
    if (!origin) return;
    const entry = event.target.closest?.(".directory-list .directory-item[data-uuid]");
    if (!entry || !entry.closest(".pt-hosted")) return;
    event.preventDefault();
    event.stopPropagation();
    openMenu(entry);
  }, { capture: true });
}
