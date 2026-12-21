const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** A duration in words, e.g. "30 seconds", "2 minutes", "2 minutes 30 seconds". */
export function spellDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  const words = [Math.floor(total / 60) && part(Math.floor(total / 60), 'minute'), total % 60 && part(total % 60, 'second')];
  return words.filter(Boolean).join(' ') || '0 seconds';
}
