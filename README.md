# Party Tablets

**Manifest URL:** `https://github.com/Hamilcarbarcas/party-tablets/releases/latest/download/module.json`

## Requirements

- Foundry VTT v14
- Pathfinder 1e v12.1 (the compendium browser pane and the sheet adaptations are PF1's)
- [libWrapper](https://github.com/ruipin/fvtt-lib-wrapper)

## Contents

- [What it does](#what-it-does)
- [Turning it on](#turning-it-on)
- [The tab bar](#the-tab-bar)
  - [Character tabs](#character-tabs)
  - [Party, Targets, Chat, Combat, Browse](#party-targets-chat-combat-browse)
  - [Adding from the compendium browser](#adding-from-the-compendium-browser)
  - [Status and menu](#status-and-menu)
- [Display size and fullscreen](#display-size-and-fullscreen)
- [Dialogs and other windows](#dialogs-and-other-windows)
- [Busy guard](#busy-guard)
- [Hidden NPCs](#hidden-npcs)
- [Without a GM](#without-a-gm)
- [Works with](#works-with)
- [API](#api)

## What it does

For in-person play with a tablet per player. A tablet runs Foundry without the game canvas and swaps
the usual interface for a tab bar, your character sheet filling the screen, and panels that slide over
it: the party, targets, chat, the combat tracker, the character list and the compendium browser. The map stays on a shared screen or the GM's
laptop. Players on laptops are not affected.

## Turning it on

Tablet mode belongs to the device, not the account. Any of these turns it on for the browser it is
done in:

- open the game page with `#tablet=1` on the end, such as `https://example.com/game#tablet=1`, and
  bookmark it; `#tablet=0` turns it off. (A `?tablet=1` query does not work: Foundry won't start a
  page whose address carries one);
- **Configure Settings > Party Tablets > Tablet mode (this device)**;
- accept the offer shown once when logging in on a touch-first device.

**Home-screen icon:** on a tablet in tablet mode, Chrome's menu > Install app (or Add to Home screen)
makes an icon that opens the game fullscreen, in tablet mode, without the first tap; the easiest start
for players. It opens the address it was added from and is named after the world, so icons for
different worlds can be told apart.

The setting is kept per address, so a tablet that uses both the LAN address and a public one needs it
on each. Tablet mode turns off the game canvas on that device; leaving tablet mode puts the canvas
setting back as it was.

## The tab bar

The bar sits at the bottom of the screen (or the top, from the menu).

### Character tabs

- Every actor you own has a tab, your assigned character first; logging in opens your assigned
  character's sheet. Closing one closes its sheet; the tab
  stays, dimmed, and a tap reopens it.
- The **Characters** button opens a panel on the right listing every actor you can see: yours, your
  companions, the party, and others. Tapping one opens its sheet as a tab and closes the panel. Actors you can only view open read-only, as usual, and
  their tab goes away when closed.
- The eye button beside an actor you own hides its tab from the bar (your assigned character always
  stays).
- Sheets open in Play mode. The <i class="fa-solid fa-pen-to-square"></i> **Edit** button in the bar
  switches the open sheet between Play and Edit, and is lit in Edit mode. It is missing while the
  sheet can't be edited.

### Party, Targets, Chat, Combat, Browse

These buttons open panels over your sheet instead of replacing it. **Party** and **Targets** open on the
left, **Chat**, **Combat** and **Characters** on the right; one per side, and both sides can be open at
once. Tap a lit button again to close its panel. The rest of the screen still works while a panel is
open.

- **Party:** the party bar and, during combat, the action tracker (needs Astora's mod). On a tablet the
  party bar is a grid of cards (portrait, name, HP and AC) with its buttons in one row, and the action
  tracker is a band across the top with touch-size buttons.
- **Targets:** what your character's token can see on the map, grouped by disposition and nearest first,
  with distance, cover and concealment. Names are what the map would show you (Token Randomizer's
  obscured names included). Search by name and hide groups with the chips above the list. **At the table** asks the GM or display to pick instead: they click tokens on their
  screen, and the picks show on the tablet as they go. Tap to target or untarget; the targets show on the table's screens in your color and
  attacks use them. Only creatures on, or seen from, your character's floor are listed, and a blinded
  character still lists what its blindsense or tremorsense finds. Needs a GM or display online to see
  for you.
- **Chat and Combat:** the chat log and the combat tracker. Chat has an unread count while closed;
  Combat and your character's tab are marked on your turn. Opening Chat does not pop up the keyboard; tap the message box to type. While the keyboard is
  up, the screen fits the space above it and the tab bar steps aside; this works for any text field,
  sheets included.
- **Which character:** a button that acts on the selected token (apply damage or healing, apply a
  buff, roll the save a spell asks for) first asks which of your characters it's for. With only one,
  it doesn't ask. Each character's ⋮ hides it from that list; **Show hidden** brings them back for one
  pick. Anything else that reads the selection gets the character whose sheet is open.
- **Picking on the map:** a teleport's destination, a seat on a mount, or where to dismount is picked
  on the GM's or display's screen, with a banner saying whose pick it is. Cancel on the tablet stops
  it there too.
- **Area spells:** casting an area from a tablet (an action with Astora's Area section) puts a banner on
  the GM's or display's screen, which places it with the usual placement tool; the cast then goes on
  on the tablet with the creatures inside as targets. Cancel on either side cancels the cast. Actions
  without an Area section use your targets instead.
- **Browse:** the compendium browser, one category at a time, over the whole screen (side panels can
  still open over it). Tap Browse again, or a character tab, to close it.

### Adding from the compendium browser

When a sheet's browse button (or a spellbook window's) opens the browser, tapping an entry offers
**View details**, **Add to** that sheet or book, and **Cancel**. Add puts the entry where dragging it
onto that section would, and the browser stays open for more. The back button at the left of the
category strip returns to the sheet or book, and shows where you came from, such as
"Kamaal / Spells / Wizard".

### Status and menu

The bar shows when the connection is lost (tap to reload), when no GM is online, and when the game is
paused. A calendar button opens and closes Simple Calendar when it is installed; on a tablet
the calendar opens only from this button, not by itself at login. The menu button holds the bar position, a reload, **Log out** (back to the login screen, for
the next player), and **Leave tablet mode**. On the bar, the left
panels' buttons sit at the left end, the right panels' at the right end, and the character tabs in the
middle with Browse and the calendar.

## Display size and fullscreen

**Fullscreen (this device)**, on by default: the first tap after loading hides the browser's address
bar and the system bars. If the tablet leaves fullscreen (the back gesture), the next tap returns to it.

**Display size (this device)**: Small (normal), Medium, Large, Larger or Largest. Above Small the small
text grows (row text, labels, column and section headers, on sheets and in chat, the browser and
dialogs), tab labels stay a step above the row text, and titles and values keep their size; the tab bar
and the side panels get bigger, and the screen stays in landscape while fullscreen.
Both settings are also in the menu.

## Dialogs and other windows

Roll dialogs, prompts, item sheets and anything else that opens a window appear centered over a dimmed
pane. An item sheet belongs to the character tab it was opened from and hides while you look at
another tab. PF1 Enhanced Spellbooks' spellbook, favored spells and prepare windows fill the screen
instead, on a solid background. Windows can't be detached into a browser window of their own on a
tablet.

## Busy guard

A tablet can take a few seconds to finish what a tap started (toggling a buff recalculates the whole
character). While it works, a spinner shows in the corner and further taps are ignored, so a second
impatient tap cannot toggle the buff back.

## Hidden NPCs

A tablet does not prepare actors you cannot see and no player owns (the GM's NPCs) until something
actually needs them, such as an attack against one. That shortens login and the pause after the GM
changes an NPC. If anything about NPCs looks wrong on a tablet, turn off **Skip hidden NPCs (this
device)** in the module settings.

## Without a GM

With no GM online the tablet is for housekeeping: sheets, spell preparation, chat and the compendium
browser all work. Anything that needs the map needs a GM.

## Works with

- **Party Screens:** a tablet follows the scene and floor its handler is viewing: an assigned GM or display, by
  default the first connected display, otherwise the GM.
- **Astora's mod:** the Party pane shows its party bar and action tracker.
- **PF1 Companions:** companions are grouped in the Characters list.

## API

`game.modules.get("party-tablets").api`:

| Member | |
|---|---|
| `isTablet()` | This client is in tablet mode. |
| `handlerFor(user)` | The user whose scene a tablet user follows. |
| `tabletScene()` | The scene this tablet treats as its own. |
| `openActor(actor)` | Opens an actor's sheet as a tab (or normally, off a tablet). |
| `showView(view)` | Shows `"actor:<uuid>"`, `"party"`, `"chat"`, `"combat"`, `"browse"` or `"actors"`. |
| `currentView()` | The view on screen. |
| `isBusy()` | The busy guard is up. |
| `atTable.register(name, { run, hint, icon })` | A pick this client can run for a tablet. `run(args, { user, signal })` resolves with plain data; `signal` aborts on Cancel. Every client. |
| `atTable.ask(name, args, { label, hint, icon })` | On a tablet: runs the pick on the handler's screen; resolves with its answer, or null. |
| `atTable.showCrosshair(config, callbacks, signal)` | Sequencer's crosshair, closed when `signal` aborts. |

Hook: `partyTablets.sceneChanged(scene)` when the tablet starts following another scene.
