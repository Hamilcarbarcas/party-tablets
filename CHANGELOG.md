# Changelog

<!--
  Release process: before tagging v<x.y.z>, rename the "Unreleased" heading
  below to "## [<x.y.z>] - <YYYY-MM-DD>". The release workflow extracts the
  section whose heading matches the pushed tag and uses it as the GitHub
  release body. If no matching section exists, the release fails.
-->

## [Unreleased]

### Added

- **Tablet mode.** A per-device setting (or `#tablet=1` in the address, or a one-time offer on touch
  devices) that runs Foundry without the game canvas and replaces the interface with a tab bar and one
  pane.
- **Character tabs.** A permanent tab for every actor you own, your character first; other actors open
  from the Characters list as temporary, view-only tabs. Owned tabs can be hidden.
- **Party, Chat, Combat and Browse panes:** the party bar and action tracker, the chat log, the combat
  tracker, and the compendium browser, each filling the screen.
- **Which character, on a tablet:** apply-to-selected buttons (PF1 damage, healing and saves, PF1
  inline links, Little Helper, astora Buff Delivery) ask which of the player's characters, unless only
  one is listed; characters can be hidden from the list. Other code reading the selection gets the open
  sheet's character. Item scripts get their `token` again, and tokens, the grid and targeting through
  `canvas.tokens` answer from the tablet's scene.
- **Picks at the table:** Sequencer crosshairs, astora teleports (with their shadow coloring and the
  light-level readout) and astora mounting's seat and dismount picks open on the GM's or display's
  screen; Cancel on the tablet closes them there. `api.atTable` lets other modules do the same.
  Animations started on a tablet play on the other screens.
- **Area spells from a tablet:** an action with Astora's Area section is placed on the GM's or
  display's screen with the usual placement tool, and the cast finishes on the tablet.
- **Log out** in the tablet menu, so the next player can log in as themselves.
- **Home-screen icon.** Install from Chrome's menu on a tablet; it opens the game fullscreen in tablet
  mode with no first tap, named after the world.
- **Overlays.** Dialogs, prompts and item sheets open centered over a dimmed pane; an item sheet stays
  with the character tab it came from.
- **Busy guard.** A spinner while the tablet finishes what a tap started, and taps ignored meanwhile,
  so nothing is done twice.
- **Status and menu.** Offline, no-GM and paused indicators; bar position, reload, and leaving tablet
  mode.
- **Scene following.** A tablet follows the scene its handler (an assigned GM or Party Screens display)
  is viewing, so its targets show on that screen.

- **Faster login on tablets: hidden NPCs wait.** Actors you cannot see and no player owns are only
  prepared when something reads them, instead of at login and on every change the GM makes. Their
  tokens skip sight and senses setup (unused without a map) and their combatants skip the tracked
  resource (hidden from you anyway), both of which had prepared them anyway on worlds with many tokens
  or a large combat. A per-device setting turns this off.

- **Pick from a browser opened by a browse button.** Tapping an entry in a compendium browser opened from
  a sheet's browse button (or a PF1 Enhanced Spellbooks window's) offers View details, Add to the sheet
  or book, and Cancel. Add drops the entry where dragging it onto that section would. A back button
  returns to the sheet or book.
- **Calendar button** on the bar opens and closes Simple Calendar. On a tablet the calendar no longer
  opens itself at login and blocks the screen.
- **Back button shows where you came from:** "Kamaal / Spells / Wizard" for a spellbook section,
  "Kamaal / Features" for features.
- **Panels instead of panes:** Party and Targets open on the left, Chat, Combat and Characters on the
  right, over your sheet (one per side, both sides at once), about half the portrait screen wide in
  either orientation; Browse covers the whole screen; each opens and closes from its bar button. A
  popped-out combat tracker (Little Helper's auto-popout) no longer covers the tablet.
- **Display size** (was Large display) levels renamed Small, Medium, Large, Larger, Largest; side panels
  widen with the size. The bar groups its buttons as the panels open: left, middle, right.
- **Action tracker at touch size** in the Party pane: taller slot buttons and larger text.
- **Room for the keyboard:** while it is up, the screen fits the space above it and the tab bar steps
  aside, so the whole chat log (or the sheet you are typing in) stays visible.
- **Party bar for tablets:** member cards with portrait, name, HP and AC, and the bar's buttons in one
  row, instead of the small desktop strip.
- **Action tracker beside the party cards:** to their left in landscape, above them in portrait.
- **Targets tab:** what your character's token sees, grouped by disposition and nearest first, with
  distance, cover and concealment; search, disposition filters, and Token Randomizer's obscured names;
  tap to target. **At the table** hands the picking to the GM or display: they click tokens on their screen,
  the picks reach the tablet as they go, and either side can finish or cancel. Targets set on a tablet reach attacks and chat cards and are sent to the other screens.
  The GM's or display's client works out what the token sees.
- **Large display mode** (per device): Large, Larger, Largest or Huge small text (row text, labels, column
  and section headers) while titles, tabs and values keep their size, a bigger tab bar, and the screen
  held in landscape.
- **Fullscreen** (per device, on by default): the first tap hides the browser and system bars for more
  room.
- PF1 Enhanced Spellbooks' spellbook, favored spells and prepare windows fill the screen on a tablet,
  with a solid background.

- **Edit button** in the bar: PF1 sheets open in Play mode, and the button switches the open sheet
  between Play and Edit (its own switch sits in the window header, hidden on a tablet).
- Scenes with floors: a tablet follows its handler's floor as well as its scene, and the Targets
  list shows only creatures on, or seen from, the acting character's floor.

### Changed

- Requires Foundry VTT v14, Pathfinder 1e v12.1 and libWrapper.
- Windows can no longer be detached into a browser window of their own on a tablet.

### Fixed (on tablets)

- Attacks from a tablet have targets again: PF1 v12 collects them only with a canvas.
- Choosing which targets to keep, when an action allows fewer than you have targeted, keeps your
  picks instead of dropping them all.
- A blinded character's Targets list shows what its blindsense, tremorsense or other special senses
  find, instead of nothing.
- Switching sheet tabs is quicker: no window re-measuring on each tap, and no busy spinner for a tab
  switch.
- The close button on a character tab works (core's `button > *` rule passed every tap to the tab).
- Roll dialogs, the compendium browser's search and other windows that focus a text field when they
  open no longer bring up the keyboard; tapping the field still does.
- Area cards hide Reposition area (it needs the map).
- Tapping a spell (or buff, or condition) no longer leaves Little Helper's hover card over the sheet
  (the cards are not shown on tablets).
- Attacks from a tablet know the attacking token, so range, point blank, flanking, higher ground and
  shooting into melee work there (with the roll-bonuses fork).
- PF1's clear-targets-after-attack no longer throws on a client without a canvas.
- Opening Chat no longer pops up the keyboard.
- Deleting a token, template or other map object no longer throws on a client without a canvas.
- Modules that run their own PIXI layer no longer redraw the page 60 times a second on a tablet.
