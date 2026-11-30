/**
 * THE SHOP CATALOGUE. Add, edit or remove products here.
 *
 * To add a perfume:
 *  1. Put a square photo in /public/img/products/ (WebP or JPG, ~800×800)
 *  2. Copy one of the entries below and fill it in.
 *  - price:   number in cedis, or null to show "Price on WhatsApp"
 *  - for:     'him' | 'her' | 'unisex' (unisex items also show under For him / For her)
 *  - vibe:    'fresh' | 'sweet' | 'woody' (powers the vibe filters; leave out if unsure)
 *  - img:     leave out to show a drawn bottle instead of a photo
 *  - soldOut: true greys it out but keeps it visible
 *
 * Prices come from Elite Perfumery's WhatsApp price list (Nov 2026).
 * `for` and `vibe` are best guesses from each scent's public profile: adjust freely.
 */
import type { ForId, VibeId } from '../config';

export type Category = 'perfume' | 'inspired' | 'body' | 'sets';

export interface Product {
  id: string;
  name: string;
  line?: string; // brand / range shown above the name
  category: Category;
  for: ForId[];
  vibe?: VibeId;
  size?: string;
  price: number | null;
  compareAt?: number; // optional "was" price, only if genuinely true
  notes?: string; // short italic line under the name
  description?: string;
  img?: string;
  badge?: string;
  href?: string; // link somewhere instead of adding to bag (e.g. the Combo page)
  soldOut?: boolean;
}

const P = '/img/products/';

/* ---------------- Gift sets ---------------- */
const SETS: Product[] = [
  {
    id: 'bronya-combo',
    name: 'Bronya Combo',
    line: 'Special promo',
    category: 'sets',
    for: ['him', 'unisex'],
    size: '1 watch + 1 perfume, 55ml',
    price: 350,
    notes: '1 classic watch (you pick gold or leather) + 1 Gloria perfume',
    description:
      'You get ONE classic watch in its gift box. The photo shows both styles so you can choose: gold bracelet or brown leather. Plus one 55ml Gloria eau de parfum. Tell us which watch and which scent on WhatsApp when you order.',
    img: P + 'bronya-combo.webp',
    badge: 'Bronya',
  },
  {
    id: 'black-friday-combo',
    name: 'Black Friday Combo Box',
    line: 'Limited offer',
    category: 'sets',
    for: ['unisex'],
    size: '8 items',
    price: 300,
    notes: '55ml Gloria perfume + 7 bath & body essentials',
    description:
      'Shower gel, fluffy towel, whitening toothpaste, Head & Shoulders hair wash, 500ml liquid soap, bathing soap, 55ml Gloria perfume and a 5-in-1 toothbrush pack.',
    img: '/img/combo-set.webp',
    badge: 'Black Friday',
    href: '/#build',
  },
  {
    id: 'lattafa-gift-set',
    line: 'Lattafa',
    name: 'Lattafa Gift Set',
    category: 'sets',
    for: ['unisex'],
    price: 300,
    notes: 'A boxed set of Lattafa miniatures',
    img: P + 'lattafa-gift-set.webp',
    badge: 'New',
  },
];

