# UI rules

Every game on the site has to look and behave like one product. Unmasked is the reference design: when in doubt, copy what Unmasked does.

Read this before changing or adding any screen. `src/ui/kit.test.ts` enforces the mechanical parts, so `npm test` fails when a rule below is broken.

## 1. Build from the kit

Shared parts come from [`src/ui/kit.ts`](../src/ui/kit.ts). Never hand-write their markup in a game.

| Part | Use |
|---|---|
| Lobby (header, info panel, setup panel) | `lobbyLayout()`, then `fitLobby()` after every render and on resize |
| Wordmark | `wordmark()` |
| Leave buttons | `lobbyLeave()` in the lobby (red, "Leave lobby"), `barLeave()` in game (ghost, "Leave"), `leaveButton()` for anything else that ends or leaves something for everyone (same red, e.g. End game) |
| In-game top bar | `gameBar()` |
| Panel headings | `heading()`: title left, short muted count right |
| Lobby code and invite | `invite()` and `copyInvite()` |
| Player list | `seats()` |
| Category tiles | `categoryPicker()` for the host, `categorySummary()` for everyone else |
| Sliders | `slider()` and `showSlider()`; `snapSlider()` to catch on round numbers |
| Start | `startControls()`, `startButton()`, `waitingFor()` |
| Dropdowns | `selectField()`; pass `inline` to put the label beside it. Give options a `group` to list them under headings (e.g. Sold's prompts) |
| Text boxes | `textField()`: a labelled text input matching `selectField()` (e.g. Matchup's own prompt) |
| Choices | `segmented()`: a row of options, the picked one in the accent (e.g. tournament sizes) |
| Game settings | `settingsGrid()`: inline dropdowns in a grid, passed to `startControls()` in place of a slider |
| Round timers | `countdown()` and `showCountdown()`: centered at the top of the game bar, shifting gradually to red over the last 30 seconds (pass `redMs` for a short timer, e.g. Sold's bids redden over the last 5) |
| Fitting other screens | `fitValue()`: the largest size of a CSS variable at which the page doesn't scroll |
| Dialogs | a `<dialog class="dialog">` with an `h2`, text and a Close button |
| Screen reader messages | a `<p class="sr-only" role="status">` |

Each game wires controls to its click handler through an `Act` function (Unmasked uses `data-act`, Trace uses `data-do`). If a game needs a part the kit doesn't have, add it to the kit, build it the Unmasked way, and use it from there.

## 2. Styles

- All shared styles live in `src/styles.css`.
- A game's colors are its accent tokens (`--accent`, `--accent-hi`, `--accent-lo`, `--on-accent`), set on its root class (e.g. `.trace`) in the "game accents" section of `src/styles.css`. That stylesheet is always loaded, so the hub and the game share one definition.
- A game's own stylesheet (e.g. `src/ui/trace.css`) styles only parts no other game has. It must not restyle the lobby, bar, panels, tiles, sliders or buttons.
- Colors come from tokens. Write the accent as `var(--accent)`, or `color-mix(in srgb, var(--accent) N%, transparent)` for tints. Never hardcode an accent hex or rgba outside the token definitions.

## 3. Layout

- Page width and side padding come from `.room` (24px, 16px on phones). Lobby width comes from `.lobby`.
- The lobby must fit one screen with no scrolling. `fitLobby()` shrinks the category tiles (down to 44px, the minimum tap size), then the spacing, then drops secondary details. Only a lobby with more categories than fit at the minimum may scroll.
- In game, the wordmark sits on the left of the sticky top bar, and Leave sits at its right end.

## 4. Controls

- Buttons: `.btn` (secondary), `.btn-primary` (one per view, the main action), `.btn-ghost` (low emphasis), `.btn-sm` in bars. Minimum height is 44px, except `.btn-sm` (36px) in the top bar.
- Text links (`.link`) are underlined in the accent.
- Primary actions that move forward carry the arrow icon (e.g. "Start game →").
- Sliders show "value of max" beside the label, and save when released.
- Every control is reachable and usable by keyboard. Don't remove focus rings.

## 5. Motion

- Build animations in script from [`src/ui/motion.ts`](../src/ui/motion.ts): `enter()`, `exit()`, `stagger()`, `draw()`, `glide()`, `timeline()`, `roll()` (words cycling to a stop, e.g. a random prompt), `count()` (a number counting to a new value, e.g. a balance) and `fly()` (something moving onto its destination, e.g. a bought card into a team), using its named easings (`EASE`) and durations (`DURATION`). Don't write easing curves or durations inline in a game.
- In CSS, use `var(--ease)`. Use 150ms for hover and state changes, and up to 220ms for things that appear.
- Every animation has a reason: it shows where something came from, where it went, or what changed. Animate only opacity, transform and colors. No looping or decorative animation.
- Timings tied to game rules come from the rule constants, never retyped numbers. For example, Lineup's intro steps live in `src/lineup/intro.ts` (tested against `INTRO_MS`), and its card flip reads `FLIP_ANIM_MS` through `--flip-ms`.
- Words that state a time ("30 seconds", "2 minutes") are built from the constants with `spellDuration()`.
- Respect `prefers-reduced-motion`. `motion.ts` drops movement and keeps the timing, so synced sequences stay in step, and `styles.css` shortens CSS transitions globally.

## 6. Copy

- Write short, plain sentences. Don't write marketing lines, taglines or filler.
- Use the same words across games: "Lobby code", "Copy invite link", "Players", "Game setup", "Start game", "Leave lobby", "Waiting for … to start."
