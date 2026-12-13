import type { Category } from './types';

/**
 * Images are hotlinked from the Jujutsu Kaisen Fandom wiki (each character's
 * main page image). The page sends no Referer (see index.html), which the
 * wiki's CDN requires. Images are requested pre-scaled to keep the grid light.
 */
const fandom = (path: string) =>
  `https://static.wikia.nocookie.net/jujutsu-kaisen/images/${path}/revision/latest/scale-to-width-down/240`;

const list: [id: string, name: string, imagePath: string][] = [
  ['gojo', 'Satoru Gojo', 'e/ef/Satoru_Gojo_%28Anime_2%29.png'],
  ['itadori', 'Yuji Itadori', '3/35/Yuji_Itadori_%28Anime_4%29.png'],
  ['megumi', 'Megumi Fushiguro', '6/6e/Megumi_Fushiguro_%28Anime_4%29.png'],
  ['nobara', 'Nobara Kugisaki', 'd/dd/Nobara_Kugisaki_%28Anime_2%29.png'],
  ['sukuna', 'Ryomen Sukuna', '0/07/Sukuna_%28Full%29.png'],
  ['geto', 'Suguru Geto', 'c/c2/Suguru_Geto_%28Prequel_Anime%29.png'],
  ['nanami', 'Kento Nanami', 'b/b0/Kento_Nanami_%28Anime%29.png'],
  ['maki', 'Maki Zenin', '2/2c/Maki_Zen%27in_%28Anime_4%29.png'],
  ['inumaki', 'Toge Inumaki', 'c/cb/Toge_Inumaki_%28Anime_2%29.png'],
  ['panda', 'Panda', '4/4f/Panda_%28Anime_3%29.png'],
  ['yuta', 'Yuta Okkotsu', 'e/e6/Yuta_Okkotsu_%28Anime_2%29.png'],
  ['todo', 'Aoi Todo', '7/79/Aoi_Todo_%28Anime%29.png'],
  ['toji', 'Toji Fushiguro', 'd/db/Toji_Fushiguro_%28Anime%29.png'],
  ['mahito', 'Mahito', '4/4e/Mahito_%28Anime%29.png'],
  ['choso', 'Choso', 'c/c6/Choso_%28Anime_3%29.png'],
  ['kenjaku', 'Kenjaku', '2/2b/Kenjaku_%28Anime%29.png'],
  ['kashimo', 'Hajime Kashimo', '0/02/Hajime_Kashimo_%28Anime%29.png'],
  ['higuruma', 'Hiromi Higuruma', '6/62/Hiromi_Higuruma_%28Anime%29.png'],
  ['hakari', 'Kinji Hakari', 'c/cf/Kinji_Hakari_%28Anime%29.png'],
  ['yuki', 'Yuki Tsukumo', '2/22/Yuki_Tsukumo_%28Anime_3%29.png'],
  ['meimei', 'Mei Mei', 'a/a8/Mei_Mei_%28Anime_2%29.png'],
  ['yaga', 'Masamichi Yaga', 'e/ee/Masamichi_Yaga_%28Anime_3%29.png'],
  ['shoko', 'Shoko Ieiri', 'a/af/Shoko_Ieiri_%28Anime_2%29.png'],
  ['ijichi', 'Kiyotaka Ijichi', '1/19/Kiyotaka_Ijichi_%28Anime_2%29.png'],
  ['jogo', 'Jogo', '2/29/Jogo_%28Anime%29.png'],
  ['hanami', 'Hanami', '7/76/Hanami_%28Anime%29.png'],
  ['dagon', 'Dagon', '5/5b/Dagon_%28Anime_2%29.png'],
  ['uraume', 'Uraume', '9/98/Uraume_%28Anime%29.png'],
  ['naoya', 'Naoya Zenin', '2/27/Naoya_Zenin_%28Anime%29.png'],
  ['mai', 'Mai Zenin', '8/86/Mai_Zen%27in_%28Anime_4%29.png'],
  ['kamo', 'Noritoshi Kamo', 'd/d5/Noritoshi_Kamo_%28Anime%29.png'],
  ['momo', 'Momo Nishimiya', '9/98/Momo_Nishimiya_%28Anime%29.png'],
  ['miwa', 'Kasumi Miwa', '6/64/Kasumi_Miwa_%28Anime%29.png'],
  ['mechamaru', 'Mechamaru', 'e/ea/Kokichi_Muta_%28Anime%29.png'],
  ['gakuganji', 'Yoshinobu Gakuganji', '3/3c/Yoshinobu_Gakuganji_%28Anime%29.png'],
  ['ino', 'Takuma Ino', '9/9a/Takuma_Ino_%28Anime_2%29.png'],
  ['rika', 'Rika Orimoto', 'e/e3/Rika_Orimoto_%28Anime%29.png'],
  ['junpei', 'Junpei Yoshino', '0/01/Junpei_Yoshino_%28Anime%29.png'],
  ['utahime', 'Utahime Iori', 'b/b0/Utahime_Iori_%28Anime_2%29.png'],
  ['kirara', 'Kirara Hoshi', '2/21/Kirara_Hoshi_%28Anime%29.png'],
  ['ishigori', 'Ryu Ishigori', '0/0d/Ryu_Ishigori_%28Anime%29.png'],
  ['uro', 'Takako Uro', '8/84/Takako_Uro_%28Anime%29.png'],
  ['takaba', 'Fumihiko Takaba', '5/5f/Fumihiko_Takaba_%28Anime%29.png'],
  ['hana', 'Hana Kurusu', 'd/df/Hana_Kurusu_%28Volume_24%29.png'],
  ['yorozu', 'Yorozu', '7/7d/Yorozu.png'],
  ['naobito', 'Naobito Zenin', '1/17/Naobito_Zenin_%28Anime_2%29.png'],
  ['kusakabe', 'Atsuya Kusakabe', '9/9f/Atsuya_Kusakabe_%28Anime_2%29.png'],
  ['miguel', 'Miguel', '8/8e/Miguel_%28Anime%29.png'],
  ['riko', 'Riko Amanai', '9/94/Riko_Amanai_%28Anime%29.png'],
  ['mahoraga', 'Mahoraga', '6/65/Mahoraga_%28Anime_2%29.png'],
];

export const jjk: Category = {
  id: 'jjk',
  name: 'Jujutsu Kaisen',
  characters: list.map(([id, name, path]) => ({ id, name, image: fandom(path) })),
};
