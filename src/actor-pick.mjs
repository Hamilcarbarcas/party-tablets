/**
 * "Apply to selected" on a tablet: which character? § 36.1
 *
 * A canvas client acts on its selected tokens. A tablet has no selection, so a button that acts on the
 * selection (apply damage or healing, apply a buff, roll a save from a spell's card) first asks which of
 * the player's characters it is for, unless only one is on the list. The chosen character is then the
 * selection for that tap: the button runs as on a canvas client with that character's token selected
 * (or the character alone, without a token on the tablet's scene).
 *
 * The list is the player's owned characters, their own character first. Each row's ⋮ hides it from
 * this list (a user flag, so it follows the player); "Show hidden" at the top shows them again for
 * this pick, unticked each time.
 *
 * Done ahead of the button's own handler: the tap is stopped, the list shown, and the tap replayed with
 * the choice in place. The choice lasts until the next tap. Code that reads the selection on its own
 * (a script, a macro) still gets the open sheet's character (§ 35).
 */

import { MODULE_ID, localize } from "./const.mjs";
import { isOwned } from "./tabs.mjs";
import { tabletScene } from "./scene.mjs";
import { standIn, tokenOfActor } from "./targets.mjs";

const HIDDEN_FLAG = "pickerHidden";

// PF1 inline links that act on "selected tokens, else your character" when no `as` is given.
const PF1_LINK_HANDLERS = ["apply", "toggle", "save", "ability", "skill", "use", "health", "condition", "action"];

const CONTROLS = [
  // PF1 chat cards: apply damage or healing; roll the save a spell asks for (not a defense card's own).
  ".chat-message [data-action=applyDamage]",
  ".chat-message [data-action=save]:not([data-as])",
  // PF1 inline links.
  ...PF1_LINK_HANDLERS.map((h) => `a.pf1-link[data-handler="${h}"]:not([data-as]):not([data-speaker])`),
  // Little Helper: Apply to Selected on buff cards, Roll (the same check) on check cards.
  ".lil-apply-buff .apply-button",
  ".lil-roll-button",
  // astora Buff Delivery: "… on Selected".
  ".bd-apply-btn[data-bd-target=selected]",
].join(", ");

/** A character without a token on the tablet's scene, as the selection. */
class ActorOnly {
  constructor(actor) {
    this.actor = actor;
  }
  get name() { return this.actor.name; }
  get document() { return null; }
  get id() { return null; }
  get isOwner() { return this.actor.isOwner; }
  get controlled() { return true; }
}

let picked = null; // { list: [token stand-in or ActorOnly], doc: TokenDocument|null }
let replaying = false;
let card = null;

/** The choice in force, or null: `{ list, doc }`. Read by the token layer stand-in (§ 35). */
export function pickedSelection() {
  return picked;
}

function selectionFor(actor) {
  const doc = tokenOfActor(actor);
  return { list: [doc ? standIn(doc) : new ActorOnly(actor)], doc };
}

/** The player's characters: owned world actors, and owned unlinked tokens on the tablet's scene. */
function candidates() {
  const character = game.user.character;
  const actors = game.actors.filter((a) => isOwned(a));
  for (const token of tabletScene()?.tokens ?? []) {
    if (!token.actorLink && token.actor?.isOwner) actors.push(token.actor);
  }
  return actors.sort((a, b) => (a === character ? -1 : b === character ? 1 : a.name.localeCompare(b.name)));
}

const hiddenSet = () => new Set(game.user.getFlag(MODULE_ID, HIDDEN_FLAG) ?? []);

async function setHidden(uuid, hide) {
  const hidden = hiddenSet();
  if (hide) hidden.add(uuid);
  else hidden.delete(uuid);
  await game.user.setFlag(MODULE_ID, HIDDEN_FLAG, [...hidden]);
}

function labelOf(el) {
  const tip = el.dataset.tooltip;
  const text = el.textContent.replace(/\s+/g, " ").trim();
  return text || (tip ? game.i18n.localize(tip) : "");
}

// --- The list ------------------------------------------------------------------------------------------

function closeCard() {
  card?.remove();
  card = null;
}

