import type { Category } from './types';
import { fandomImage } from './images.js';

const fandom = (path: string) => fandomImage('kenganashura', path);

// The 30 most popular Kengan Ashura characters: AniList favourites across the
// anime's seasons, in that order, with Nogi, Lihito and Hollis Kure filling the
// last spots. Portraits are anime stills from the Kengan Fandom wiki.
const list: [id: string, name: string, imagePath: string][] = [
  ['ohma', 'Ohma Tokita', '2/21/Tokita_Ohma_%28anime%29.png'],
  ['cosmo', 'Cosmo Imai', 'a/a4/Imai_Cosmo_%28Anime%29.png'],
  ['yamashita', 'Kazuo Yamashita', '3/32/Yamashita_Kazuo_%28Anime%29.png'],
  ['gaolang', 'Gaolang Wongsawat', '3/3a/Gaolang_Anime_2.jpg'],
  ['karura', 'Karura Kure', 'e/eb/Kure_Karla_Anime.jpg'],
  ['raian', 'Raian Kure', '2/24/Kure_Raian_%28Anime%29.png'],
  ['kaede', 'Kaede Akiyama', '8/85/Akiyama_Kaede_%28anime%29.png'],
  ['sekibayashi', 'Jun Sekibayashi', '8/80/Sekibayashi_Jun_%28Anime%29.png'],
  ['kanoh', 'Agito Kanoh', '0/03/Kanoh_Agito_Anime.jpg'],
  ['saw-paing', 'Saw Paing Yoroizuka', 'e/e8/Yoroizuka_Saw_Paing_%28Anime%29.png'],
  ['kiryu', 'Setsuna Kiryu', '6/60/Kiryu_Setsuna_%28anime%29.png'],
  ['kuroki', 'Gensai Kuroki', '8/8c/Kuroki_gensai_anime.jpg'],
  ['hanafusa', 'Hajime Hanafusa', '4/4c/Hanafusa_Hajime_%28Anime%29.png'],
  ['wakatsuki', 'Takeshi Wakatsuki', '8/89/Wakatsuki_Takeshi_Anime.png'],
  ['gizenga', 'Muteba Gizenga', '1/1c/Muteba_Gizenga_%28Anime%29.png'],
  ['hatsumi', 'Sen Hatsumi', '2/25/Hatsumi_Sen_%28Anime%29.png'],
  ['niko', 'Niko Tokita', 'd/d5/Anime_Niko.jpg'],
  ['mikazuchi', 'Rei Mikazuchi', '6/68/Mikazuchi_Rei_Anime.png'],
  ['himuro', 'Ryo Himuro', 'e/ec/Himuro_Ryo_Anime.jpg'],
  ['seishu', 'Akoya Seishu', '7/79/Akoya_Seishu_%28Anime%29.png'],
  ['okubo', 'Naoya Okubo', 'c/c7/Okubo_Naoya_%28anime%29.png'],
  ['tyson', 'Jerry Tyson', 'd/dc/Jerry_Tyson_Anime.png'],
  ['julius', 'Julius Reinhold', '8/82/Julius_Reinhold_%28Anime%29.png'],
  ['robinson', 'Mokichi Robinson', '1/1e/Mokichi_Robinson_%28Anime%29.png'],
  ['metsudo', 'Metsudo Katahara', '3/31/Metsudo-katahara-1.jpg'],
  ['kaneda', 'Suekichi Kaneda', '7/75/Kaneda_Suekichi_%28Anime%29.png'],
  ['meguro', 'Masaki Meguro', '5/52/Meguro_Masaki_%28Anime%29.png'],
  ['nogi', 'Hideki Nogi', '7/77/Nogi_Hideki_%28anime%29.png'],
  ['lihito', 'Lihito', '9/91/Rihito_%28Anime%29.png'],
  ['hollis', 'Hollis Kure', '5/59/Hollis-kure-1.jpg'],
];

export const kenganAshura: Category = {
  id: 'kengan-ashura',
  name: 'Kengan Ashura',
  characters: list.map(([id, name, path]) => ({ id, name, image: fandom(path) })),
};
