/**
 * What the 3D cartoon presenter looks like. Each of the 20 ready-drawn characters has a
 * matching 3D look (hair, clothes and colours taken from its drawing); a presenter built
 * from the appearance fields is mapped from those fields.
 */
import type { AvatarAppearance, CharacterId, HairStyle } from '@induction/shared';

export type ToonHair =
  | 'spikes'
  | 'short'
  | 'sidePart'
  | 'bob'
  | 'long'
  | 'ponytail'
  | 'buns'
  | 'bun'
  | 'braids'
  | 'afro'
  | 'curly'
  | 'buzz'
  | 'mohawk'
  | 'hijab'
  | 'cap'
  | 'beanie'
  | 'bald';

export type ToonTop =
  | 'jacket'
  | 'shirt'
  | 'pullover'
  | 'sweater'
  | 'polo'
  | 'tee'
  | 'turtleneck'
  | 'buttonUp'
  | 'vest'
  | 'cardigan';

/** Tops with short sleeves (bare forearms and lower upper arms). */
export const SHORT_SLEEVES: ReadonlySet<ToonTop> = new Set(['polo', 'tee']);

export interface ToonLook {
  figure: 'masculine' | 'feminine';
  build: 'slim' | 'regular' | 'broad';
  skin: string;
  hair: string;
  hairStyle: ToonHair;
  /** Hijab, cap, beanie or mohawk crest colour. */
  accent?: string;
  eyes: string;
  /**
   * - `jacket`: open blazer over a shirt (a zip-up hoodie when `hood`)
   * - `shirt`: open short shirt over a tee, sleeves rolled to the elbow
   * - `pullover`: closed crew-neck top (a hoodie when `hood`)
   * - `sweater`: crew-neck knit with the `inner` shirt's collar showing
   * - `polo`, `tee`: short sleeves
   * - `turtleneck`: closed knit with a rolled high neck
   * - `buttonUp`: closed collared long-sleeve shirt (with a `tie` if set)
   * - `vest`: V-neck sweater vest over the `inner` long-sleeve shirt
   * - `cardigan`: open knit with buttons over the `inner` tee
   */
  top: ToonTop;
  outfit: string;
  /** Tie colour (buttonUp and vest). */
  tie?: string;
  /** Cuffs and hem band. */
  trim: string;
  /** Sleeves in another colour (varsity jackets). */
  sleeves?: string;
  inner: string;
  hood: boolean;
  bottom: 'trousers' | 'shorts' | 'skirt';
  pants: string;
  /** Socks, or tights under a skirt. */
  socks: string;
  shoes: string;
  glasses?: string;
  beard?: boolean;
  earrings?: string;
  freckles?: boolean;
}

const W = '#F4F1EA';
const base = {
  build: 'regular',
  eyes: '#7A4524',
  hood: false,
  socks: W,
} as const;

