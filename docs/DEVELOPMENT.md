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

## Trace

Open `/?game=trace` and create a room. Invite up to four other people with the link or code. Each tab has its own private seat token in session storage. For testing, use fresh tabs or browser contexts rather than duplicating an existing player tab.

Vite dev and preview serve `/api/trace` with an in-memory store. Restarting Vite clears these rooms. Production uses the Vercel function in `api/trace.ts`. It requires both `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` on the server with permission to read and run the atomic update script. The existing stats database can be reused. Never expose these values through VITE-prefixed variables.

Trace stores active rooms under `trace:v1:` keys with a 120-second inactivity TTL. The server expires individual seats after 30 seconds without a heartbeat. Clients poll every 650 ms during guessing and every 1.2 seconds otherwise. Allow for this request volume in hosting and Redis quotas. The server serializes actions with compare-and-swap. The first correct guess committed wins. Only a player's own misses and, for the giver, the secret answer are included in that player's private response before reveal.

Rules and per-seat views live in `src/trace/rules.ts`, request handling in `src/trace/service.ts`, and the client in `src/trace/client.ts`. Both games use `src/ui/grid.ts` and `src/game/marks.ts`. Unmasked continues to use PeerJS independently of the Trace service.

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

Current categories: Jujutsu Kaisen (50), Chainsaw Man (30), Naruto (50), Bleach (50), Demon Slayer (49), One Piece (50), Frieren (50), Hunter x Hunter (40), Marvel (50), Overwatch (all 55 heroes), Deadlock (all 44 heroes).

Bleach, Demon Slayer, One Piece, Frieren, Hunter x Hunter, and Marvel portraits are 240px-wide WebP files in `public/characters/<category-id>/`, named by character ID. Other categories use Fandom or deadlock.wiki images. The page sends no `Referer` header (see `index.html`), because Fandom's image CDN rejects requests carrying a referrer from another site. Use `fandomImage()` in `src/categories/images.ts` for 240px-wide Fandom images.

## How it fits together

- `src/game/room.ts`: pure game rules (phases, joining, locking in, reveal). Unit tested.
- `src/game/session.ts`: one player's seat. The host's browser holds the room and sends it to the guest. Each player's secret pick stays in their own browser until the reveal. Everything is saved to `sessionStorage`, so a refresh reconnects automatically.
- `src/net/links.ts`: PeerJS wrappers. The host registers the lobby code as its peer id.
- `src/ui/`: home and room screens.
