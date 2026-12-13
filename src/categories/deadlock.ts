import type { Category } from './types';

/** Hero card art from the Deadlock Wiki (deadlock.wiki), pre-scaled where the CDN offers it. */
const img = (path: string) => `https://cdn.deadlock.wiki/${path}`;

/** Every released hero (44 as of December 2026), alphabetical. */
const list: [id: string, name: string, imagePath: string][] = [
  ['abrams', 'Abrams', 'thumb/Abrams_card.png/240px-Abrams_card.png'],
  ['apollo', 'Apollo', 'thumb/Apollo_card.png/240px-Apollo_card.png'],
  ['baba', 'Baba', 'thumb/Baba_card.png/240px-Baba_card.png'],
  ['bebop', 'Bebop', 'thumb/Bebop_card.png/240px-Bebop_card.png'],
  ['billy', 'Billy', 'thumb/Billy_card.png/240px-Billy_card.png'],
  ['calico', 'Calico', 'thumb/Calico_card.png/240px-Calico_card.png'],
  ['celeste', 'Celeste', 'thumb/Celeste_card.png/240px-Celeste_card.png'],
  ['deadmandanny', 'Deadman Danny', 'thumb/Deadman_Danny_card.png/240px-Deadman_Danny_card.png'],
  ['doorman', 'The Doorman', 'thumb/The_Doorman_card.png/240px-The_Doorman_card.png'],
  ['drifter', 'Drifter', 'thumb/Drifter_card.png/240px-Drifter_card.png'],
  ['dynamo', 'Dynamo', 'thumb/Dynamo_card.png/240px-Dynamo_card.png'],
  ['graves', 'Graves', 'Graves_card.png'],
  ['greytalon', 'Grey Talon', 'thumb/Grey_Talon_card.png/240px-Grey_Talon_card.png'],
  ['haze', 'Haze', 'thumb/Haze_card.png/240px-Haze_card.png'],
  ['holliday', 'Holliday', 'thumb/Holliday_card.png/240px-Holliday_card.png'],
  ['infernus', 'Infernus', 'thumb/Infernus_card.png/240px-Infernus_card.png'],
  ['ivy', 'Ivy', 'thumb/Ivy_card.png/240px-Ivy_card.png'],
  ['kelvin', 'Kelvin', 'thumb/Kelvin_card.png/240px-Kelvin_card.png'],
  ['ladygeist', 'Lady Geist', 'thumb/Lady_Geist_card.png/240px-Lady_Geist_card.png'],
  ['lash', 'Lash', 'thumb/Lash_card.png/240px-Lash_card.png'],
  ['mcginnis', 'McGinnis', 'thumb/McGinnis_card.png/240px-McGinnis_card.png'],
  ['mina', 'Mina', 'thumb/Mina_card.png/240px-Mina_card.png'],
  ['mirage', 'Mirage', 'thumb/Mirage_card.png/240px-Mirage_card.png'],
  ['mokrill', 'Mo & Krill', 'thumb/Mo_%26_Krill_card.png/240px-Mo_%26_Krill_card.png'],
  ['nurseharrow', 'Nurse Harrow', 'thumb/Nurse_Harrow_card.png/240px-Nurse_Harrow_card.png'],
  ['paige', 'Paige', 'thumb/Paige_card.png/240px-Paige_card.png'],
  ['paradox', 'Paradox', 'thumb/Paradox_card.png/240px-Paradox_card.png'],
  ['pocket', 'Pocket', 'thumb/Pocket_card.png/240px-Pocket_card.png'],
  ['ratking', 'Rat King', 'thumb/Rat_King_card.png/240px-Rat_King_card.png'],
  ['rem', 'Rem', 'thumb/Rem_card.png/240px-Rem_card.png'],
  ['seven', 'Seven', 'thumb/Seven_card.png/240px-Seven_card.png'],
  ['shiv', 'Shiv', 'thumb/Shiv_card.png/240px-Shiv_card.png'],
  ['silver', 'Silver', 'Silver_card.png'],
  ['sinclair', 'Sinclair', 'thumb/Sinclair_card.png/240px-Sinclair_card.png'],
  ['solomon', 'Solomon', 'thumb/Solomon_card.png/240px-Solomon_card.png'],
  ['venator', 'Venator', 'Venator_card.png'],
  ['victor', 'Victor', 'thumb/Victor_card.png/240px-Victor_card.png'],
  ['vindicta', 'Vindicta', 'thumb/Vindicta_card.png/240px-Vindicta_card.png'],
  ['violet', 'Violet', 'thumb/Violet_card.png/240px-Violet_card.png'],
  ['viscous', 'Viscous', 'thumb/Viscous_card.png/240px-Viscous_card.png'],
  ['vyper', 'Vyper', 'thumb/Vyper_card.png/240px-Vyper_card.png'],
  ['warden', 'Warden', 'thumb/Warden_card.png/240px-Warden_card.png'],
  ['wraith', 'Wraith', 'thumb/Wraith_card.png/240px-Wraith_card.png'],
  ['yamato', 'Yamato', 'thumb/Yamato_card.png/240px-Yamato_card.png'],
];

export const deadlock: Category = {
  id: 'deadlock',
  name: 'Deadlock',
  characters: list.map(([id, name, path]) => ({ id, name, image: img(path) })),
};
