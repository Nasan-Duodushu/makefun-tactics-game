// Saltwake Accord — static data: classes, terrain, and the three tide-lock maps.
// The whole game is about one idea the modal tactics entry lacks: the board
// itself moves. Every round the tide rises or falls, low tiles flood, and a
// plan that was safe last turn can strand a unit in the water.

export const VIEW = { w: 1280, h: 800 };
export const BOARD = { x: 30, y: 124, tile: 72, cols: 11, rows: 8 };
export const PANEL_X = 848;

// Terrain codes used in map strings.
// . stone causeway   , shallow wash (slow)   ~ deep channel (impassable)
// ^ beacon stair (high ground)   r reed bed (cover)   o old piling (blocks)
// * tide gate (objective tile)
export const TERRAIN = {
  '.': { name: 'Causeway stone', cost: 1, def: 0, high: false },
  ',': { name: 'Shallow wash', cost: 2, def: 0, high: false },
  '~': { name: 'Deep channel', cost: 99, def: 0, high: false },
  '^': { name: 'Beacon stair', cost: 1, def: 1, high: true },
  'r': { name: 'Reed bed', cost: 2, def: 2, high: false },
  'o': { name: 'Old piling', cost: 99, def: 0, high: false },
  '*': { name: 'Tide gate', cost: 1, def: 1, high: false },
};

// Player classes. Each has a silhouette, a job, and one signature ability
// that only pays off when combined with a teammate or with the tide.
export const CLASSES = {
  breakwater: {
    name: 'Breakwater', role: 'Shield wall', hp: 30, move: 4, range: 1,
    dmg: 8, hit: 90, speed: 5, colour: '#e8b34b', dark: '#8a5a14',
    weapon: 'Tide maul', ability: 'Shove', abilityText: 'Push a foe 1 tile. Into deep water: 6 dmg, no counter.',
    blurb: 'Holds the gate. Shoves husks into the channel.',
  },
  gullwing: {
    name: 'Gullwing', role: 'Skirmisher', hp: 20, move: 6, range: 1,
    dmg: 7, hit: 95, speed: 9, colour: '#f2ead8', dark: '#9a8a68', flies: true,
    weapon: 'Gaff hook', ability: 'Swoop', abilityText: 'Strike, then move again up to 3 tiles.',
    blurb: 'Flies over water. Hits, then is gone.',
  },
  signalist: {
    name: 'Signalist', role: 'Lantern archer', hp: 20, move: 4, range: 3,
    dmg: 7, hit: 85, speed: 7, colour: '#ff7a59', dark: '#93331c',
    weapon: 'Signal bow', ability: 'Mark', abilityText: 'Mark a foe: allies deal +3 dmg to it for 2 rounds.',
    blurb: 'High ground stretches her bow to range 4.',
  },
  tidecaller: {
    name: 'Tidecaller', role: 'Mender', hp: 21, move: 4, range: 2,
    dmg: 5, hit: 88, speed: 6, colour: '#4fd1c5', dark: '#166e66',
    weapon: 'Bell staff', ability: 'Mend / Surge', abilityText: 'Heal an ally 10, or surge a foe 1 tile toward deep water.',
    blurb: 'Heals the line, or lets the sea do the pushing.',
  },
};

// Enemy kinds: readable silhouettes, readable intentions.
export const FOES = {
  husk: { name: 'Salt Husk', hp: 16, move: 4, range: 1, dmg: 5, hit: 82, speed: 4, colour: '#7d8aa0', dark: '#39445a', weapon: 'Rust claw' },
  skitter: { name: 'Skitter', hp: 12, move: 6, range: 1, dmg: 5, hit: 88, speed: 10, colour: '#b48ce0', dark: '#5d3a86', weapon: 'Needle legs' },
  spitter: { name: 'Brine Spitter', hp: 14, move: 3, range: 3, dmg: 5, hit: 80, speed: 6, colour: '#8fd14f', dark: '#3f6b1d', weapon: 'Brine spit' },
  brute: { name: 'Drowned Brute', hp: 30, move: 3, range: 1, dmg: 10, hit: 78, speed: 3, colour: '#c65b6e', dark: '#6e2434', weapon: 'Anchor fist' },
};

// Tide schedule per map: water level by round (0 low, 1 mid, 2 high).
// Tiles whose "sill" is at or below the level flood: ',' floods at 1,
// '.' floods at 2. Stairs, reeds on banks and the gate never flood.
export const MAPS = [
  {
    id: 'gate', title: 'I. The Lower Gate', objective: 'Defeat every husk before the gate drowns.',
    tide: [0, 0, 1, 1, 2, 2, 1, 1, 0, 0, 1, 2],
    rows: [
      '^^..,,~~~..',
      '^...,,~~.r.',
      '...rr.,~...',
      '..o...*.,.o',
      '.....,,,...',
      '.r..,~~.,r.',
      '...,,~~....',
      '^^..,~~~..^',
    ],
    squad: [[1, 3], [1, 4], [0, 2], [0, 5]],
    foes: [['husk', 9, 2], ['husk', 9, 5], ['skitter', 10, 3], ['spitter', 10, 6], ['husk', 8, 4], ['skitter', 9, 0]],
  },
  {
    id: 'causeway', title: 'II. The Broken Causeway', objective: 'Cross the channel. The middle floods first — do not linger.',
    tide: [0, 1, 1, 2, 2, 1, 0, 0, 1, 2, 2, 1],
    rows: [
      '..,,~~^^...',
      '.r.,~~^..r.',
      '...,,~~....',
      ',,...,,...o',
      '....,*,,...',
      '.o..,~~,r..',
      '...rr~~....',
      '..,,~~^^.r.',
    ],
    squad: [[1, 3], [0, 4], [1, 2], [0, 5]],
    foes: [['husk', 9, 3], ['brute', 10, 4], ['spitter', 9, 1], ['spitter', 9, 6], ['skitter', 8, 2], ['skitter', 8, 5], ['husk', 10, 0]],
  },
  {
    id: 'bell', title: 'III. The Drowned Bell', objective: 'Ring the bell: hold the gate tile at round end, three times. Or clear the field.',
    tide: [1, 1, 2, 2, 1, 0, 0, 1, 2, 2, 1, 0],
    rows: [
      '^^..~~~..^^',
      '^.r.~~~.r.^',
      '....,~,....',
      '.o..r*r..o.',
      '....,~,....',
      '..r.,~,r...',
      '^^..,~,..^^',
      '^...~~~...^',
    ],
    squad: [[2, 3], [2, 4], [1, 2], [1, 5]],
    foes: [['brute', 8, 3], ['husk', 9, 2], ['husk', 9, 5], ['spitter', 10, 1], ['spitter', 10, 6], ['skitter', 8, 4], ['skitter', 9, 7]],
  },
];

export const NAMES = {
  breakwater: 'Maren', gullwing: 'Pip', signalist: 'Sera', tidecaller: 'Ondine',
};
