/**
 * The target list on a tablet. § 7.2, § 27.1
 *
 * For the acting token (the character whose tab was last open, else the assigned character), asks the
 * handler which tokens it can see, with distance, cover and concealment, and lists them nearest first.
 * Tapping a row toggles that target. Refreshes when a token on the scene moves, appears, disappears or
 * changes visibility, and when a door or wall changes; while the list is hidden it only marks itself
 * stale and asks again when shown.
 */

import { localize } from "./const.mjs";
import { TARGET_FACTS } from "./responder.mjs";
import { handlerFor, tabletScene } from "./scene.mjs";
import { setTargets, tokenOfActor } from "./targets.mjs";
import { startTablePick } from "./table-pick.mjs";

const QUERY_TIMEOUT_MS = 8000;
const REFRESH_DELAY_MS = 400;
const TOKEN_KEYS = ["x", "y", "elevation", "hidden", "width", "height", "disposition", "name", "texture"];

let view = null;
let actingActor = () => null;
let shown = false;
let stale = true;
let pending = null;
let timer = null;
/** The latest answer: { sceneId, tokenId, facts: Map(id → fact), at } or { error }. */
let latest = null;

/** The latest facts for a target token id, for the attack dialog (§ 27.2). */
export function factsFor(tokenId, { actingTokenId } = {}) {
  if (!latest?.facts) return null;
  if (actingTokenId && latest.tokenId !== actingTokenId) return null;
  return latest.facts.get(tokenId) ?? null;
}

/** The acting actor's token on the tablet's scene, or null. */
export function actingToken() {
  return tokenOfActor(actingActor());
}

/** Asks the handler for the acting token's view. Resolves to the stored answer. */
export async function refreshFacts() {
  if (pending) return pending;
  pending = (async () => {
    const token = actingToken();
    const handler = handlerFor();
    const scene = tabletScene();
    if (!token) return (latest = { error: "noToken" });
    if (!handler) return (latest = { error: "noHandler" });
    try {
      const answer = await handler.query(TARGET_FACTS, { userId: game.user.id, sceneId: scene.id, tokenId: token.id }, { timeout: QUERY_TIMEOUT_MS });
      if (answer?.error) return (latest = { error: answer.error });
      latest = { sceneId: answer.sceneId, tokenId: answer.tokenId, facts: new Map(answer.facts.map((f) => [f.id, f])), at: Date.now(), ms: answer.ms };
    } catch (err) {
      console.warn("party-tablets | target facts failed", err);
      latest = { error: "failed" };
    }
    return latest;
  })().finally(() => { pending = null; stale = false; });
  return pending;
}

function scheduleRefresh() {
  stale = true;
  // Hidden, it still keeps up while something is targeted: the attack dialog reads these facts.
  if (!shown && !game.user.targets.size) return;
  clearTimeout(timer);
  timer = setTimeout(async () => { await refreshFacts(); if (shown) render(); }, REFRESH_DELAY_MS);
}

// --- Rendering --------------------------------------------------------------------------------------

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

/**
 * The name a player may see: pf1-token-randomizer's obscured name when it applies to this user, else the
 * real name where the map would show it (LIMITED or better on the actor, or a hover / always nameplate;
 * a tablet has no hover), else "Unknown creature". Search matches only this name. Same layers as astora's
 * `displayTokenName`.
 */
function visibleName(doc) {
  const tr = game.modules.get("pf1-token-randomizer");
  if (tr?.active && tr.api?.shouldObscure?.(doc, game.user)) return tr.api.getObscuredName?.(doc) || localize("Targets.Unknown");
  if (game.user.isGM) return doc.name;
  if (doc.actor?.testUserPermission(game.user, CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED)) return doc.name;
  const modes = CONST.TOKEN_DISPLAY_MODES;
  return doc.displayName === modes.HOVER || doc.displayName === modes.ALWAYS ? doc.name : localize("Targets.Unknown");
}

/** Groups in list order. Secret disposition shows no color on the map either, hence "unknown". */
const GROUPS = ["hostile", "neutral", "unknown", "friendly"];

function disposition(doc) {
  const d = CONST.TOKEN_DISPOSITIONS;
  if (doc.disposition === d.FRIENDLY) return "friendly";
  if (doc.disposition === d.HOSTILE) return "hostile";
  if (doc.disposition === d.NEUTRAL) return "neutral";
  return "unknown";
}

// --- Filters (per device) ---------------------------------------------------------------------------

const FILTER_KEY = "party-tablets.targetFilters";
const filters = { hidden: new Set(), query: "" };

function loadFilters() {
  try {
    const stored = JSON.parse(localStorage.getItem(FILTER_KEY) ?? "{}");
    filters.hidden = new Set((stored.hidden ?? []).filter((g) => GROUPS.includes(g)));
  } catch {
    // Unreadable or blocked storage: all groups shown.
  }
}

