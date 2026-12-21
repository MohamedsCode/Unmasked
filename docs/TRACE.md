# Trace

One secret character. One new clue per turn. First correct guess wins.

## Lobby and setup

Trace supports 2–5 people in total. One gives clues and everyone else competes individually. Two people can play the full game, with the solo guesser trying to solve it in as few turns as possible. No timer, chat requirement or account.

Use the existing room code, invite link, name entry, series picker and board size control. Show the number of occupied seats and a single roster. Mark the host separately from the clue giver. Default to the host giving clues. The host can move the role to any seated player before play. Exactly one person always has the role. Show the new role immediately to everyone.

Recommend 24 characters for Trace, adjustable up to the selected pool size. Preserve Unmasked's defaults. Show the actual count after category limits. Require at least two candidates and one available comparison outside the board. Reserve one comparison at setup if the host requests the entire pool and show the adjusted count before starting.

Start requires 2–5 connected seats and valid settings. Reject extra joins with “Room full · 5/5”. Lock roles, settings and seats for the round. Allow a returning player with a valid seat token to resume. New arrivals during play see “Round in progress”. If switching games in a shared lobby, disable starting Unmasked above two players and explain why. Never eject people automatically.

## Private setup and comparisons

Everyone sees the same candidate board in the same order. Only the clue giver can select and lock the answer. Use the existing picking highlight and a “Lock [name]” button. Others see “[Name] is choosing the secret character” and can inspect the board. Never show a cursor, hover, selection, scroll position or image request specific to the secret on another device.

Each clue consists of a comparison portrait and one direction, “Similar to” or “Different from”. The comparison can refer to appearance, abilities, personality, story or role. Players infer which trait matters. No typed explanation or automatic filtering. People can discuss clues on a call.

Give the clue giver a private searchable picker of characters from the selected series. First show off-board options. Allow on-board comparisons too, except the answer. Explicitly tell everyone that a comparison character cannot be the answer. Do not allow the same comparison twice. Because at least one extra character exists, even a solo player can finish by making distinct guesses. If only one candidate remains after the player's own misses, they still need to submit it.

Keep the answer pinned privately during clue creation. Pick a portrait, choose a direction with no preselection, then review the exact clue before pressing “Send clue”. Allow changes until sent. Do not reveal draft changes. Sent clues stay visible in numbered order until the round ends.

## Turn sequence

1. **Give clue.** Only the clue giver can send. Guessers can organise their boards. Show “Waiting for [name]'s clue” and keep guessing unavailable. Following an all-miss turn, retain the previous results until the new clue arrives.
2. **Guess.** Publishing adds the clue to history, resets the indicators together and opens submissions simultaneously. Nobody has priority. Every active guesser gets exactly one accepted guess. Players can choose the same character independently.
3. **Miss.** On acceptance, privately dim the guessed card and mark it as a known miss for that player. Show “You guessed [name]. Try again next turn” only to them. All screens show their muted name and a red X. Keep their board usable for notes. No other player's board changes.
4. **All missed.** Once every active guesser has missed, advance automatically to clue creation. Display “Everyone missed · [name] is choosing the next clue”. No manual Next button, countdown or cap on turns.
5. **Hit.** The first valid correct submission received by the game authority ends the round atomically, including when it is the last outstanding guess. Immediately freeze inputs, announce the winner and reveal the answer to everyone. Ignore later guesses. Never wait for an animation or for other players.

### Example with five people

Maya locks Kakashi. Turn one is “Similar to Gojo”. Ali guesses Killua. Everyone sees a red X next to Ali, but only Ali sees Killua dim. Noor, Jay and Sam still have a guess. Once they all miss, Maya sends “Different from Naruto”. The four indicators reset. Noor submits Kakashi while Jay is still choosing. Everyone sees “Noor wins” and Kakashi immediately. No losing guesses appear in the recap.

## Interaction and layout

Reuse the Unmasked grid, series headings, name labels, image fallbacks and button behaviour. Keep the same DOM nodes and scroll position across turns. A normal tap or keyboard activation toggles local elimination, again to undo. Preserve local eliminations until rematch, even through refresh. Never transmit these marks. Known misses are tracked independently, so restoring a portrait cannot spend another turn on a proven miss.

**Guessing is explicit.** “Make a guess” enters selection mode. Change the action bar to “Choose a character” and “Cancel”. Tapping a portrait now previews it with the existing selection highlight. A second selection replaces the first. Show “Guess [name]” with the portrait in the action bar. Only confirmation submits. Allow a manually dimmed portrait to be selected, with no change to notes on cancel. Explain why previously missed targets cannot be resubmitted. Escape or Cancel exits without spending a guess. No long press, double tap or modal for routine actions.

**Desktop.** Slim header with Trace, room code, turn and room menu. Below it, a wide board on the left and a sticky 300–340 px column on the right. In order, show the latest clue with direction and portrait, earlier clues, the player list and the contextual action. Keep history compact and expandable so actions stay accessible. For the giver, replace the board with the comparison picker after locking, keeping the private answer in view. Provide a way to inspect the original board.

