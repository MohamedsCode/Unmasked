# Unmasked and Trace developer notes

A two-player character guessing game. Each player secretly picks a character, then players ask each other questions out loud and grey out characters on their own board. The two browsers connect directly over WebRTC (PeerJS). PeerJS's free public broker is used only for the initial handshake.

## Develop

```sh
npm install
npm run dev      # local dev server
npm test         # game-rule unit tests
npm run build    # type-check + production build into dist/
```

To test locally, open two browser windows. Use a private window for the second one, because each tab keeps its own session.

## Locking a game

To hide a game from players, set it to `true` in `LOCKED` in `src/games.ts`. Its hub card then shows a lock instead of Play, and any link to it, invite links included, goes back to the hub without loading the game. Set it back to `false` to open it again.

## Trace

Open `/?game=trace` in separate browser sessions. Create a room and share the link or four-letter code with up to four other people. Trace uses PeerJS data channels for every game action. No room database, API or storage credentials are required. Direct WebRTC connections can expose network addresses to peers.

The host registers a room peer ID and manages settings, seats, scores and the public board. Guests connect with individual peer IDs. When a guest gives clues, other guests open a separate channel directly to that player. The host uses its existing channel to the clue giver. The secret stays in the clue giver's session storage until reveal. The clue giver receives guesses, rejects duplicate submissions and sends the host only public verdicts. The first correct submission processed by that browser wins. This assumes trusted friends using the normal client. A modified client can cheat.

Refresh in the same tab to reconnect. Active peers exchange heartbeats and reserve disconnected seats for about 30 seconds. A departing host hands the room to the next player. Losing the clue giver ends the round. If everyone leaves, no server retains a room. Use fresh tabs for testing since duplicating a tab can copy its session.

See `src/net/rooms.ts` for transport (shared with Lineup), `src/trace/protocol.ts` for wire validation and verdicts, `src/trace/client.ts` for session management and `src/trace/rules.ts` for game rules. Both games use `src/ui/grid.ts` and `src/game/marks.ts`.

## Lineup

Open `/?game=lineup`. Lineup has 2–4 players (the Judge plus up to three guessers) and uses the same PeerJS room setup as Trace: the host's browser holds the room and runs the rules, and everyone else connects only to the host.

Each round, everyone gets the same random word and 6–10 cards, and orders them at the same time. Guessers get 2 minutes and the Judge gets 2:30. A lineup stays in its player's browser until everyone is ready or out of time. Only then does it go to the host, which reveals them all at once. The host sends one reveal time on its own clock, and each browser works out its offset from the host's pings, so the cards flip in step on every screen.

- `src/lineup/prompts.ts`: the words, their end labels and which end is flattering. Add a word by appending to the list. Don't reorder them, because their index is sent between players.
- `src/lineup/rules.ts`: phases, dealing, scoring and timing, plus the protected characters (Yuta, Sukuna and Yoru always sit at the flattering end and can't be moved). Unit tested.
- `src/lineup/protocol.ts`: wire validation and what the host shares.
- `src/lineup/client.ts`: connections, the clock offset and submitting when time is up.
- `src/ui/lineup.ts`: the screens, including drag, tap and keyboard ordering, and the reveal.

## Bluff

Open `/?game=bluff`. Bluff has 3–6 players and uses the same PeerJS room setup as Lineup: the host's browser holds the room and runs the rules.

Everyone but one player (the impostor) gets the same secret character. Players give one-word clues out loud in a random order, discuss, and vote in secret; the vote starts once a majority is ready. A caught impostor gets 45 seconds to guess the character and steal the win. Characters come from each selected series' top 30.

The host sends everyone the public state and each player only their own role, so the impostor's browser never receives the character. The secret, the impostor and the votes stay out of the public state until the round reaches them. The host's own browser does hold them, so like the other games this assumes friends playing on the normal site. If the host leaves mid-round, the next host can't know who the impostor was, so that round is cancelled.

- `src/bluff/pool.ts`: each series' top 30 (Overwatch and Deadlock hand-picked).
- `src/bluff/rules.ts`: phases, roles, turns, voting, ties, the final guess and scoring. Unit tested.
- `src/bluff/protocol.ts`: wire validation, the public state and the private role.
- `src/bluff/timing.ts`: the animation timings, tested against the phase lengths.
- `src/bluff/client.ts` and `src/ui/bluff.ts`: connections and screens.

## Deploy (Vercel)

Import the repo in Vercel. It detects Vite automatically (build: `npm run build`, output: `dist`).

To enable the games-played count, connect an Upstash Redis database and set these server-side Production environment variables in Vercel before deploying:

- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` from the database.
- `GAMES_ADMIN_PASSWORD` to a strong, unique password.

Open `/api/games-played` over HTTPS and sign in as `admin` to see the total. Each round counts when the host starts play with both players connected, including rematches. Tracking starts with the configured deployment. The count is based on reports from hosts' browsers, so it can miss reports when the server is unreachable and can be inflated by fabricated reports.

## Adding a category

1. Create `src/categories/<name>.ts` exporting a `Category`. Use `jjk.ts` as the template.
2. Add it to the `categories` array in `src/categories/index.ts`.

In the lobby the host can turn any mix of categories on and set how many characters are on the board. The total is split evenly across the chosen categories (see `src/game/board.ts`), and a fresh random board is drawn every round. Character and category `id`s are sent between players, so don't rename them after release.

Current categories: Jujutsu Kaisen (50), Chainsaw Man (30), Naruto (50), Bleach (50), Demon Slayer (49), One Piece (50), Frieren (50), Hunter x Hunter (40), Attack on Titan (50), Marvel (50), Overwatch (all 55 heroes), Deadlock (all 44 heroes).

Bleach, Demon Slayer, One Piece, Frieren, Hunter x Hunter, and Marvel portraits are 240px-wide WebP files in `public/characters/<category-id>/`, named by character ID. Other categories use Fandom or deadlock.wiki images. The page sends no `Referer` header (see `index.html`), because Fandom's image CDN rejects requests carrying a referrer from another site. Use `fandomImage()` in `src/categories/images.ts` for 240px-wide Fandom images.

## How it fits together

- `src/game/room.ts`: pure game rules (phases, joining, locking in, reveal). Unit tested.
- `src/game/session.ts`: one player's seat. The host's browser holds the room and sends it to the guest. Each player's secret pick stays in their own browser until the reveal. Everything is saved to `sessionStorage`, so a refresh reconnects automatically.
- `src/net/links.ts`: PeerJS wrappers. The host registers the lobby code as its peer id.
- `src/ui/`: home and room screens. Shared UI parts are in `src/ui/kit.ts`. Read `docs/UI.md` before any UI change.