function saveFilters() {
  try {
    localStorage.setItem(FILTER_KEY, JSON.stringify({ hidden: [...filters.hidden] }));
  } catch {
    // Not kept; still applies this session.
  }
}

// --- Rows -------------------------------------------------------------------------------------------

function coverText(fact) {
  const melee = fact.cover?.melee ?? "none";
  const ranged = fact.cover?.ranged ?? "none";
  const parts = [];
  if (ranged !== "none") parts.push(localize(`Targets.Cover.${ranged}`));
  if (melee !== ranged) parts.push(localize("Targets.MeleeCover", { cover: localize(`Targets.Cover.${melee}`) }));
  if (fact.concealment && fact.concealment !== "none") parts.push(localize(`Targets.Concealment.${fact.concealment}`));
  return parts.join(" · ");
}

function row({ doc, fact, name, group }) {
  const targeted = game.user.targets.ids.includes(doc.id);
  return h("button", {
    type: "button",
    class: `pt-target pt-${group}${targeted ? " pt-targeted" : ""}`,
    dataset: { tokenId: doc.id },
    "aria-pressed": targeted ? "true" : "false",
  }, [
    h("img", { src: doc.texture.src, alt: "" }),
    h("span", { class: "pt-target-text" }, [
      h("span", { class: "pt-target-name", text: name }),
      h("span", { class: "pt-target-facts", text: coverText(fact) }),
    ]),
    h("span", { class: "pt-target-distance", text: localize("Targets.Distance", { distance: fact.distance }) }),
    h("i", { class: `fa-solid ${targeted ? "fa-crosshairs" : "fa-circle"} pt-target-mark`, "aria-hidden": "true" }),
  ]);
}

// --- Layout -----------------------------------------------------------------------------------------
// Built once; render() refreshes the header buttons, the filter counts and the rows, so the search
// field keeps its focus and text while typing. Portrait: tools above the list; landscape: beside it.

let parts = null;

function skeleton() {
  if (parts) return parts;
  const title = h("span", { class: "pt-targets-title" });
  const clear = h("button", { type: "button", class: "pt-targets-action", dataset: { targetsAction: "clear" } }, [
    h("i", { class: "fa-solid fa-xmark", "aria-hidden": "true" }), h("span", { text: localize("Targets.Clear") }),
  ]);
  const table = h("button", { type: "button", class: "pt-targets-action", dataset: { targetsAction: "table" } }, [
    h("i", { class: "fa-solid fa-hand-pointer", "aria-hidden": "true" }), h("span", { text: localize("Targets.AtTable") }),
  ]);
  const refreshIcon = h("i", { class: "fa-solid fa-rotate", "aria-hidden": "true" });
  const refresh = h("button", { type: "button", class: "pt-targets-action", dataset: { targetsAction: "refresh" } }, [
    refreshIcon, h("span", { text: localize("Targets.Refresh") }),
  ]);
  const search = h("input", { type: "search", class: "pt-targets-search", placeholder: localize("Targets.Search"), autocomplete: "off", enterkeyhint: "done" });
  search.addEventListener("input", () => { filters.query = search.value; render(); });
  search.addEventListener("keydown", (event) => { if (event.key === "Enter") search.blur(); });
  const chips = Object.fromEntries(GROUPS.map((group) => [group, h("button", {
    type: "button", class: `pt-targets-chip pt-${group}`, dataset: { targetsGroup: group },
  })]));
  const list = h("div", { class: "pt-targets-list" });
  view.replaceChildren(
    h("header", { class: "pt-targets-head" }, [title, table, clear, refresh]),
    h("div", { class: "pt-targets-body" }, [
      h("aside", { class: "pt-targets-tools" }, [search, h("div", { class: "pt-targets-chips" }, Object.values(chips))]),
      list,
    ]),
  );
  parts = { title, clear, refreshIcon, search, chips, list };
  return parts;
}