export const CHARACTER_LOOKS: Record<CharacterId, ToonLook> = {
  '01-maya': {
    ...base,
    figure: 'feminine',
    skin: '#F2C6A0',
    hair: '#3A2418',
    hairStyle: 'bob',
    top: 'cardigan',
    outfit: '#6E8B3D',
    trim: '#5A7330',
    inner: W,
    bottom: 'skirt',
    pants: '#8E2B3A',
    socks: '#2A2430',
    shoes: W,
  },
  '02-arjun': {
    ...base,
    figure: 'masculine',
    skin: '#B97A4F',
    hair: '#1E1612',
    hairStyle: 'sidePart',
    tie: '#24305E',
    top: 'buttonUp',
    outfit: '#A9C7EA',
    trim: '#A9C7EA',
    inner: '#A9C7EA',
    bottom: 'trousers',
    pants: '#C9B48A',
    shoes: '#8A5A33',
    glasses: '#2A2A2A',
  },
  '03-zoe': {
    ...base,
    figure: 'feminine',
    skin: '#F6D2B5',
    hair: '#D2612A',
    hairStyle: 'ponytail',
    eyes: '#3C8E5A',
    top: 'tee',
    outfit: '#6FCFA6',
    trim: '#6FCFA6',
    inner: W,
    bottom: 'trousers',
    pants: '#8DB0D8',
    shoes: '#E2557A',
    freckles: true,
  },
  '04-kofi': {
    ...base,
    figure: 'masculine',
    skin: '#6B3F26',
    hair: '#1A1210',
    hairStyle: 'afro',
    top: 'jacket',
    outfit: '#22307A',
    trim: '#EFE3C8',
    sleeves: '#EFE3C8',
    inner: W,
    bottom: 'trousers',
    pants: '#2E3340',
    shoes: '#D9383A',
  },
  '05-hana': {
    ...base,
    figure: 'feminine',
    skin: '#F7D3BE',
    hair: '#F2A7C3',
    hairStyle: 'buns',
    top: 'pullover',
    outfit: '#B58AE0',
    trim: '#9468C4',
    inner: '#B58AE0',
    hood: true,
    bottom: 'shorts',
    pants: '#5E86C0',
    shoes: W,
  },
  '06-mateo': {
    ...base,
    figure: 'masculine',
    skin: '#E7B48E',
    hair: '#2A1D16',
    hairStyle: 'spikes',
    top: 'polo',
    outfit: '#24376E',
    trim: '#E1B23A',
    inner: '#24376E',
    bottom: 'trousers',
    pants: '#5F7A3A',
    shoes: '#2E2E33',
  },
  '07-amara': {
    ...base,
    figure: 'feminine',
    skin: '#6E4128',
    hair: '#1C1311',
    hairStyle: 'braids',
    top: 'turtleneck',
    outfit: '#F3C53C',
    trim: '#D9A82A',
    inner: '#F3C53C',
    bottom: 'trousers',
    pants: '#EFE6CF',
    shoes: '#D9383A',
    earrings: '#E0B43A',
  },
  '08-liam': {
    ...base,
    figure: 'masculine',
    skin: '#F6D5C0',
    hair: '#E8C46A',
    hairStyle: 'curly',
    eyes: '#3E7CC0',
    top: 'shirt',
    outfit: '#B8322F',
    trim: '#8E2423',
    inner: '#2A2A2E',
    bottom: 'trousers',
    pants: '#3E5F95',
    shoes: '#9A6A3E',
    freckles: true,
  },
  '09-sofia': {
    ...base,
    figure: 'feminine',
    skin: '#E9B994',
    hair: '#4A2C1E',
    hairStyle: 'long',
    eyes: '#7E7A2E',
    top: 'jacket',
    outfit: '#2B2B33',
    trim: '#E77A9A',
    inner: '#F3A3B8',
    bottom: 'trousers',
    pants: '#8DB0D8',
    shoes: W,
  },
  '10-ethan': {
    ...base,
    figure: 'masculine',
    skin: '#F4CDB0',
    hair: '#6A4428',
    hairStyle: 'cap',
    accent: '#D8373A',
    eyes: '#3E7CC0',
    top: 'sweater',
    outfit: '#8E949E',
    trim: '#6E747E',
    inner: W,
    bottom: 'trousers',
    pants: '#26305E',
    shoes: '#D9383A',
  },
  '11-priya': {
    ...base,
    figure: 'feminine',
    skin: '#D59C72',
    hair: '#4A2C1E',
    hairStyle: 'bob',
    top: 'vest',
    outfit: '#F0B830',
    trim: '#B9851A',
    inner: W,
    bottom: 'skirt',
    pants: '#5E86C0',
    socks: '#2A2430',
    shoes: W,
    glasses: '#D9A93A',
  },
  '12-noah': {
    ...base,
    figure: 'masculine',
    skin: '#7A4A2C',
    hair: '#1C1311',
    hairStyle: 'buzz',
    top: 'jacket',
    outfit: '#2F9B55',
    trim: '#237A42',
    inner: W,
    hood: true,
    bottom: 'trousers',
    pants: '#2F3E66',
    shoes: '#6E7078',
  },
  '13-yuki': {
    ...base,
    figure: 'feminine',
    skin: '#F6D8C6',
    hair: '#1E2340',
    hairStyle: 'bob',
    tie: '#8E2236',
    top: 'buttonUp',
    outfit: W,
    trim: W,
    inner: W,
    bottom: 'skirt',
    pants: '#27305E',
    shoes: '#2A2A2E',
    glasses: '#D8373A',
  },
  '14-omar': {
    ...base,
    figure: 'masculine',
    skin: '#C68B5E',
    hair: '#2A1D16',
    hairStyle: 'sidePart',
    top: 'jacket',
    outfit: '#24305E',
    trim: '#D9662E',
    inner: '#EFE6D6',
    bottom: 'trousers',
    pants: '#9CA0A8',
    shoes: '#C79A62',
    beard: true,
  },
  '15-aisha': {
    ...base,
    figure: 'feminine',
    skin: '#A8704A',
    hair: '#2A1D16',
    hairStyle: 'hijab',
    accent: '#5E9E8A',
    top: 'pullover',
    outfit: '#EFE6CF',
    trim: '#D9CFB4',
    inner: '#EFE6CF',
    bottom: 'trousers',
    pants: '#2C3A5E',
    shoes: W,
  },
  '16-lucas': {
    ...base,
    figure: 'masculine',
    skin: '#F6D2B5',
    hair: '#8A5A33',
    hairStyle: 'beanie',
    accent: '#D9A93A',
    eyes: '#3C8E5A',
    top: 'polo',
    outfit: '#2E7A45',
    trim: '#EFE6CF',
    inner: '#2E7A45',
    bottom: 'trousers',
    pants: '#7FA3D0',
    shoes: '#2A2A2E',
    freckles: true,
  },
  '17-mia': {
    ...base,
    figure: 'feminine',
    skin: '#F7D8C4',
    hair: '#F0D990',
    hairStyle: 'ponytail',
    eyes: '#3E7CC0',
    top: 'cardigan',
    outfit: '#EE73A6',
    trim: '#D4558A',
    inner: W,
    bottom: 'trousers',
    pants: '#9CA0A8',
    shoes: W,
    earrings: '#C9CED6',
  },
  '18-diego': {
    ...base,
    figure: 'masculine',
    skin: '#B57A50',
    hair: '#2A1D16',
    hairStyle: 'mohawk',
    accent: '#1E9A9A',
    top: 'turtleneck',
    outfit: '#26262C',
    trim: '#26262C',
    inner: '#26262C',
    bottom: 'trousers',
    pants: '#B39E74',
    shoes: '#2BA8A8',
    earrings: '#C9CED6',
  },
  '19-chloe': {
    ...base,
    figure: 'feminine',
    skin: '#F6D2B5',
    hair: '#B4442A',
    hairStyle: 'bob',
    eyes: '#3C8E5A',
    top: 'sweater',
    outfit: '#24305E',
    trim: '#1A2448',
    inner: W,
    bottom: 'trousers',
    pants: '#8DB0D8',
    shoes: '#D9383A',
  },
  '20-kai': {
    ...base,
    figure: 'masculine',
    skin: '#7A4A2C',
    hair: '#1C1311',
    hairStyle: 'curly',
    top: 'tee',
    outfit: '#1E9AA6',
    trim: '#1E9AA6',
    inner: W,
    bottom: 'shorts',
    pants: '#B9A479',
    shoes: W,
  },
};

