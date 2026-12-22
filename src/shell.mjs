/**
 * The tablet shell: a bar of tabs and one pane. § 4.1
 */

import { BODY_CLASS, MODULE_ID, localize } from "./const.mjs";
import { installBusyGuard } from "./busy.mjs";
import { viewChanged } from "./display.mjs";
import { hideTargetList, installRemoteCover, installTargetList, showTargetList } from "./target-list.mjs";
import { elementOf, hostedApps, registerHosting, setBackdrop, showViews } from "./hosting.mjs";
import { leaveTabletMode } from "./mode.mjs";
import { browserRendered, clearOrigin, currentOrigin, installPicking } from "./pick.mjs";
import {
  isOwned, isPermanent, noteClosed, noteOpened, permanentActors, rememberView, restore, setHidden,
  tabActors, uuidOfView, viewFor,
} from "./tabs.mjs";

let bar, pane, placeholder, emptyView, leftPanel, rightPanel, browseLayer;
// The base view: an actor's sheet ("actor:<uuid>"), or null with none open. Everything else is a panel
// over it (§ 30): one on the left (Party, Targets), one on the right (Chat, Combat, Characters), and the
// compendium browser over the whole pane.
let current = null;
let unreadChat = 0;
// The actor whose tab was open last: the token the target list sees through (§ 7.2).
let lastActor = null;
let offline = false;

const LEFT = new Set(["party", "targets"]);
const RIGHT = new Set(["chat", "combat", "actors"]);
const SIDEBAR_TABS = new Set(["chat", "combat"]);
const panels = { left: null, right: null, browse: false };
// What applyPanels last showed, so a panel is only refreshed when it opens.
let shown = { left: null, right: null, browse: false };

// --- DOM helpers -----------------------------------------------------------------------------------

function h(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "text") el.textContent = value;
    else if (key === "dataset") Object.assign(el.dataset, value);
    else el.setAttribute(key, value === true ? "" : value);
  }
  for (const child of [].concat(children)) if (child) el.append(child);
  return el;
}

const icon = (cls) => h("i", { class: cls, "aria-hidden": "true" });

// --- Views -----------------------------------------------------------------------------------------

const partyAvailable = () => !!game.modules.get("astora-mod")?.active;
const browseAvailable = () => Object.keys(globalThis.pf1?.applications?.compendiums ?? {}).length > 0;

function fallbackView() {
  const character = permanentActors()[0];
  return character ? viewFor(character) : null;
}

/** The hosted views on screen: the base view, and the panels that host windows. */
function visibleViews() {
  return [current, panels.left === "party" && "party", panels.browse && "browse"].filter(Boolean);
}

/**
 * Shows an actor's sheet as the base view ("actor:<uuid>"), or the default with null. A panel's name
 * ("party", "targets", "chat", "combat", "actors", "browse": saved views from before § 30, the API)
 * opens that panel instead.
 */
export function activate(view) {
  if (LEFT.has(view) || RIGHT.has(view) || view === "browse") {
    togglePanel(view, true);
    if (current) return;
    view = null;
  }
  if (!view) view = fallbackView();
  const uuid = view ? uuidOfView(view) : null;
  const actor = uuid ? fromUuidSync(uuid) : null;
  if (!actor) view = null;

  current = view;
  if (actor) lastActor = actor;
  document.body.dataset.ptView = view ? "actor" : "empty";
  viewChanged();
  emptyView.classList.toggle("active", !view);

  // A tab tapped while the browser covers the pane is a tab the player wants to see.
  if (view && panels.browse) {
    panels.browse = false;
    applyPanels();
  } else {
    showViews(visibleViews());
  }

  const sheet = actor?.sheet;
  const waiting = !!actor && !hostedApps(view).length;
  placeholder.classList.toggle("active", waiting);
  if (waiting && sheet && !sheet.rendered) sheet.render({ force: true });

  if (view) rememberView(view);
  renderBar();
}

export function currentView() {
  return current;
}

