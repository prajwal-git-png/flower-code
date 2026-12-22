export type SpeciesId =
  | 'rose'
  | 'lotus'
  | 'orchid'
  | 'passion'
  | 'sunflower'
  | 'iris'
  | 'dahlia'
  | 'lily';

export type PaletteId =
  | 'vermilion'
  | 'obsidian'
  | 'parchment'
  | 'jade'
  | 'ochre'
  | 'twilight';

export type RenderStyle = 'glyphs' | 'hybrid' | 'botanical';

export type VoiceType =
  | 'harp'
  | 'celesta'
  | 'chime'
  | 'kalimba'
  | 'marimba'
  | 'flute'
  | 'bell'
  | 'sine';

export interface PaletteConfig {
  id: PaletteId;
  name: string;
  scaleId: ScaleId;
  scaleLabel: string;
  rootMidi: number; // e.g., 62 for D4
  mode: 'dark' | 'light';
  bg: string;
  bgInner: string;
  petals: readonly string[]; // core -> mid -> outer -> highlight
  center: string;
  centerAlt: string;
  stem: string;
  leaf: string;
  halo: string;
  ink: string;
  mutedInk: string;
  accent: string;
  swatch: readonly string[];
}

export type ScaleId =
  | 'lydian'
  | 'hirajoshi'
  | 'pentatonicMajor'
  | 'dorian'
  | 'mixolydian'
  | 'pentatonicMinor'
  | 'harmonicMinor'
  | 'wholeTone';

export interface SpeciesConfig {
  id: SpeciesId;
  index: string;
  name: string;
  latin: string;
  family: string;
  origin: string;
  defaultPalette: PaletteId;
  defaultSeed: number;
  voice: VoiceType;
  voiceLabel: string;
  baseBpm: number;
  description: string;
  geometryNote: string;
  petalGlyphs: readonly string[];
  edgeGlyphs: readonly string[];
  coreGlyphs: readonly string[];
  stemGlyphs: readonly string[];
  noteCount: number;
}