/** Shows the list; resolves with the chosen actor, or null. */
function choose(label, all) {
  closeCard();
  return new Promise((resolve) => {
    let showHidden = false;
    card = document.createElement("div");
    card.id = "pt-actor-pick";
    card.innerHTML = `
      <div class="pt-ap-card" role="dialog">
        <div class="pt-ap-head"><strong></strong><span></span></div>
        <label class="pt-ap-show pt-no-busy"><input type="checkbox" class="pt-no-busy"> <span></span></label>
        <div class="pt-ap-list"></div>
        <button type="button" class="pt-ap-cancel pt-no-busy"><i class="fa-solid fa-xmark"></i> <span></span></button>
      </div>`;
    card.querySelector(".pt-ap-head strong").textContent = localize("ActorPick.Title");
    card.querySelector(".pt-ap-head span").textContent = label;
    card.querySelector(".pt-ap-show span").textContent = localize("ActorPick.ShowHidden");
    card.querySelector(".pt-ap-cancel span").textContent = localize("Pick.Cancel");
    const list = card.querySelector(".pt-ap-list");

    const render = () => {
      const hidden = hiddenSet();
      const shown = all.filter((a) => showHidden || !hidden.has(a.uuid));
      list.replaceChildren(...shown.map((actor) => {
        const isHidden = hidden.has(actor.uuid);
        const row = document.createElement("div");
        row.className = `pt-ap-row${isHidden ? " is-hidden" : ""}`;
        row.innerHTML = `
          <button type="button" class="pt-ap-choose"><img alt=""><span></span></button>
          <button type="button" class="pt-ap-more pt-no-busy" aria-label="⋮"><i class="fa-solid fa-ellipsis-vertical"></i></button>
          <div class="pt-ap-menu" hidden>
            <button type="button" class="pt-ap-toggle pt-no-busy"><i></i> <span></span></button>
          </div>`;
        row.dataset.uuid = actor.uuid;
        row.querySelector("img").src = actor.img;
        row.querySelector(".pt-ap-choose span").textContent = actor.name;
        row.querySelector(".pt-ap-toggle i").className = isHidden ? "fa-solid fa-eye" : "fa-solid fa-eye-slash";
        row.querySelector(".pt-ap-toggle span").textContent = localize(isHidden ? "ActorPick.Unhide" : "ActorPick.Hide");
        return row;
      }));
      if (!shown.length) {
        const empty = document.createElement("p");
        empty.className = "pt-ap-empty";
        empty.textContent = localize("ActorPick.AllHidden");
        list.append(empty);
      }
    };

    const finish = (actor) => {
      closeCard();
      resolve(actor);
    };

    card.addEventListener("change", (event) => {
      if (!event.target.matches(".pt-ap-show input")) return;
      showHidden = event.target.checked;
      render();
    });
    card.addEventListener("click", async (event) => {
      if (event.target === card || event.target.closest(".pt-ap-cancel")) return finish(null);
      const row = event.target.closest(".pt-ap-row");
      if (!row) return;
      const actor = all.find((a) => a.uuid === row.dataset.uuid);
      if (event.target.closest(".pt-ap-more")) {
        const menu = row.querySelector(".pt-ap-menu");
        const open = menu.hidden;
        for (const m of list.querySelectorAll(".pt-ap-menu")) m.hidden = true;
        menu.hidden = !open;
        return;
      }
      if (event.target.closest(".pt-ap-toggle")) {
        await setHidden(row.dataset.uuid, !row.classList.contains("is-hidden"));
        render();
        return;
      }
      if (event.target.closest(".pt-ap-choose") && actor) finish(actor);
    });

    render();
    document.body.append(card);
  });
}

// --- The tap -------------------------------------------------------------------------------------------

function onClick(event) {
  if (replaying) return;
  const el = event.target.closest?.(CONTROLS);
  if (!el || el.closest("#pt-actor-pick")) return;
  const all = candidates();
  if (!all.length) return; // The button's own "nothing selected" warning.
  const hidden = hiddenSet();
  const visible = all.filter((a) => !hidden.has(a.uuid));
  if (visible.length === 1) {
    picked = selectionFor(visible[0]);
    return; // Goes on to the button's own handler with that character selected.
  }
  event.preventDefault();
  event.stopImmediatePropagation();
  choose(labelOf(el), all).then((actor) => {
    if (!actor || !el.isConnected) return;
    picked = selectionFor(actor);
    replaying = true;
    try {
      el.click();
    } finally {
      replaying = false;
    }
  });
}

/** Tablet only, at `ready`. */
export function installActorPick() {
  // A new tap ends the last choice; the tap on a list row comes before the choice it makes.
  document.addEventListener("pointerdown", (event) => {
    if (!event.target.closest?.("#pt-actor-pick")) picked = null;
  }, { capture: true, passive: true });
  document.addEventListener("click", onClick, { capture: true });
}