function render() {
  if (!view) return;
  const { title, clear, refreshIcon, chips, list } = skeleton();
  const token = actingToken();
  title.textContent = token ? localize("Targets.Title", { name: token.name }) : localize("Targets.TitleNone");
  clear.disabled = !game.user.targets.size;
  refreshIcon.classList.toggle("fa-spin", !!pending);

  if (!latest || (pending && !latest.facts) || latest.error) {
    for (const chip of Object.values(chips)) chip.hidden = true;
    const text = latest?.error ? localize(`Targets.Error.${latest.error}`, { name: actingActor()?.name ?? "" }) : localize("Targets.Looking");
    list.replaceChildren(h("p", { class: "pt-empty", text }));
    return;
  }

  const scene = tabletScene();
  const entries = [...latest.facts.values()]
    .map((fact) => ({ fact, doc: scene?.tokens.get(fact.id) }))
    .filter(({ doc }) => doc)
    .map((entry) => ({ ...entry, name: visibleName(entry.doc), group: disposition(entry.doc) }));
  const query = filters.query.trim().toLocaleLowerCase();
  const matching = query ? entries.filter((e) => e.name.toLocaleLowerCase().includes(query)) : entries;

  for (const group of GROUPS) {
    const count = matching.filter((e) => e.group === group).length;
    const chip = chips[group];
    chip.hidden = !entries.some((e) => e.group === group);
    chip.classList.toggle("pt-off", filters.hidden.has(group));
    chip.setAttribute("aria-pressed", filters.hidden.has(group) ? "false" : "true");
    chip.textContent = `${localize(`Targets.Group.${group}`)} ${count}`;
  }

  const sections = [];
  for (const group of GROUPS) {
    if (filters.hidden.has(group)) continue;
    const rows = matching
      .filter((e) => e.group === group)
      .sort((a, b) => a.fact.distance - b.fact.distance || a.name.localeCompare(b.name))
      .map(row);
    if (!rows.length) continue;
    sections.push(h("section", { class: `pt-targets-group pt-${group}` }, [
      h("h3", { text: localize(`Targets.Group.${group}`) }),
      h("div", { class: "pt-target-rows" }, rows),
    ]));
  }
  const empty = !entries.length ? "Targets.None" : "Targets.NoMatch";
  list.replaceChildren(...(sections.length ? sections : [h("p", { class: "pt-empty", text: localize(empty) })]));
}

/** The Targets view was shown. */
export async function showTargetList() {
  shown = true;
  render();
  if (stale || !latest || latest.tokenId !== actingToken()?.id) {
    const ask = refreshFacts();
    render();
    await ask;
    render();
  }
}

export function hideTargetList() {
  shown = false;
  parts?.search.blur();
}

function onClick(event) {
  const action = event.target.closest("[data-targets-action]")?.dataset.targetsAction;
  if (action === "refresh") {
    refreshFacts().then(render);
    render();
    return;
  }
  if (action === "table") {
    startTablePick(actingActor());
    return;
  }
  if (action === "clear") {
    setTargets([]);
    render();
    return;
  }
  const group = event.target.closest("[data-targets-group]")?.dataset.targetsGroup;
  if (group) {
    if (filters.hidden.has(group)) filters.hidden.delete(group);
    else filters.hidden.add(group);
    saveFilters();
    render();
    return;
  }
  const id = event.target.closest(".pt-target")?.dataset.tokenId;
  if (!id) return;
  setTargets([id], { mode: game.user.targets.ids.includes(id) ? "release" : "acquire" });
  render();
}

/**
 * Tablet only, from the shell. `getActingActor` returns the actor whose tab was last open, or null.
 * @param {HTMLElement} element
 * @param {{ getActingActor: () => Actor|null }} options
 */
export function installTargetList(element, { getActingActor }) {
  view = element;
  loadFilters();
  actingActor = () => getActingActor() ?? game.user.character ?? null;
  view.addEventListener("click", onClick);

  const onScene = (doc) => doc?.parent === tabletScene();
  Hooks.on("updateToken", (doc, changed) => {
    if (onScene(doc) && TOKEN_KEYS.some((k) => k in changed)) scheduleRefresh();
  });
  Hooks.on("createToken", (doc) => { if (onScene(doc)) scheduleRefresh(); });
  Hooks.on("deleteToken", (doc) => { if (onScene(doc)) scheduleRefresh(); });
  Hooks.on("updateWall", (doc) => { if (onScene(doc)) scheduleRefresh(); });
  Hooks.on("partyTablets.sceneChanged", () => { latest = null; scheduleRefresh(); });
  Hooks.on("targetToken", (user) => {
    if (user !== game.user) return;
    if (shown) render();
    else if (stale || !latest?.facts) scheduleRefresh();
  });
}

/**
 * pf1-cover-and-sight's attack dialog on a tablet: cover and concealment per target from the latest
 * facts, when they were worked out for the attacking actor's token. Otherwise nothing is pre-filled and
 * the player chooses. § 27.2
 */
export function installRemoteCover() {
  const cs = game.modules.get("pf1-cover-and-sight");
  const register = cs?.active ? cs.api?.attack?.registerRemoteAssess : null;
  if (!register) return;
  register((attacker, target, { mode, actionUse } = {}) => {
    const doc = actionUse?.token?.document ?? actionUse?.token ?? tokenOfActor(actionUse?.actor);
    const fact = factsFor(target?.id, { actingTokenId: doc?.id });
    if (!fact) return null;
    return {
      cover: { grade: fact.cover?.[mode === "melee" ? "melee" : "ranged"] ?? "none" },
      concealment: { grade: fact.concealment ?? "none" },
      remote: true,
    };
  });
}