/* ---------------- Arabian & niche perfumes (photos from her catalogue) ---------------- */
const PERFUMES: Product[] = [
  { id: 'afnan-9pm-rebel', line: 'Afnan', name: '9PM Rebel', category: 'perfume', for: ['him', 'unisex'], vibe: 'sweet', size: '100ml · Eau de parfum', price: 550, img: P + 'afnan-9pm-rebel.webp' },
  { id: 'armaf-club-de-nuit-intense', line: 'Armaf', name: 'Club de Nuit Intense Man', category: 'perfume', for: ['him'], vibe: 'woody', size: 'Eau de parfum', price: 550, img: P + 'armaf-club-de-nuit-intense.webp' },
  { id: 'lattafa-khamrah-waha', line: 'Lattafa', name: 'Khamrah Waha', category: 'perfume', for: ['unisex'], vibe: 'fresh', size: 'Eau de parfum', price: 450, img: P + 'lattafa-khamrah-waha.webp' },
  { id: 'french-avenue-aether', line: 'French Avenue', name: 'Aether Extrait', category: 'perfume', for: ['unisex'], size: 'Extrait de parfum', price: 450, img: P + 'french-avenue-aether.webp', badge: 'Extrait' },
  {
    id: 'atlantis-extrait',
    line: 'French Avenue',
    name: 'Atlantis Extrait',
    category: 'perfume',
    for: ['unisex'],
    vibe: 'fresh',
    size: 'Extrait de parfum',
    price: 450,
    notes: 'Orange · Watermelon · Coconut · Cacao',
    description: 'Top: orange, mandarin orange, lemon. Heart: watermelon, coconut. Base: cacao, amberwood.',
    img: P + 'atlantis-extrait.webp',
    badge: 'Extrait',
  },
  { id: 'french-avenue-liquid-brun', line: 'French Avenue', name: 'Liquid Brun', category: 'perfume', for: ['unisex'], vibe: 'sweet', size: 'Eau de parfum', price: 420, img: P + 'french-avenue-liquid-brun.webp' },
  { id: 'lattafa-fakhar', line: 'Lattafa', name: 'Fakhar (Pride of Lattafa)', category: 'perfume', for: ['her'], vibe: 'sweet', size: 'Eau de parfum', price: 400, img: P + 'lattafa-fakhar.webp' },
  { id: 'lattafa-vintage-radio', line: 'Lattafa', name: 'Vintage Radio', category: 'perfume', for: ['unisex'], size: '100ml · Eau de parfum', price: 400, img: P + 'lattafa-vintage-radio.webp' },
  { id: 'lattafa-art-of-universe', line: 'Lattafa', name: 'Art of Universe', category: 'perfume', for: ['unisex'], size: '100ml · Eau de parfum', price: 400, img: P + 'lattafa-art-of-universe.webp' },
  { id: 'armaf-infinity', line: 'Armaf', name: 'Infinity', category: 'perfume', for: ['unisex'], size: 'Eau de parfum', price: 400, img: P + 'armaf-infinity.webp' },
  // Riiffs: Freeze and Momento prices came with the new-arrivals list (21 Nov 2026). Privé Gold still has no price.
  { id: 'riiffs-prive-gold', line: 'Riiffs', name: 'Privé Gold', category: 'perfume', for: ['unisex'], size: 'Eau de parfum', price: null, img: P + 'riiffs-prive-gold.webp' },
  { id: 'riiffs-freeze', line: 'Riiffs', name: 'Freeze', category: 'perfume', for: ['unisex'], vibe: 'fresh', size: 'Eau de parfum', price: 350, img: P + 'riiffs-freeze.webp' },
  { id: 'riiffs-momento', line: 'Riiffs', name: 'Momento', category: 'perfume', for: ['unisex'], size: '100ml · Extrait de parfum', price: 320, img: P + 'riiffs-momento.webp' },
  {
    id: 'gloria-wanted-279',
    line: 'Gloria Perfume',
    name: 'Wanted No. 279',
    category: 'perfume',
    for: ['him'],
    vibe: 'fresh',
    size: '55ml · Eau de parfum',
    price: null, // ← add the single-bottle price here
    description: 'The 55ml Gloria eau de parfum from our Combo Box. Ask us on WhatsApp for the single-bottle price.',
    img: '/img/perfume.webp',
  },
];

/* ---------------- New arrivals (photos + prices from her WhatsApp, 21 Nov 2026) ---------------- */
const n = (
  id: string,
  line: string | undefined,
  name: string,
  price: number,
  forWho: ForId[],
  vibe?: VibeId,
  size = 'Eau de parfum'
): Product => ({ id, line, name, category: 'perfume', for: forWho, vibe, size, price, img: `${P}${id}.webp`, badge: 'New' });