export const PALETTES: Record<PaletteId, PaletteConfig> = {
  vermilion: {
    id: 'vermilion',
    name: 'Velvet Rose',
    scaleId: 'lydian',
    scaleLabel: 'D Lydian',
    rootMidi: 62, // D4
    mode: 'dark',
    bg: '#0c090a',
    bgInner: '#1b1114',
    petals: ['#4a1220', '#8d243b', '#cf4f67', '#f09aa6', '#fbe3e6'],
    center: '#f2c178',
    centerAlt: '#d47c4e',
    stem: '#5c7c66',
    leaf: '#3e5c4a',
    halo: '#cf4f67',
    ink: '#f5efe8',
    mutedInk: '#a89a95',
    accent: '#e06c7d',
    swatch: ['#4a1220', '#8d243b', '#cf4f67', '#f09aa6'],
  },
  obsidian: {
    id: 'obsidian',
    name: 'Silver Ink',
    scaleId: 'pentatonicMinor',
    scaleLabel: 'E Minor Pentatonic',
    rootMidi: 64, // E4
    mode: 'dark',
    bg: '#09090b',
    bgInner: '#15151a',
    petals: ['#27272d', '#52525e', '#9494a3', '#d4d4de', '#f7f7fb'],
    center: '#e8d9a8',
    centerAlt: '#9c8f73',
    stem: '#6d7570',
    leaf: '#474f4a',
    halo: '#a1a1b5',
    ink: '#f4f4f6',
    mutedInk: '#9393a1',
    accent: '#d8d8e6',
    swatch: ['#27272d', '#52525e', '#9494a3', '#f4f4f6'],
  },
  parchment: {
    id: 'parchment',
    name: 'Botanical Paper',
    scaleId: 'pentatonicMajor',
    scaleLabel: 'F Major Pentatonic',
    rootMidi: 65, // F4
    mode: 'light',
    bg: '#f4f0e7',
    bgInner: '#fcfaf4',
    petals: ['#2c2220', '#6e2d35', '#b0484e', '#cf7d73', '#201c1a'],
    center: '#9c621b',
    centerAlt: '#4f3518',
    stem: '#2f4d3b',
    leaf: '#466953',
    halo: '#8a4f44',
    ink: '#1d1a16',
    mutedInk: '#665e54',
    accent: '#8f303a',
    swatch: ['#f4f0e7', '#2c2220', '#8f303a', '#466953'],
  },
  jade: {
    id: 'jade',
    name: 'Moonlight Jade',
    scaleId: 'hirajoshi',
    scaleLabel: 'A Hirajoshi',
    rootMidi: 57, // A3
    mode: 'dark',
    bg: '#080e0d',
    bgInner: '#10201d',
    petals: ['#133c38', '#296c64', '#56a69a', '#a4ded3', '#ebfaf6'],
    center: '#edd08d',
    centerAlt: '#d49a6a',
    stem: '#4a7a69',
    leaf: '#2d5247',
    halo: '#56a69a',
    ink: '#edf5f2',
    mutedInk: '#8ea8a0',
    accent: '#75c4b7',
    swatch: ['#133c38', '#296c64', '#56a69a', '#a4ded3'],
  },
  ochre: {
    id: 'ochre',
    name: 'Sunlit Ochre',
    scaleId: 'mixolydian',
    scaleLabel: 'G Mixolydian',
    rootMidi: 55, // G3
    mode: 'dark',
    bg: '#0e0b08',
    bgInner: '#1e160e',
    petals: ['#5e3010', '#a85b1b', '#dd922e', '#f5c767', '#fff0be'],
    center: '#3a1f10',
    centerAlt: '#c97e2a',
    stem: '#667542',
    leaf: '#435229',
    halo: '#e8a238',
    ink: '#f6efe4',
    mutedInk: '#ab9c87',
    accent: '#ebb44b',
    swatch: ['#5e3010', '#a85b1b', '#dd922e', '#f5c767'],
  },
  twilight: {
    id: 'twilight',
    name: 'Twilight Iris',
    scaleId: 'dorian',
    scaleLabel: 'C Dorian',
    rootMidi: 60, // C4
    mode: 'dark',
    bg: '#0a0912',
    bgInner: '#171329',
    petals: ['#261d4d', '#4c3a8a', '#7c68c4', '#b6a8ea', '#ebe7fb'],
    center: '#e8be6c',
    centerAlt: '#77c2c4',
    stem: '#466a66',
    leaf: '#2f4d4b',
    halo: '#8874d4',
    ink: '#efedf7',
    mutedInk: '#9c96b5',
    accent: '#a292e0',
    swatch: ['#261d4d', '#4c3a8a', '#7c68c4', '#b6a8ea'],
  },
};

export const PALETTE_LIST: readonly PaletteConfig[] = [
  PALETTES.vermilion,
  PALETTES.jade,
  PALETTES.twilight,
  PALETTES.ochre,
  PALETTES.obsidian,
  PALETTES.parchment,
];