/** The actor whose sheet is the base view, or null (the tablet's "selected" token's actor, § 35). */
export function currentActor() {
  const uuid = current ? uuidOfView(current) : null;
  return uuid ? fromUuidSync(uuid) : null;
}

// --- Panels (§ 29, § 30) -----------------------------------------------------------------------------

/**
 * Opens, switches or closes a panel. Party and Targets share the left side, Chat, Combat and Characters
 * the right (one each, both sides at once); the browser covers the pane under them. A second tap on a
 * lit button closes its panel.
 * @param {string} name     "party", "targets", "chat", "combat", "actors" or "browse"
 * @param {boolean} [open]  Default: toggle.
 */
export function togglePanel(name, open) {
  if (name === "browse") {
    panels.browse = open ?? !panels.browse;
  } else {
    const side = LEFT.has(name) ? "left" : RIGHT.has(name) ? "right" : null;
    if (!side) return;
    const isOpen = panels[side] === name;
    open ??= !isOpen;
    if (open) panels[side] = name;
    else if (isOpen) panels[side] = null;
  }
  applyPanels();
}

/** The open panels: { left, right, browse }. */
export function openPanels() {
  return { ...panels };
}

function setData(el, key, value) {
  if (value) el.dataset[key] = value;
  else delete el.dataset[key];
}

function applyPanels() {
  if (!pane) return;
  const { left, right, browse } = panels;
  const body = document.body;
  setData(body, "ptLeft", left);
  setData(body, "ptRight", right);
  body.classList.toggle("pt-browse-open", browse);
  // Chat and Combat are core's sidebar (#ui-right), shown only while one of them is open.
  body.classList.toggle("pt-sidebar-open", SIDEBAR_TABS.has(right));
  for (const el of leftPanel.querySelectorAll(".pt-view")) el.classList.toggle("active", el.dataset.view === left);
  for (const el of rightPanel.querySelectorAll(".pt-view")) el.classList.toggle("active", el.dataset.view === right);
  for (const el of browseLayer.querySelectorAll(".pt-view")) el.classList.toggle("active", browse);

  if (left !== shown.left) {
    if (shown.left === "targets") hideTargetList();
    if (left === "targets") showTargetList();
    if (left === "party") refreshPartyLayout();
  }
  if (right !== shown.right) {
    if (right === "actors") renderActorList();
    if (SIDEBAR_TABS.has(right)) showSidebarTab(right);
    if (right === "chat") {
      unreadChat = 0;
      // Messages that arrived while hidden were laid out with no height; land on the newest.
      requestAnimationFrame(() => ui.chat?.scrollBottom?.());
    }
  }
  if (browse && !shown.browse) renderBrowseStrip();
  shown = { left, right, browse };

  showViews(visibleViews());
  renderBar();
}

/**
 * Expands the sidebar on a tab. Core renders the sidebar without awaiting it, so on a slow tablet
 * `ready` can come before its first render, when changeTab throws (it has no content yet); then this
 * waits for the render. A failure here is logged and never stops the caller (the shell build).
 */
function showSidebarTab(tab) {
  const apply = () => {
    try {
      if (!ui.sidebar.expanded) ui.sidebar.expand();
      if (ui.sidebar.tabGroups.primary !== tab) ui.sidebar.changeTab(tab, "primary");
    } catch (err) {
      console.error(`${MODULE_ID} | showing the sidebar's ${tab} tab failed`, err);
    }
  };
  if (ui.sidebar?.rendered) apply();
  else Hooks.once("renderSidebar", () => setTimeout(() => apply(), 0));
}

/** The side panels' width: half the screen's short side (the portrait width), in either orientation. */
function sizeChatPanel() {
  const short = Math.min(screen.width || innerWidth, screen.height || innerHeight);
  document.body.style.setProperty("--pt-chat-w", `${Math.max(360, Math.round(short / 2))}px`);
}

/**
 * The Party panel: the action tracker as a band across the top (as tall as its rows, at most half the
 * panel) when it is open, the token bar's cards below it. § 21, § 26, § 30
 */