const HAIR_FROM_STYLE: Record<HairStyle, ToonHair> = {
  short: 'short',
  spiky: 'spikes',
  sidePart: 'sidePart',
  bun: 'bun',
  ponytail: 'ponytail',
  long: 'long',
  curly: 'curly',
  bob: 'bob',
  bald: 'bald',
};

/** The 3D look for a presenter: its character's, or one built from the appearance fields. */
export function lookFor(a: AvatarAppearance): ToonLook {
  if (a.character) return CHARACTER_LOOKS[a.character];
  const TOP: Record<AvatarAppearance['top'], ToonTop> = {
    polo: 'polo',
    tee: 'tee',
    sweater: 'sweater',
    shirt: 'buttonUp',
    jacket: 'jacket',
    vest: 'vest',
  };
  return {
    figure: a.figure ?? 'masculine',
    build: a.build,
    skin: a.skin,
    hair: a.hair,
    hairStyle: HAIR_FROM_STYLE[a.hairStyle],
    eyes: '#5A3A22',
    top: TOP[a.top],
    outfit: a.outfit,
    trim: a.top === 'jacket' ? a.shirt : a.outfit,
    inner: a.shirt,
    hood: false,
    bottom: a.bottom,
    pants: a.pants,
    socks: a.bottom === 'skirt' ? a.skin : W,
    shoes: a.shoes,
    glasses: a.glasses ? '#2A2A2A' : undefined,
    beard: a.beard,
    earrings: a.earrings ? '#E0B43A' : undefined,
  };
}