**Phone and narrow windows.** Switch to one column when the board and sidebar cannot fit. Keep the current clue and a four-slot status strip in a compact sticky header. Label the giver in the clue row. Use a two-by-two status layout if names need space. The board scrolls beneath. Put the primary action above the bottom safe area, with matching content padding so the last row stays reachable. Open earlier clues in a dismissible sheet. Keep focus and scroll position on return. Test at 320, 390, 768 and 1440 px widths and in landscape.

| Indicator | Display |
| --- | --- |
| Clue giver | Name and “Giving clues”, separate from the guess count |
| Awaiting first clue | Neutral dash and “Waiting” |
| Guess available | Hollow circle and “Thinking” |
| Sending | Local pending state only, confirmation disabled |
| Wrong | Muted name, red X and accessible “Incorrect this turn” |
| Reconnecting | Connection icon, preserving any accepted result |
| Winner | Check and “Winner” in the reveal |

Keep roster order fixed. Mark “You”, distinguish duplicate names with stable seat numbers and offer full names on focus or tap. Display “2 of 4 guessed”. Never broadcast the selected portrait, typing, pending guesses or private feedback.

### Visual system and motion

- Reuse the existing dark surfaces, system font, coral primary action, 8/14 px radii, icons, spacing and easing from src/styles.css. Keep the character art dominant. Use one filled action per view. Reserve a distinct red for misses. Pair colour with text or shape.
- Use an 8 px spacing rhythm, 16 px mobile gutters and 24 px desktop gutters. Use at least 44 px touch targets for actions. Maintain visible focus, readable labels and keyboard navigation. Announce new clues, turn changes and the winner through a live region. Avoid reading private feedback on other clients.
- Reuse the existing .card.is-out effect unchanged. Fade a new clue in over 160 ms with 4 px of movement. Fade status changes over 120 ms. Reveal the winning portrait over 220 ms, with winner text visible immediately. Respect reduced motion. No pulsing indicators, layout jumps, confetti, decorative gradients or repeated entrance animations.
- Reserve image dimensions. Use existing thumbnails and fallbacks. Update affected nodes only. Never delay a guess or reveal for image loading. Close any open sheet or pending selection on victory and focus the result heading.

## Results and replay

Show “[Name] wins”, the portrait, character name, series, clue count and optional clue recap. For solo play use “Solved in [n] clues”. Award one win to the correct guesser, no points to the giver. Keep scores in the room only. The host can start a fresh round or return to the lobby. Suggest rotating the giver in seating order and show the next giver before starting. Allow the host to keep or change them. Reset marks, misses, selections and clue history on rematch.

## Engineering plan

1. Extract the existing grid rendering, .is-out styling and toggleEliminated behaviour from src/ui/room.ts and src/game/session.ts into shared helpers. Preserve Unmasked behaviour and test it first.
2. Add a separate Trace rules module and typed messages. The current src/game/room.ts assumes one host and one guest. Use a roster keyed by stable seat IDs for Trace. Reuse the board generator, category data, invite UI and room styling. Keep game-specific rules isolated.
3. Use a trusted server for Trace submissions so a competing host cannot inspect the answer or guesses. The existing PeerJS host model alone cannot provide this guarantee. A small room service can serialize commands per room, retain short-lived private state and push public updates to connected clients. Keep Unmasked on its existing transport. Verify deployment support for live connections before choosing the service.
4. Public state contains room settings, roster, board, giver, phase, round, turn, revision, sent clues, statuses and scores. Add the winner and answer only on reveal. Keep the target private to the authority and giver, individual misses private to the authority and their owner. Exclude sensitive values from URLs, analytics, logs and shared snapshots. Expire abandoned rooms.
5. Validate seat, role, phase, round, turn, candidate and submission ID. Process each guess once. Check correctness before checking all-missed completion. Resolve simultaneous hits by server receipt order. A retry returns the existing result. Reject stale commands without spending a guess. Prevent guessing before the clue, repeated attempts and submitting as another seat.
6. Restore the seat and authoritative state after refresh. Save notes locally per room, round and seat. On connection loss reserve the seat for 30 seconds. Let others continue guessing. If an outstanding guesser times out, remove them from the active count and recheck turn completion. Never award a default win. If the giver or last guesser times out, return to lobby without a point. Transfer host controls to the longest-connected remaining player if necessary. Explicit departure skips the grace period.

## Release checks

- Test 2, 3, 4 and 5 connected players, a rejected sixth, mid-round joins, a non-host giver and two simultaneous attempts at the last seat.
- Test one guess per turn, all misses, first and last submission wins, racing correct guesses, double-clicks, lost acknowledgements and stale messages after rematch.
- Inspect every client's received data for leaks, including a host who guesses. Check that wrong answers never appear in other clients' state, traffic or recap.
- Verify local notes survive clues and reconnects, reset on rematch and never alter other boards. Test giver and guesser disconnections in every phase.
- Test touch, keyboard, screen readers, reduced motion, long names, slow images and five devices with a large mixed-series board. Check that turn updates preserve scroll, focus and card positions. Re-run Unmasked's existing tests and play a two-device round.
