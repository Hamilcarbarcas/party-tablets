import { MODULE_ID, isTablet } from "./const.mjs";
import { refreshDisplay } from "./display.mjs";

/** § 12 */
export function registerSettings() {
  game.settings.register(MODULE_ID, "tabletMode", {
    name: "PARTY_TABLETS.Settings.TabletMode.Name",
    hint: "PARTY_TABLETS.Settings.TabletMode.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
    requiresReload: true,
  });

  // core.noCanvas as it was before tablet mode turned it on, restored when tablet mode goes off (§ 3.1).
  game.settings.register(MODULE_ID, "previousNoCanvas", {
    scope: "client",
    config: false,
    type: Boolean,
    default: false,
  });

  game.settings.register(MODULE_ID, "touchPromptDismissed", {
    scope: "client",
    config: false,
    type: Boolean,
    default: false,
  });

  game.settings.register(MODULE_ID, "barPosition", {
    name: "PARTY_TABLETS.Settings.BarPosition.Name",
    hint: "PARTY_TABLETS.Settings.BarPosition.Hint",
    scope: "client",
    config: true,
    type: String,
    choices: {
      bottom: "PARTY_TABLETS.Settings.BarPosition.Bottom",
      top: "PARTY_TABLETS.Settings.BarPosition.Top",
    },
    default: "bottom",
    onChange: (value) => document.body.classList.toggle("pt-bar-top", value === "top"),
  });

  // § 20
  game.settings.register(MODULE_ID, "largeDisplay", {
    name: "PARTY_TABLETS.Settings.LargeDisplay.Name",
    hint: "PARTY_TABLETS.Settings.LargeDisplay.Hint",
    scope: "client",
    config: true,
    type: String,
    choices: {
      off: "PARTY_TABLETS.Settings.LargeDisplay.Off",
      large: "PARTY_TABLETS.Settings.LargeDisplay.Large",
      larger: "PARTY_TABLETS.Settings.LargeDisplay.Larger",
      largest: "PARTY_TABLETS.Settings.LargeDisplay.Largest",
      huge: "PARTY_TABLETS.Settings.LargeDisplay.Huge",
    },
    default: "off",
    onChange: () => { if (isTablet()) refreshDisplay(); },
  });

  game.settings.register(MODULE_ID, "fullscreen", {
    name: "PARTY_TABLETS.Settings.Fullscreen.Name",
    hint: "PARTY_TABLETS.Settings.Fullscreen.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => { if (isTablet()) refreshDisplay(); },
  });

  // § 18
  game.settings.register(MODULE_ID, "deferHiddenActors", {
    name: "PARTY_TABLETS.Settings.DeferHidden.Name",
    hint: "PARTY_TABLETS.Settings.DeferHidden.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true,
  });

  // Player user id → handler user id (GM or display). § 3.2
  game.settings.register(MODULE_ID, "handlers", {
    scope: "world",
    config: false,
    type: Object,
    default: {},
  });
}
