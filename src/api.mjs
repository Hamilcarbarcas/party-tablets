/** Public API: game.modules.get("party-tablets").api */

import { isTablet } from "./const.mjs";
import { handlerFor, tabletScene } from "./scene.mjs";
import { activate, currentView, openActor } from "./shell.mjs";
import { isBusy } from "./busy.mjs";
import { deferralStats } from "./deferral.mjs";
import { setTargets, standIn, targetIds } from "./targets.mjs";
import { askTable, registerTableTask, showCrosshair } from "./table-task.mjs";

export const api = {
  /** This client is in tablet mode. */
  isTablet,
  /** The user who answers a tablet user's requests and whose scene it follows (§ 3.2). */
  handlerFor,
  /** The scene this tablet treats as its own (§ 3.4). Tablet clients only. */
  tabletScene,
  /** Opens an actor's sheet as a tab and shows it. Tablet clients only. */
  openActor: (actor) => (isTablet() ? openActor(actor) : actor.sheet.render({ force: true })),
  /** Shows an actor's sheet ("actor:<uuid>"), or opens a panel: "party", "targets", "chat", "combat", "actors", "browse". Tablet clients only. */
  showView: (view) => (isTablet() ? activate(view) : undefined),
  /** The view on screen, or null off a tablet. */
  currentView: () => (isTablet() ? currentView() : null),
  /** The busy guard is up (§ 4.6). */
  isBusy,
  /** Hidden actors waiting for a first read, prepared on demand, and preparations skipped (§ 18). */
  deferralStats,
  /** The tablet's targets (§ 7.1). Tablet clients only. */
  targets: {
    /** Target ids on the tablet's scene. */
    ids: () => (isTablet() ? targetIds() : []),
    /** Sets targets by token id, `mode` "replace" (default), "acquire" or "release", and broadcasts. */
    set: (ids, options) => (isTablet() ? setTargets(ids, options) : undefined),
    /** The stand-in a tablet uses for a TokenDocument (§ 7.4), for code that needs a token without a canvas. */
    standIn,
  },
  /**
   * Running a pick on the handler's screen for a tablet (§ 36.2). Register on every client; ask from a
   * tablet. `register(name, { run(args, { user, signal }), hint, icon })`; `ask(name, args, { label,
   * hint, icon })` resolves with run's answer, or null when cancelled or refused. `showCrosshair(config,
   * callbacks, signal)` is Sequencer's crosshair, closed when the signal aborts.
   */
  atTable: {
    register: registerTableTask,
    ask: (name, args, options) => (isTablet() ? askTable(name, args, options) : Promise.resolve(null)),
    showCrosshair,
  },
};
