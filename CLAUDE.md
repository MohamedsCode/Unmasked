# Project instructions

## UI work: read docs/UI.md first

Before changing or adding anything visible (screens, panels, buttons, sliders, tiles, animation, wording), read [docs/UI.md](docs/UI.md) and build from [src/ui/kit.ts](src/ui/kit.ts). Unmasked is the reference design, and every game must match it.

`npm test` enforces the rules (`src/ui/kit.test.ts`). Don't weaken that test to make a change pass. Fix the change, or extend the kit.

## Reuse before you make anything new

Before adding any button, control, panel, color or animation, check `docs/UI.md` and `src/ui/kit.ts` for one that already does the job, and use it exactly as it is. Uniformity and consistency come before novelty.

- Never invent a new variant (a new color, size or style) of something the site already has. For example, any button that leaves or ends something is the existing red Leave button (`leaveButton()` / `lobbyLeave()`), not a new red.
- If nothing fits, add the new part to the kit, built the Unmasked way and documented in `docs/UI.md`, and say so in your reply. Don't style it inside one game.