let trackerObserver = null;
function refreshPartyLayout() {
  if (!pane) return;
  const elements = hostedApps("party").map((app) => elementOf(app));
  document.body.classList.toggle("pt-has-party", elements.some((el) => el?.id === "astora-token-bar"));
  const tracker = elements.find((el) => el?.id === "astora-action-tracker") ?? null;
  document.body.classList.toggle("pt-has-tracker", !!tracker);
  trackerObserver ??= new ResizeObserver(([entry]) => {
    document.body.style.setProperty("--pt-tracker-h", `${Math.ceil(entry.target.offsetHeight)}px`);
  });
  trackerObserver.disconnect();
  if (tracker) trackerObserver.observe(tracker);
}

function onHostedOpened(app, entry) {
  if (entry.view === "party") refreshPartyLayout();
  if (entry.view.startsWith("actor:")) {
    const actor = fromUuidSync(uuidOfView(entry.view));
    if (actor) noteOpened(actor);
    // Before `ready` there is no shell yet; buildShell's activate() shows whatever is current.
    if (!pane) return;
    if (current !== entry.view) activate(entry.view);
    else placeholder.classList.remove("active");
  }
  if (entry.view === "browse") {
    for (const other of hostedApps("browse")) if (other !== app) other.close();
  }
  // After the render hook, so the new tab is drawn as open.
  setTimeout(renderBar, 0);
}

function onHostedRendered(app, entry) {
  // A mode switch re-renders the sheet: keep the Edit button in step.
  if (entry.view === current) refreshEditButton();
  if (entry.view !== "browse" || !pane) return;
  // A browse button elsewhere (a sheet, a spellbook window) opened or refiltered the browser. § 19
  if (browserRendered(current) && !panels.browse) togglePanel("browse", true);
  else if (panels.browse) renderBrowseStrip();
}

function onHostedClosed(app, entry) {
  if (entry.view === "browse") clearOrigin();
  if (entry.view === "party") refreshPartyLayout();
  if (entry.view.startsWith("actor:")) {
    const actor = fromUuidSync(uuidOfView(entry.view));
    if (actor) noteClosed(actor);
    if (pane && current === entry.view) activate(null);
  }
  renderBar();
}

export function openActor(actor) {
  noteOpened(actor);
  activate(viewFor(actor));
}

function closeTab(view) {
  const actor = fromUuidSync(uuidOfView(view));
  if (!actor) return;
  if (actor.sheet?.rendered) actor.sheet.close();
  else {
    noteClosed(actor);
    if (current === view) activate(null);
    renderBar();
  }
}

// --- Bar -------------------------------------------------------------------------------------------

/** A bar button that opens and closes a panel (§ 30). */
function panelTab(name, iconClass, label, badge) {
  const open = panels.left === name || panels.right === name || (name === "browse" && panels.browse);
  return h("button", {
    type: "button",
    class: `pt-tab pt-fixed-tab${open ? " active" : ""}`,
    dataset: { panel: name },
    "aria-label": label,
    "aria-pressed": String(open),
    "data-tooltip": label,
  }, [icon(iconClass), badge ? h("span", { class: "pt-badge", text: badge }) : null]);
}

// --- Sheet mode (v14 plan PT-2) ----------------------------------------------------------------------

/**
 * PF1's sheet opens in Play mode, and its Play / Edit switch sits in the window header, which a tablet
 * hides. The bar's Edit button presses that switch, so PF1 keeps deciding what each mode allows. Shown
 * only while the sheet can switch: "locked" (not editable, or an update pending) and "view" have no switch.
 */
function currentSheet() {
  const sheet = currentActor()?.sheet;
  return sheet?.rendered ? sheet : null;
}

function sheetMode() {
  const mode = currentSheet()?.mode;
  return (mode === "play" || mode === "edit") ? mode : null;
}

