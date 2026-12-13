/**
 * Image URL helpers for wiki-hosted character art. All are hotlinked; the page
 * sends no Referer (see index.html), which Fandom's CDN requires.
 */

/** A Fandom wiki image, pre-scaled to 240px wide. `path` is e.g. "e/ef/File_Name.png". */
export const fandomImage = (wiki: string, path: string) =>
  `https://static.wikia.nocookie.net/${wiki}/images/${path}/revision/latest/scale-to-width-down/240`;
