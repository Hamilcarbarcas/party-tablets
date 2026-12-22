export const MODULE_ID = "party-tablets";

/** Body class on a tablet client; every tablet style is scoped under it. */
export const BODY_CLASS = "pt-tablet";

/** localStorage key for which tabs were open (per device and origin, § 5). */
export const OPEN_TABS_KEY = `${MODULE_ID}.openTabs`;

/** User flag: owned actor ids kept off the bar (§ 5). */
export const HIDDEN_TABS_FLAG = "hiddenTabs";

export const log = (...args) => console.log(`${MODULE_ID} |`, ...args);
export const warn = (...args) => console.warn(`${MODULE_ID} |`, ...args);
export const error = (...args) => console.error(`${MODULE_ID} |`, ...args);

export const localize = (key, data) =>
  data ? game.i18n.format(`PARTY_TABLETS.${key}`, data) : game.i18n.localize(`PARTY_TABLETS.${key}`);

/** True on a client in tablet mode. Valid from `init` on. */
export function isTablet() {
  return game.settings.get(MODULE_ID, "tabletMode") === true;
}