function editButton() {
  const mode = sheetMode();
  if (!mode) return null;
  const label = localize("Bar.Edit");
  return h("button", {
    type: "button",
    class: `pt-tab pt-fixed-tab pt-edit-mode${mode === "edit" ? " active" : ""}`,
    dataset: { action: "editMode" },
    "aria-label": label,
    "aria-pressed": String(mode === "edit"),
    "data-tooltip": label,
  }, icon("fa-solid fa-pen-to-square"));
}

function toggleEditMode() {
  currentSheet()?.element.querySelector('.toggle-mode [data-action="toggleMode"]')?.click();
}

/** Redraws the Edit button alone: the sheet re-renders far more often than the bar changes. */
function refreshEditButton() {
  const old = bar?.querySelector(".pt-edit-mode");
  const slot = bar?.querySelector(".pt-mode-slot");
  if (!slot) return;
  const next = editButton();
  if (old && next) old.replaceWith(next);
  else if (old) old.remove();
  else if (next) slot.append(next);
}

function yourTurnActor() {
  const actor = game.combat?.started ? game.combat.combatant?.actor : null;
  return actor && isOwned(actor) ? actor : null;
}

export function renderBar() {
  if (!bar) return;
  const turnActor = yourTurnActor();
  const actorTabs = tabActors().map((actor) => {
    const view = viewFor(actor);
    const permanent = isPermanent(actor);
    const open = !!actor.sheet?.rendered;
    return h("button", {
      type: "button",
      class: ["pt-tab", "pt-actor-tab", current === view && "active", !open && "pt-minimized", turnActor === actor && "pt-turn"].filter(Boolean).join(" "),
      dataset: { view },
      "data-tooltip": actor.name,
    }, [
      h("img", { src: actor.img, alt: "" }),
      h("span", { class: "pt-tab-name", text: actor.name }),
      (open || !permanent) ? h("span", { class: "pt-tab-close", dataset: { close: view }, "aria-label": localize("Bar.Close") }, icon("fa-solid fa-xmark")) : null,
    ]);
  });

  // Grouped as the panels open (§ 30): left panels at the left end, character tabs in the middle with
  // Browse and the calendar beside them, right panels at the right end.
  const left = [
    partyAvailable() ? panelTab("party", "fa-solid fa-users", localize("Bar.Party")) : null,
    panelTab("targets", "fa-solid fa-crosshairs", localize("Bar.Targets"), game.user.targets.size ? String(game.user.targets.size) : null),
  ];
  const right = [
    panelTab("chat", "fa-solid fa-comments", localize("Bar.Chat"), unreadChat ? String(Math.min(unreadChat, 99)) : null),
    panelTab("combat", "fa-solid fa-swords", localize("Bar.Combat"), turnActor ? "!" : null),
    panelTab("actors", "fa-solid fa-address-book", localize("Bar.Actors")),
  ];
  const middle = [
    h("span", { class: "pt-mode-slot" }, editButton()),
    browseAvailable() ? panelTab("browse", "fa-solid fa-book-open", localize("Bar.Browse")) : null,
    calendarApi() ? h("button", {
      type: "button",
      class: `pt-tab pt-fixed-tab${calendarApi().isOpen?.() ? " active" : ""}`,
      dataset: { action: "calendar" },
      "aria-label": localize("Bar.Calendar"),
      "data-tooltip": localize("Bar.Calendar"),
    }, icon("fa-solid fa-calendar-days")) : null,
  ];

  const status = [];
  if (offline) status.push(h("button", { type: "button", class: "pt-status-item pt-offline", dataset: { action: "reload" }, "data-tooltip": localize("Status.Offline") }, [icon("fa-solid fa-plug-circle-xmark"), h("span", { text: localize("Status.Offline") })]));
  if (!game.users.activeGM) status.push(h("span", { class: "pt-status-item", "data-tooltip": localize("Status.HousekeepingHint") }, [icon("fa-solid fa-moon"), h("span", { text: localize("Status.Housekeeping") })]));
  if (game.paused) status.push(h("span", { class: "pt-status-item", "data-tooltip": localize("Status.Paused") }, [icon("fa-solid fa-pause"), h("span", { text: localize("Status.Paused") })]));

  bar.replaceChildren(
    h("div", { class: "pt-fixed-tabs pt-bar-left" }, left),
    h("div", { class: "pt-bar-middle" }, [
      h("div", { class: "pt-actor-tabs" }, actorTabs),
      h("div", { class: "pt-fixed-tabs" }, middle),
      h("div", { class: "pt-status" }, status),
    ]),
    h("div", { class: "pt-fixed-tabs pt-bar-right" }, right),
    h("button", { type: "button", class: "pt-menu", "aria-label": localize("Bar.Menu"), "data-tooltip": localize("Bar.Menu") }, icon("fa-solid fa-bars")),
  );
  bar.querySelector(".pt-actor-tab.active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

// --- Simple Calendar ------------------------------------------------------------------------------

const calendarApi = () => (game.modules.get("foundryvtt-simple-calendar-reborn")?.active ? globalThis.SimpleCalendar?.api : null);

const CALENDAR_ID = "fsc-kf";
const calendarWindow = () => Object.values(ui.windows).find((a) => (a.element?.[0] ?? a.element)?.id === CALENDAR_ID);
// Set while the calendar is open because the bar button opened it.
let calendarFromBar = false;

/**
 * Simple Calendar has no close in its API; its main window is the V1 app with element id fsc-kf.
 * Written for Simple Calendar Reborn on v13, which has no v14 version yet: revisit with it.
 */
function toggleCalendar() {
  const api = calendarApi();
  if (!api) return;
  if (api.isOpen?.()) {
    calendarFromBar = false;
    calendarWindow()?.close();
  } else {
    calendarFromBar = true;
    api.showCalendar?.();
  }
  setTimeout(renderBar, 300);
}

/**
 * On a tablet the calendar opens only from the bar button. It opens itself at login (its per-device
 * "open on load" setting, on by default) and, as an overlay, blocks taps until closed; any such open
 * is closed again instead of changing the player's setting. § 24
 */
function keepCalendarClosed() {
  if (!calendarApi()) return;
  const closeUnasked = (app) => {
    if (calendarFromBar || app.element?.[0]?.id !== CALENDAR_ID) return;
    setTimeout(() => { app.close(); setTimeout(renderBar, 300); }, 0);
  };
  Hooks.on("renderMainApp", closeUnasked);
  Hooks.on("closeMainApp", (app) => { if (app.element?.[0]?.id === CALENDAR_ID) calendarFromBar = false; });
  const open = calendarWindow();
  if (open?.rendered) closeUnasked(open);
}

function onBarClick(event) {
  const close = event.target.closest("[data-close]");
  if (close) {
    event.stopPropagation();
    return closeTab(close.dataset.close);
  }
  if (event.target.closest("[data-action=reload]")) return window.location.reload();
  if (event.target.closest("[data-action=calendar]")) return toggleCalendar();
  if (event.target.closest("[data-action=editMode]")) return toggleEditMode();
  const panelButton = event.target.closest("[data-panel]");
  if (panelButton) return togglePanel(panelButton.dataset.panel);
  if (event.target.closest(".pt-menu")) return openMenu();
  const tab = event.target.closest(".pt-tab");
  if (tab) activate(tab.dataset.view);
}

// --- Actor list (§ 5) ------------------------------------------------------------------------------

function actorGroups() {
  const companions = game.modules.get("pf1-companions")?.active ? game.modules.get("pf1-companions").api : null;
  const groups = { yours: [], companions: [], party: [], other: [] };
  for (const actor of game.actors) {
    if (!actor.testUserPermission(game.user, "LIMITED")) continue;
    if (isOwned(actor)) groups[companions?.getMaster?.(actor) ? "companions" : "yours"].push(actor);
    else groups[actor.hasPlayerOwner ? "party" : "other"].push(actor);
  }
  const character = game.user.character;
  for (const list of Object.values(groups)) {
    list.sort((a, b) => (a === character ? -1 : b === character ? 1 : a.name.localeCompare(b.name)));
  }
  return groups;
}

function renderActorList() {
  const view = rightPanel.querySelector(".pt-view[data-view=actors]");
  const hidden = new Set(game.user.getFlag(MODULE_ID, "hiddenTabs") ?? []);
  const sections = [];
  for (const [key, actors] of Object.entries(actorGroups())) {
    if (!actors.length) continue;
    const rows = actors.map((actor) => {
      const canHide = isOwned(actor) && actor !== game.user.character && !game.user.isGM;
      const isHidden = hidden.has(actor.id);
      return h("div", { class: "pt-row-wrap" }, [
        h("button", { type: "button", class: "pt-row", dataset: { uuid: actor.uuid } }, [
          h("img", { src: actor.img, alt: "" }),
          h("span", { class: "pt-row-name", text: actor.name }),
          isOwned(actor) ? null : h("span", { class: "pt-row-note", text: localize("List.ViewOnly") }),
        ]),
        canHide ? h("button", {
          type: "button",
          class: `pt-row-hide pt-no-busy${isHidden ? " hidden-tab" : ""}`,
          dataset: { hide: actor.id },
          "data-tooltip": localize(isHidden ? "List.Show" : "List.Hide"),
        }, icon(isHidden ? "fa-solid fa-eye-slash" : "fa-solid fa-eye")) : null,
      ]);
    });
    sections.push(h("section", { class: "pt-group" }, [h("h3", { text: localize(`List.${key}`) }), ...rows]));
  }
  view.replaceChildren(...(sections.length ? sections : [h("p", { class: "pt-empty", text: localize("List.Empty") })]));
}

async function onListClick(event) {
  const hide = event.target.closest("[data-hide]");
  if (hide) {
    const actor = game.actors.get(hide.dataset.hide);
    if (actor) await setHidden(actor, !(game.user.getFlag(MODULE_ID, "hiddenTabs") ?? []).includes(actor.id));
    renderActorList();
    renderBar();
    return;
  }
  const row = event.target.closest(".pt-row");
  const actor = row ? fromUuidSync(row.dataset.uuid) : null;
  if (!actor) return;
  togglePanel("actors", false);
  openActor(actor);
}

// --- Browse (§ 4.1) --------------------------------------------------------------------------------

function renderBrowseStrip() {
  const view = browseLayer.querySelector(".pt-view[data-view=browse]");
  const browsers = globalThis.pf1?.applications?.compendiums ?? {};
  const openApp = hostedApps("browse")[0];
  const origin = currentOrigin();
  const back = origin?.view
    ? h("button", { type: "button", class: "pt-browse-btn pt-browse-back", dataset: { back: origin.view } }, [
      icon("fa-solid fa-arrow-left"), h("span", { text: (origin.crumbs ?? []).join(" / ") || origin.label || localize("Pick.Back") }),
    ])
    : null;
  view.replaceChildren(...[back].filter(Boolean), ...Object.entries(browsers).map(([key, app]) =>
    // Titles read "Compendium Browser: Spells"; the strip only needs "Spells".
    h("button", { type: "button", class: `pt-browse-btn${openApp === app ? " active" : ""}`, dataset: { browser: key } },
      String(app.title ?? key).replace(/^[^:]*:\s*/, ""))));
}

function onBrowseClick(event) {
  const back = event.target.closest("[data-back]");
  if (back) return activate(back.dataset.back);
  const button = event.target.closest("[data-browser]");
  const app = button ? globalThis.pf1?.applications?.compendiums?.[button.dataset.browser] : null;
  if (!app) return;
  app.render({ force: true, focus: true });
  for (const el of browseLayer.querySelectorAll(".pt-browse-btn")) el.classList.toggle("active", el === button);
}

// --- Menu (§ 12) -----------------------------------------------------------------------------------

async function openMenu() {
  const position = game.settings.get(MODULE_ID, "barPosition");
  const option = (value) => `<option value="${value}"${position === value ? " selected" : ""}>${localize(`Settings.BarPosition.${value === "top" ? "Top" : "Bottom"}`)}</option>`;
  const large = game.settings.get(MODULE_ID, "largeDisplay");
  const largeOption = (value) => `<option value="${value}"${large === value ? " selected" : ""}>${localize(`Settings.LargeDisplay.${value[0].toUpperCase()}${value.slice(1)}`)}</option>`;
  const fullscreen = game.settings.get(MODULE_ID, "fullscreen");
  const content = `<div class="form-group"><label>${localize("Settings.BarPosition.Name")}</label>
    <div class="form-fields"><select name="barPosition">${option("bottom")}${option("top")}</select></div></div>
    <div class="form-group"><label>${localize("Menu.LargeDisplay")}</label>
    <div class="form-fields"><select name="largeDisplay">${["off", "large", "larger", "largest", "huge"].map(largeOption).join("")}</select></div></div>
    <div class="form-group"><label>${localize("Menu.Fullscreen")}</label>
    <div class="form-fields"><input type="checkbox" name="fullscreen"${fullscreen ? " checked" : ""}></div></div>`;
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: localize("Menu.Title") },
    classes: ["pt-menu-dialog"],
    position: { width: 520 },
    content,
    rejectClose: false,
    buttons: [
      { action: "save", label: localize("Menu.Save"), icon: "fa-solid fa-check", default: true,
        callback: (event, button) => ({
          action: "save",
          barPosition: button.form.elements.barPosition.value,
          largeDisplay: button.form.elements.largeDisplay.value,
          fullscreen: button.form.elements.fullscreen.checked,
        }) },
      { action: "reload", label: localize("Menu.Reload"), icon: "fa-solid fa-rotate" },
      // Tablets pass between players: the next one logs in as themselves (§ 12).
      { action: "logout", label: localize("Menu.LogOut"), icon: "fa-solid fa-right-from-bracket" },
      { action: "leave", label: localize("Menu.Leave"), icon: "fa-solid fa-display" },
    ],
  });
  if (choice?.action === "save") {
    await game.settings.set(MODULE_ID, "barPosition", choice.barPosition);
    await game.settings.set(MODULE_ID, "largeDisplay", choice.largeDisplay);
    await game.settings.set(MODULE_ID, "fullscreen", choice.fullscreen);
  }
  else if (choice === "reload") window.location.reload();
  else if (choice === "logout") game.logOut();
  else if (choice === "leave") {
    const sure = await foundry.applications.api.DialogV2.confirm({
      window: { title: localize("Menu.Leave") },
      content: `<p>${localize("Menu.LeaveConfirm")}</p>`,
      rejectClose: false,
    });
    if (sure) leaveTabletMode();
  }
}

