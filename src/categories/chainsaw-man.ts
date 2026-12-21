import type { Category } from './types';
import { fandomImage } from './images.js';

const img = (path: string) => fandomImage('chainsaw-man', path);

/** The 30 most popular characters, roughly in order of popularity. */
const list: [id: string, name: string, imagePath: string][] = [
  ['denji', 'Denji', 'b/b0/Denji_Reze_Arc_anime_design.png'],
  ['pochita', 'Pochita', '5/54/Pochita_anime_design.png'],
  ['power', 'Power', 'a/ac/Power_anime_design_2.png'],
  ['makima', 'Makima', '5/54/Makima_Reze_Arc_anime_design.png'],
  ['aki', 'Aki Hayakawa', 'c/cb/Aki_Reze_Arc_anime_design.png'],
  ['reze', 'Reze', '8/8a/Reze_Reze_Arc_anime_design.png'],
  ['kobeni', 'Kobeni Higashiyama', '3/3c/Kobeni_Reze_Arc_anime_design.png'],
  ['himeno', 'Himeno', '9/91/Himeno_anime_design.png'],
  ['kishibe', 'Kishibe', '3/32/Kishibe_anime_design.png'],
  ['angel', 'Angel Devil', '8/8a/Angel_Devil_Reze_Arc_anime_design.png'],
  ['yoru', 'Yoru', 'c/ce/Yoru%27s_new_outfit.png'],
  ['asa', 'Asa Mitaka', '6/62/Asa_Mitaka_hunts_devils_for_the_Church.png'],
  ['quanxi', 'Quanxi', '8/80/Quanxi_infobox.png'],
  ['beam', 'Beam', 'f/fc/Beam_Reze_Arc_anime_design.png'],
  ['violence', 'Violence Fiend', '3/3c/Galgali_Reze_Arc_anime_design.png'],
  ['nayuta', 'Nayuta', '9/94/Nayuta_Part_2.png'],
  ['yoshida', 'Hirofumi Yoshida', 'd/d8/Hirofumi_Yoshida_closeup.png'],
  ['princi', 'Princi', '5/56/Princi_anime_design.png'],
  ['katana', 'Katana Man', '0/04/Katana_Man_human_anime.png'],
  ['santa', 'Santa Claus', '9/97/Santa_Claus_%28Tolka%27s_Master%29_Infobox.png'],
  ['akane', 'Akane Sawatari', 'd/dc/Akane_anime_design.png'],
  ['fami', 'Fami', 'e/e4/Volume_14_%28Textless%29.png'],
  ['yuko', 'Yuko', 'b/b5/Yuko.png'],
  ['barem', 'Barem Bridge', 'e/eb/Barem_Part_2_Profile.png'],
  ['darkness', 'Darkness Devil', '6/62/Darkness_Devil.png'],
  ['future', 'Future Devil', '6/69/Future_Devil.png'],
  ['gun', 'Gun Devil', 'e/eb/Gun_devil.png'],
  ['zombie', 'Zombie Devil', 'e/e0/Zombie_Devil_anime.png'],
  ['fox', 'Fox Devil', 'a/a9/Fox_Devil_front_view.png'],
  ['haruka', 'Haruka Iseumi', 'b/b1/Haruka.png'],
];

export const chainsawMan: Category = {
  id: 'csm',
  name: 'Chainsaw Man',
  characters: list.map(([id, name, path]) => ({ id, name, image: img(path) })),
};
