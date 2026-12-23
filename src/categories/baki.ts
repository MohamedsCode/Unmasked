import type { Category } from './types';
import { fandomImage } from './images.js';

const fandom = (path: string) => fandomImage('baki', path);

// The 50 most popular Baki characters: AniList favourites across the anime
// (Grappler Baki through Baki-Dou) in that order, then the characters with the
// largest pages on the Baki Fandom wiki, which is also where the portraits come
// from (mostly the newer anime's profile shots).
const list: [id: string, name: string, imagePath: string][] = [
  ['baki', 'Baki Hanma', 'e/e7/Baki_profile.png'],
  ['yujiro', 'Yujiro Hanma', 'a/a6/Yujiro_profile.png'],
  ['hanayama', 'Kaoru Hanayama', 'f/fd/Hanayama2_profile.png'],
  ['oliva', 'Biscuit Oliva', 'f/f7/Oliva_profile.png'],
  ['jack', 'Jack Hanma', 'b/bd/Jack_profile.png'],
  ['retsu', 'Retsu Kaioh', 'e/e8/Retsu_profile.png'],
  ['doppo', 'Doppo Orochi', '8/8d/Doppo_profile.png'],
  ['ozma', 'Barack Ozma', '6/68/Ozma_anime.png'],
  ['musashi', 'Musashi Miyamoto', 'b/bf/Musashi_miyamoto_profile.jpg'],
  ['pickle', 'Pickle', '2/2a/Pickle_anime_profile.jpg'],
  ['doyle', 'Hector Doyle', '1/19/Doyle_profile.png'],
  ['guevaru', 'Jun Guevaru', '4/42/Guevaru_profile.png'],
  ['dorian', 'Dorian', '1/1b/Dorian_profile.png'],
  ['shibukawa', 'Gouki Shibukawa', '9/97/Shibukawa_profile.png'],
  ['katsumi', 'Katsumi Orochi', '1/13/Katsumi_profile.png'],
  ['shiba', 'Chiharu Shiba', 'd/d7/Chiharu_profile.png'],
  ['alai-jr', 'Mohammad Alai Jr.', 'a/a2/Alai_jr_profile.png'],
  ['kozue', 'Kozue Matsumoto', '1/1c/Kozue_profile.png'],
  ['motobe', 'Izo Motobe', '1/12/Motobe_profile.png'],
  ['spec', 'Spec', '0/04/Spec_profile.png'],
  ['gaia', 'Gaia', 'a/af/Gaia_profile.png'],
  ['emi', 'Emi Akezawa', '4/40/Emi_profile.png'],
  ['yuichiro', 'Yuichiro Hanma', '0/04/Yuichiro_profile_color.jpg'],
  ['kureha', 'Kureha Shinogi', '3/35/Kureha_profile.png'],
  ['tokugawa', 'Mitsunari Tokugawa', '8/8d/Mitsunari_profile.png'],
  ['sikorsky', 'Sikorsky', '9/9f/Sikrosky_profile.png'],
  ['kaku', 'Kaku Kaioh', '9/9b/Kaioh_kaku_profile.png'],
  ['alai', 'Mohammad Alai', '9/9e/Alai_profile.png'],
  ['shinogi', 'Kosho Shinogi', '0/03/Kosho_profile.png'],
  ['iron-michael', 'Iron Michael', '9/96/Michael_profile.png'],
  ['jaku', 'Jaku Kaioh', 'd/d2/Kaioh_jyaku_profile.png'],
  ['kato', 'Kiyosumi Kato', '3/3d/Katou_profile.png'],
  ['yanagi', 'Ryuko Yanagi', 'c/cf/Yanagi_profile.png'],
  ['strydum', 'Gerry Strydum', 'b/b6/Strydum_profile.png'],
  ['chakovsky', 'Yuri Chakovsky', '8/82/Yuri_profile.png'],
  ['shobun', 'Shobun Ron', 'a/a6/Ron_profile_e_e.png'],
  ['igari', 'Kanji Igari', 'd/d6/Igari2_profile.png'],
  ['suedou', 'Atsushi Suedou', '4/46/Suedo_profile.png'],
  ['toba', 'Mount Toba', '5/53/Toba_profile.png'],
  ['sukune', 'Nomi no Sukune II', '0/0e/Nomi_no_Sukune_II.png'],
  ['ryu', 'Ryu Kaioh', 'f/f0/Ryu_profile.png'],
  ['gallen', 'Alexander Gallen', 'f/fd/Gallen_profile.png'],
  ['yasha-zaru', 'Yasha-Zaru', '2/2c/Yasha-zaru_profile.png'],
  ['kurokawa', 'Kurokawa', '4/47/Kurokawa_profile.png'],
  ['kuriyagawa', 'Hitoshi Kuriyagawa', 'f/fd/Kuriyagawa_profile.png'],
  ['regan', 'Andreas Regan', '2/2c/Regan_profile.png'],
  ['atlas', 'Sam Atlas', '3/35/Sam_atlas_profile.jpg'],
  ['shunsei', 'Shunsei Kaku', '8/84/Shunsei_profile_e_e.png'],
  ['maria', 'Maria', '1/18/Maria_profile.png'],
  ['eiichi', 'Eiichi Akezawa', '6/62/Eiichi_profile.png'],
];

export const baki: Category = {
  id: 'baki',
  name: 'Baki',
  characters: list.map(([id, name, path]) => ({ id, name, image: fandom(path) })),
};
