/**
 * Matchup shows portraits much larger than the other games, so it asks wiki
 * image services for a bigger version where the URL allows it. If that fails
 * to load, the card falls back to the normal image (see ui/matchup.ts).
 */
const LARGE = 600;

export function large(url: string | undefined): string {
  if (!url) return '';
  return url.replace(/scale-to-width-down\/\d+/, `scale-to-width-down/${LARGE}`);
}