export const SPECIES: Record<SpeciesId, SpeciesConfig> = {
  rose: {
    id: 'rose',
    index: '01',
    name: 'Garden Rose',
    latin: 'Rosa damascena',
    family: 'Rosaceae',
    origin: 'Spiral phyllotaxis bloom',
    defaultPalette: 'vermilion',
    defaultSeed: 4821,
    voice: 'harp',
    voiceLabel: 'Plucked Harp',
    baseBpm: 92,
    description:
      'Layered cupped petals unfurl from a tightly coiled crimson core along concentric spirals, resting above a delicately thorned stem and serrated leaves.',
    geometryNote: '28–36 curled rose petals arranged across 5 golden-offset whorls with rolled lip highlights.',
    petalGlyphs: ['·', '∙', ':', ';', '(', ')', 'o', '∘', 'i', 'l', 'r', 's', '~'],
    edgeGlyphs: ['(', ')', '╱', '╲', '·', '∘', '•', '*'],
    coreGlyphs: ['@', 'o', 'O', '•', '∙', ':'],
    stemGlyphs: ['│', '┃', '┆', '·', '|', '/', '\\'],
    noteCount: 8,
  },
  lotus: {
    id: 'lotus',
    index: '02',
    name: 'Sacred Lotus',
    latin: 'Nelumbo nucifera',
    family: 'Nelumbonaceae',
    origin: 'Tiered radial mandala',
    defaultPalette: 'jade',
    defaultSeed: 1904,
    voice: 'celesta',
    voiceLabel: 'Glass Celesta',
    baseBpm: 76,
    description:
      'Three luminous tiers of pointed boat-shaped petals open around an elevated golden seed receptacle speckled with tiny rhythmic pits.',
    geometryNote: '3 concentric petal rings (8, 10, 12 tepals) radiating symmetrically around a flat-top carpel torus.',
    petalGlyphs: ['·', ':', 'i', 'I', 'l', '∘', 'o', '^', 'v', '|', '∙'],
    edgeGlyphs: ['/', '\\', '·', '∘', '✦', '^', 'v'],
    coreGlyphs: ['•', 'o', 'O', '∙', ':', '∘'],
    stemGlyphs: ['│', '┆', ':', '·'],
    noteCount: 8,
  },
  orchid: {
    id: 'orchid',
    index: '03',
    name: 'Star Orchid',
    latin: 'Phalaenopsis',
    family: 'Orchidaceae',
    origin: 'Bilateral butterfly symmetry',
    defaultPalette: 'twilight',
    defaultSeed: 6273,
    voice: 'chime',
    voiceLabel: 'Crystal Chime',
    baseBpm: 84,
    description:
      'Sculptural wing petals counterbalance three narrow sepals and an intricate spotted labellum crest suspended on a gently arching stalk.',
    geometryNote: 'Bilateral wing-and-sepal geometry with veined petal ribs and speckled throat crest.',
    petalGlyphs: ['·', '∙', ':', 'c', 'o', 'e', 'a', 's', '~', '(', ')'],
    edgeGlyphs: ['~', '·', '∘', ')', '(', '•'],
    coreGlyphs: ['✦', '*', '•', 'o', ':', '×'],
    stemGlyphs: ['│', '╱', '╲', '·', ';'],
    noteCount: 8,
  },
  passion: {
    id: 'passion',
    index: '04',
    name: 'Passion Flower',
    latin: 'Passiflora incarnata',
    family: 'Passifloraceae',
    origin: 'Filament corona wheel',
    defaultPalette: 'twilight',
    defaultSeed: 3512,
    voice: 'kalimba',
    voiceLabel: 'Wood Kalimba',
    baseBpm: 104,
    description:
      'Ten pale tepals frame an intricate clockwork crown of dozens of wavy radial corona filaments crowned by five hovering golden anthers.',
    geometryNote: '10 alternating sepals and petals beneath 76–92 banded wavy filament rays and 5 central anthers.',
    petalGlyphs: ['·', ':', ';', '-', '=', '~', '|', 'i'],
    edgeGlyphs: ['·', '∙', '~', '∘'],
    coreGlyphs: ['×', '+', '•', '*', '✦', 'o'],
    stemGlyphs: ['│', '┆', '·', 's'],
    noteCount: 8,
  },
  sunflower: {
    id: 'sunflower',
    index: '05',
    name: 'Sunflower',
    latin: 'Helianthus annuus',
    family: 'Asteraceae',
    origin: 'Golden-angle spiral disk',
    defaultPalette: 'ochre',
    defaultSeed: 7408,
    voice: 'marimba',
    voiceLabel: 'Warm Marimba',
    baseBpm: 108,
    description:
      'A dense mathematical disk of golden-angle Fibonacci seeds radiates into two staggered rings of sweeping saffron ray florets.',
    geometryNote: '180–230 Vogel phyllotaxis florets (137.508° divergence) ringed by 28–36 tapered ray petals.',
    petalGlyphs: ['·', ':', 'i', 'l', '|', '/', '\\', ';', '!', '∙'],
    edgeGlyphs: ['.', '·', '╱', '╲', '∙'],
    coreGlyphs: ['•', 'o', 'O', '0', '∙', ':'],
    stemGlyphs: ['┃', '│', '|', ':', '·'],
    noteCount: 8,
  },
  iris: {
    id: 'iris',
    index: '06',
    name: 'Bearded Iris',
    latin: 'Iris germanica',
    family: 'Iridaceae',
    origin: 'Architectural triptych',
    defaultPalette: 'obsidian',
    defaultSeed: 2159,
    voice: 'flute',
    voiceLabel: 'Breath Flute',
    baseBpm: 72,
    description:
      'Three upright pleated standards arch over three gracefully reflexed falls lined with delicate golden beard glyphs and flowing ink veins.',
    geometryNote: 'Tri-radial architectural pairing of 3 upright standards and 3 arched falls with vein shading.',
    petalGlyphs: ['·', ':', ';', '(', ')', 'f', 'l', 's', '~', '╱', '╲'],
    edgeGlyphs: ['~', '(', ')', '·', '∘'],
    coreGlyphs: ['!', '|', ':', '•', '✦', 'i'],
    stemGlyphs: ['│', '┃', '·', ':'],
    noteCount: 8,
  },
  dahlia: {
    id: 'dahlia',
    index: '07',
    name: 'Pompon Dahlia',
    latin: 'Dahlia pinnata',
    family: 'Asteraceae',
    origin: 'Harmonic cupped dome',
    defaultPalette: 'vermilion',
    defaultSeed: 8834,
    voice: 'bell',
    voiceLabel: 'Plucked Bell',
    baseBpm: 96,
    description:
      'Dozens of crisp fluted quill petals pack into a geometric velvet sphere shifting smoothly from shadowed core to glowing rim.',
    geometryNote: '54–68 cupped fluted ray petals arranged in 6 interlocking Fibonacci whorls.',
    petalGlyphs: ['·', '∙', ':', 'o', 'c', 'u', 'n', '(', ')', '∘'],
    edgeGlyphs: ['o', '∘', '•', '·', ')'],
    coreGlyphs: ['•', 'o', 'O', '@', '∙'],
    stemGlyphs: ['│', '|', '·', ':'],
    noteCount: 8,
  },
  lily: {
    id: 'lily',
    index: '08',
    name: 'Morning Lily',
    latin: 'Lilium candidum',
    family: 'Liliaceae',
    origin: 'Recurved star trumpet',
    defaultPalette: 'parchment',
    defaultSeed: 5390,
    voice: 'sine',
    voiceLabel: 'Glass Harmonic',
    baseBpm: 80,
    description:
      'Six sweeping ivory tepals flare gracefully outward from a slender throat speckled with subtle dots and six arching pollen stamens.',
    geometryNote: '6 recurved star tepals with speckled midribs and 6 spring-animated stamen filaments.',
    petalGlyphs: ['·', '∙', ':', 'i', 'l', 's', '~', '/', '\\', '∘'],
    edgeGlyphs: ['·', '~', '(', ')', '•'],
    coreGlyphs: ['✦', '*', '•', 'o', '−'],
    stemGlyphs: ['│', '┆', '·', ':'],
    noteCount: 8,
  },
};

export const SPECIES_LIST: readonly SpeciesConfig[] = [
  SPECIES.rose,
  SPECIES.lotus,
  SPECIES.orchid,
  SPECIES.passion,
  SPECIES.sunflower,
  SPECIES.iris,
  SPECIES.dahlia,
  SPECIES.lily,
];
