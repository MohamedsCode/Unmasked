export interface Character {
  /** Stable id, unique within its category. Sent over the wire, so never rename. */
  id: string;
  name: string;
  /** Image URL. Optional: cards fall back to initials. */
  image?: string;
}

export interface Category {
  /** Stable id. Sent over the wire, so never rename. */
  id: string;
  name: string;
  characters: Character[];
}
