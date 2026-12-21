export function toggleMark(set: Set<string>, characterId: string) {
  if (!set.delete(characterId)) set.add(characterId);
}
