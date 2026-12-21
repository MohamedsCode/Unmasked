import type { Category } from './types';
import { fandomImage } from './images.js';

const fandom = (path: string) => fandomImage('shingekinokyojin', path);

// The 50 most favourited Attack on Titan characters on AniList (across every
// season), in that order. Portraits are the anime versions from the Attack on
// Titan Fandom wiki.
const list: [id: string, name: string, imagePath: string][] = [
  ['levi', 'Levi Ackerman', 'b/b1/Levi_Ackermann_%28Anime%29_character_image.png'],
  ['eren', 'Eren Yeager', 'a/a1/Eren_Jaeger_%28Anime%29_character_image.png'],
  ['mikasa', 'Mikasa Ackerman', '4/4f/Mikasa_Ackermann_%28Anime%29_character_image.png'],
  ['armin', 'Armin Arlert', '0/0f/Armin_Arlert_artwork.png'],
  ['hange', 'Hange Zoë', 'e/e4/Hange_Zo%C3%AB_%28Anime%29_character_image.png'],
  ['erwin', 'Erwin Smith', 'd/de/Erwin_Smith_%28Anime%29_character_image.png'],
  ['gabi', 'Gabi Braun', '4/46/Gabi_Braun_%28Anime%29_character_image.png'],
  ['sasha', 'Sasha Blouse', '0/0a/Sasha_Braus_%28Anime%29_character_image.png'],
  ['reiner', 'Reiner Braun', '6/6d/Reiner_Braun_%28Anime%29_character_image.png'],
  ['jean', 'Jean Kirstein', '3/38/Jean_Kirschtein_%28Anime%29_character_image.png'],
  ['annie', 'Annie Leonhart', '6/66/Annie_Leonhart_%28Anime%29_character_image.png'],
  ['historia', 'Historia Reiss', '6/65/Historia_Reiss_%28Anime%29_character_image.png'],
  ['zeke', 'Zeke Yeager', '4/40/Zeke_Jaeger_%28Anime%29_character_image.png'],
  ['pieck', 'Pieck Finger', '7/73/Pieck_Finger_%28Anime%29_character_image.png'],
  ['ymir', 'Ymir', '4/43/Ymir_%28Anime%29_character_image.png'],
  ['connie', 'Connie Springer', '3/37/Conny_Springer_%28Anime%29_character_image.png'],
  ['falco', 'Falco Grice', '5/5a/Falco_Grice_%28Anime%29_character_image.png'],
  ['yelena', 'Yelena', '4/45/Yelena_%28Anime%29_character_image.png'],
  ['floch', 'Floch Forster', '3/3b/Floch_Forster_%28Anime%29_character_image.png'],
  ['bertolt', 'Bertolt Hoover', '5/56/Bertholdt_Hoover_%28Anime%29_character_image.png'],
  ['kenny', 'Kenny Ackerman', 'e/ee/Kenny_Ackermann_%28Anime%29_character_image.png'],
  ['pixis', 'Dot Pixis', '0/0f/Dot_Pyxis_%28Anime%29_character_image.png'],
  ['petra', 'Petra Ral', '5/5f/Petra_Rall_%28Anime%29_character_image.png'],
  ['grisha', 'Grisha Yeager', '3/33/Grisha_Jaeger_%28Anime%29_character_image.png'],
  ['hitch', 'Hitch Dreyse', '4/4b/Hitch_Dreyse_%28Anime%29_character_image.png'],
  ['marco', 'Marco Bott', '9/9a/Marco_Bodt_%28Anime%29_character_image.png'],
  ['hannes', 'Hannes', '0/09/Hannes_%28Anime%29_character_image.png'],
  ['porco', 'Porco Galliard', '0/0c/Porco_Galliard_%28Anime%29_character_image.png'],
  ['carla', 'Carla Yeager', '3/3d/Carla_Jaeger_%28Anime%29_character_image.png'],
  ['niccolo', 'Niccolo', '2/28/Nicolo_%28Anime%29_character_image.png'],
  ['keith', 'Keith Shadis', '6/68/Keith_Sadies_%28Anime%29_character_image.png'],
  ['onyankopon', 'Onyankopon', 'a/a8/Onyankopon_%28Anime%29_character_image.png'],
  ['ymir-fritz', 'Ymir Fritz', '0/03/Ymir_Fritz_%28Anime%29_character_image.png'],
  ['mike', 'Mike Zacharias', '5/5e/Miche_Zacharius_%28Anime%29_character_image.png'],
  ['isabel', 'Isabel Magnolia', '8/8f/Isabel_Magnolia_%28Anime%29_character_image.png'],
  ['rico', 'Rico Brzenska', 'f/f7/Rico_Brzenska_%28Anime%29_character_image.png'],
  ['colt', 'Colt Grice', '0/01/Colt_Grice_%28Anime%29_character_image.png'],
  ['nanaba', 'Nanaba', 'c/cb/Nanaba_%28Anime%29_character_image.png'],
  ['marlo', 'Marlo Freudenberg', '6/63/Marlo_Freudenberg_%28Anime%29_character_image.png'],
  ['moblit', 'Moblit Berner', '5/59/Moblit_Berner_%28Anime%29_character_image.png'],
  ['kruger', 'Eren Kruger', 'e/e0/Eren_Kruger_%28Anime%29_character_image.png'],
  ['furlan', 'Furlan Church', '7/76/Furlan_Church_%28Anime%29_character_image.png'],
  ['frieda', 'Frieda Reiss', '0/05/Frieda_Reiss_%28Anime%29_character_image.png'],
  ['magath', 'Theo Magath', '1/11/Theo_Magath_%28Anime%29_character_image.png'],
  ['willy', 'Willy Tybur', '5/5e/Willy_Tybur_%28Anime%29_character_image.png'],
  ['zofia', 'Zofia', 'e/ef/Zofia_%28Anime%29_character_image.png'],
  ['mina', 'Mina Carolina', '9/9a/Mina_Carolina_%28Anime%29_character_image.png'],
  ['nifa', 'Nifa', '7/79/Nifa_%28Anime%29_character_image.png'],
  ['kaya', 'Kaya', 'f/f1/Kaya_%28Anime%29_character_image.png'],
  ['artur', 'Artur Blouse', '9/98/Artur_Braus_%28Anime%29_character_image.png'],
];

export const aot: Category = {
  id: 'aot',
  name: 'Attack on Titan',
  characters: list.map(([id, name, path]) => ({ id, name, image: fandom(path) })),
};
