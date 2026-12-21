import { lookupCharacter, type Character } from '../categories';
import { esc, initials } from './util';

export function fillGrid(grid: HTMLElement, cards: Map<string, HTMLButtonElement>, board: string[]) {
  grid.onkeydown = event => {
    if (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)) return;
    const current = event.target as HTMLButtonElement;
    const visible = [...cards.values()].filter(c => !c.hidden && !c.disabled);
    const index = visible.indexOf(current);
    if (index === -1) return;
    const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
    const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown';
    const ahead = forward ? visible.slice(index + 1) : visible.slice(0,index).reverse();
    const target = vertical ? ahead.find(c => c.offsetLeft === current.offsetLeft) : ahead[0];
    if (target) {
      event.preventDefault();
      target.focus();
    }
  };
  const chars = board.map(lookupCharacter).filter((c) => !!c);
  const mixed = new Set(chars.map((c) => c.category.id)).size > 1;
  const frag = document.createDocumentFragment();
  let lastCat = '';
  for (const c of chars) {
    if (mixed && c.category.id !== lastCat) {
      lastCat = c.category.id;
      const head = document.createElement('p');
      head.className = 'grid-group label';
      head.textContent = c.category.name;
      frag.append(head);
    }
    const el = document.createElement('button');
    el.className = 'card';
    el.dataset.id = c.key;
    el.title = c.name;
    el.setAttribute('aria-label', c.name);
    el.innerHTML = `${portraitInner(c)}<span class="card-name">${esc(c.name)}</span>`;
    cards.set(c.key, el);
    frag.append(el);
  }
  grid.replaceChildren(frag);
}

export function portraitInner(c: Character): string {
  const img = c.image
    ? `<img src="${esc(c.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`
    : '';
  return `<span class="portrait"><span class="initials" aria-hidden="true">${esc(initials(c.name))}</span>${img}</span>`;
}