// --- Setup -----------------------------------------------------------------------------------------

/** At `init` on a tablet: classify windows from the first render on. */
export function registerShellHosting() {
  registerHosting({
    opened: onHostedOpened,
    closed: onHostedClosed,
    rendered: onHostedRendered,
    overlayChanged: () => renderBar(),
  });
}

/** At `ready` on a tablet: builds the shell and shows the saved or default view. */
export function buildShell() {
  document.body.classList.add(BODY_CLASS);
  document.body.classList.toggle("pt-bar-top", game.settings.get(MODULE_ID, "barPosition") === "top");

  bar = h("nav", { id: "pt-bar" });
  placeholder = h("div", { id: "pt-placeholder" }, [icon("fa-solid fa-spinner fa-spin"), h("span", { text: localize("Pane.Opening") })]);
  emptyView = h("div", { class: "pt-view", dataset: { view: "empty" } }, h("p", { class: "pt-empty", text: localize("Pane.NoCharacter") }));
  pane = h("main", { id: "pt-pane", class: "pt-shell" }, [emptyView, placeholder]);
  // Panels (§ 30): the browser layer over the pane, the side panels over both.
  browseLayer = h("section", { id: "pt-browse", class: "pt-shell" }, h("div", { class: "pt-view", dataset: { view: "browse" } }));
  leftPanel = h("aside", { id: "pt-left", class: "pt-shell pt-side" }, [
    h("div", { class: "pt-view", dataset: { view: "targets" } }),
    h("div", { class: "pt-view", dataset: { view: "party" } }, h("p", { class: "pt-empty", text: localize("Pane.PartyEmpty") })),
  ]);
  rightPanel = h("aside", { id: "pt-right", class: "pt-shell pt-side" }, h("div", { class: "pt-view", dataset: { view: "actors" } }));
  const backdrop = h("div", { id: "pt-backdrop" });
  const busy = h("div", { id: "pt-busy" }, h("div", { class: "pt-spinner" }));
  // Each piece sits directly on body with its own z-index (§ 4.4 layering): a shared positioned
  // container would put all of them in one stacking context, below Foundry's windows.
  document.body.append(pane, browseLayer, leftPanel, rightPanel, backdrop, bar, busy);

  setBackdrop(backdrop);
  installBusyGuard(document.body, busy);
  installPicking();
  keepCalendarClosed();
  refreshPartyLayout();
  sizeChatPanel();
  showSidebarTab("chat");
  // The combat tracker lives in the panel; a popped-out tracker window (Little Helper's "Combat
  // Auto-Popout", or anything else calling renderPopout) is not opened on a tablet. § 29
  if (ui.combat) ui.combat.renderPopout = function () { return this; };
  // Core focuses the chat input whenever it moves into the log (each time Chat opens), which brings up
  // the on-screen keyboard. A tap on the input still focuses it. § 22
  Hooks.on("renderChatInput", (app, elements) => {
    const input = elements?.["#chat-message"];
    if (input && document.activeElement === input) input.blur();
  });
  bar.addEventListener("click", onBarClick);
  rightPanel.querySelector(".pt-view[data-view=actors]").addEventListener("click", onListClick);
  browseLayer.querySelector(".pt-view[data-view=browse]").addEventListener("click", onBrowseClick);
  installTargetList(leftPanel.querySelector(".pt-view[data-view=targets]"), {
    getActingActor: () => (lastActor?.isToken || game.actors.has(lastActor?.id) ? lastActor : null),
  });
  installRemoteCover();

  const refreshBar = () => renderBar();
  for (const hook of ["updateCombat", "deleteCombat", "combatStart", "combatTurn", "combatRound", "pauseGame", "userConnected", "targetToken"]) {
    Hooks.on(hook, refreshBar);
  }
  for (const hook of ["createActor", "deleteActor"]) {
    Hooks.on(hook, () => { renderBar(); if (panels.right === "actors") renderActorList(); });
  }
  Hooks.on("updateActor", (actor, changed) => {
    if (!("ownership" in changed) && !("name" in changed) && !("img" in changed)) return;
    renderBar();
    if (panels.right === "actors") renderActorList();
  });
  Hooks.on("updateUser", (user, changed) => {
    if (user !== game.user) return;
    if ("character" in changed || changed.flags?.[MODULE_ID]) renderBar();
  });
  Hooks.on("createChatMessage", (message) => {
    if (panels.right === "chat" || !message.visible) return;
    unreadChat++;
    renderBar();
  });
  game.socket.on("disconnect", () => { offline = true; renderBar(); });
  game.socket.on("connect", () => { if (offline) { offline = false; renderBar(); } });

  // Load opens the user's configured character; without one, the sheet this user had open last on this
  // device, else their first owned actor. With no sheet to show, the Characters panel opens instead.
  // Panels start closed.
  const saved = restore();
  const character = game.user.character;
  activate(character && permanentActors().includes(character) ? viewFor(character) : saved?.startsWith("actor:") ? saved : null);
  if (!current) togglePanel("actors", true);
}