const NEW_ARRIVALS: Product[] = [
  n('al-haramain-amber-oud-aqua-dubai', 'Al Haramain', 'Amber Oud Aqua Dubai', 800, ['unisex'], 'fresh'),
  n('al-haramain-amber-oud-gold', 'Al Haramain', 'Amber Oud Gold Edition', 800, ['unisex'], 'sweet'),
  n('afnan-supremacy-not-only-intense', 'Afnan', 'Supremacy Not Only Intense', 650, ['him'], 'woody', 'Extrait de parfum'),
  n('assaf-tobacco-jam', 'Assaf', 'Tobacco Jam 50', 620, ['unisex'], 'sweet'),
  n('paris-corner-marshmallow-blush', 'Paris Corner', 'Marshmallow Blush', 400, ['her'], 'sweet'),
  n('rasasi-hawas-ice', 'Rasasi', 'Hawas Ice', 400, ['him'], 'fresh'),
  n('veneno-bianco', undefined, 'Veneno Bianco', 400, ['unisex']),
  n('lattafa-atlas', 'Lattafa', 'Atlas', 400, ['unisex'], 'fresh'),
  n('lattafa-fakhar-black', 'Lattafa', 'Fakhar Black', 380, ['him'], 'fresh'),
  n('lattafa-fakhar-gold', 'Lattafa', 'Fakhar Gold', 380, ['unisex'], 'sweet', 'Extrait de parfum'),
  n('lattafa-asad-bourbon', 'Lattafa', 'Asad Bourbon', 380, ['him'], 'woody'),
  n('atralia-elixir', 'Atralia', 'Elixir', 380, ['unisex'], 'sweet'),
  n('atralia-elixir-dao', 'Atralia', 'Elixir Dao', 380, ['unisex'], 'woody'),
  n('maison-luxe-midnight-amber', 'Maison Luxe', 'Midnight Amber', 380, ['unisex'], 'woody'),
  n('pink-cloud-sugar-mallow', undefined, 'Pink Cloud Sugar Mallow', 380, ['her'], 'sweet'),
  n('rayhaan-divine', 'Rayhaan', 'Divine', 350, ['her'], 'sweet'),
  n('maison-asrar-vanilla-voyage', 'Maison Asrar', 'Vanilla Voyage', 350, ['unisex'], 'sweet'),
  n('khadlaj-sara', 'Khadlaj', 'Sara', 270, ['her'], 'sweet'),
  n('khadlaj-island-dreams', 'Khadlaj', 'Island Dreams', 270, ['unisex'], 'fresh'),
  n('fragrance-world-oud-madness', 'Fragrance World', 'Oud Madness', 250, ['unisex'], 'woody'),
  n('rave-now-black', 'Rave', 'Now Black', 250, ['him'], 'woody'),
  n('shamokhi', undefined, 'Shamokhi', 250, ['unisex'], 'woody'),
  n('monark', undefined, 'Monark', 230, ['him'], 'woody'),
  n('fragrance-world-intense-noir', 'Fragrance World', 'Intense Noir', 200, ['him'], 'woody'),
  n('efolia-after-12-intense', 'Efolia', 'After 12 Intense', 190, ['him'], 'sweet'),
  n('fragrance-world-pegasus', 'Fragrance World', 'Pegasus', 180, ['him'], 'sweet'),
  n('fragrance-world-proud-of-you-sandalo', 'Fragrance World', 'Proud of You Sandalo', 180, ['unisex'], 'woody'),
  n('fragrance-world-cocktail-intense', 'Fragrance World', 'Cocktail Intense', 180, ['unisex'], 'sweet'),
  n('fragrance-world-extremely-unique', 'Fragrance World', 'Extremely Unique', 180, ['unisex'], 'sweet'),
  n('matelot', undefined, 'Matelot', 180, ['him'], 'fresh'),
];

/* ---------------- Inspired-by collection: GH₵250 each ----------------
 * Photos live in /public/img/products/inspired-<id>.webp (made by scripts/optimize-images.py).
 * Items without a photo yet (photo: false) show a drawn bottle instead. */
const inspired = (
  id: string,
  name: string,
  inspiredBy: string,
  forWho: ForId[],
  vibe: VibeId,
  extra: { photo?: boolean; size?: string; line?: string } = {}
): Product => ({
  id: `inspired-${id}`,
  name,
  line: extra.line ?? 'Inspired collection',
  category: 'inspired',
  for: forWho,
  vibe,
  size: extra.size,
  price: 250,
  notes: `Inspired by ${inspiredBy}`,
  description: `Our take on ${inspiredBy}. Message us if you’d like to know more about how it wears.`,
  img: extra.photo === false ? undefined : `${P}inspired-${id}.webp`,
});

const GLORIA = { line: 'Gloria Perfume', size: '55ml · Eau de parfum' };

const INSPIRED: Product[] = [
  inspired('texas', 'Texas', 'Bleu de Chanel', ['him'], 'fresh', GLORIA),
  inspired('ares', 'Ares', 'Dior Sauvage', ['him'], 'fresh', GLORIA),
  inspired('stronger-intensely', 'Stronger Intensely', 'Stronger With You Intensely', ['him'], 'sweet', GLORIA),
  inspired('spicebomb', 'Spicebomb', 'Spicebomb', ['him'], 'woody', GLORIA),
  inspired('champion', 'Champion', 'Invictus Elixir', ['him'], 'sweet', GLORIA),
  inspired('stronger', 'Stronger', 'Stronger With You', ['him'], 'sweet', GLORIA),
  inspired('badboy', 'Badboy', 'Carolina Herrera Bad Boy', ['him'], 'woody', GLORIA),
  inspired('richi-rich', 'Richi Rich', 'Paco Rabanne 1 Million', ['him'], 'sweet', GLORIA),
  inspired('heroes-energy', 'Heroes Energy', 'Versace Eros Energy', ['him'], 'fresh', GLORIA),
  inspired('jpg', 'JPG', 'Jean Paul Gaultier Le Male', ['him'], 'sweet', GLORIA),
  inspired('nomade', 'Nomade', 'Louis Vuitton Ombre Nomade', ['unisex'], 'woody', { line: 'Lorinna Paris', size: '50ml · Extrait de parfum' }),
];

export const PRODUCTS: Product[] = [...SETS, ...NEW_ARRIVALS, ...PERFUMES, ...INSPIRED];

export const CATEGORY_LABEL: Record<Category, string> = {
  perfume: 'Perfume',
  inspired: 'Inspired-by scent',
  body: 'Body care',
  sets: 'Gift set',
};
