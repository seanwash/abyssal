import type { CreatureSpawn, MapPoint } from "../level";
import type { ItemKey } from "../loot/items";
import { mapPoint } from "./build";
import type { Placer, ZonePlan } from "./build";

/**
 * Zone 1, Cannery Row: an 18-minute shore dive from San Carlos Beach, north along the breakwater
 * and west under the kelp to the ruins of a cannery. Everything is in the map frame (u metres east,
 * v metres north, with the shore to the south), laid out after the brief's map of the zone.
 *
 * The route's beats, east to west: San Carlos Beach, the Breakwater, the Kelp Corridors, McAbee
 * Boulders (optional, south toward shore), the Anchovy Line (a clue trail north-east into the
 * bay), the Urchin Barren, the Surge Gate, and the Cannery Ruins with the exit beyond them.
 */

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const p = (u: number, v: number): MapPoint => ({ u, v });

/** The main route, beach to exit, kept clear of kelp so the way west reads as a corridor. */
const MAIN = [
  p(112, -24),
  p(118, -10),
  p(122, 6),
  p(112, 10),
  p(98, 2),
  p(80, -2),
  p(60, 4),
  p(40, 6),
  p(20, 4),
  p(0, 8),
  p(-18, 12),
  p(-34, 15),
  p(-50, 16),
  p(-64, 16.5),
  p(-76, 12),
  p(-92, 0),
  p(-114, -12),
];
/** The optional way down to McAbee Boulders, kept clear of kelp. */
const TO_MCABEE = [p(32, 5), p(18, -6), p(4, -16)];
/** The Anchovy Line's trail, north-east from the corridor into the bay toward Moss Landing. */
const ANCHOVY = [p(60, 4), p(72, 22), p(86, 38), p(100, 52), p(114, 66)];

/** The drifts of dead anchovies along the line, one water sample under each: the trail's clues. */
const DRIFTS = ANCHOVY.slice(1, 4);
/** The urchin patches on the barren, near enough the route and its finds that a diver has to stay off the floor. */
const URCHINS = [p(-36, 13), p(-24, 14), p(-42, 18), p(-31, 9.5)];

/** Crevices, each a slot whose far end hides something. */
const CREVICES = {
  breakwater: { at: p(121, 5), len: 4, half: 1.6, depth: 2.4 },
  east: { at: p(98, 10), len: 4, half: 1.6, depth: 2.4 },
  west: { at: p(20, 2), len: 4, half: 1.5, depth: 2.6 },
  barren: { at: p(-30, 19), len: 3.5, half: 1.5, depth: 2.2 },
};

/** The far end of a crevice, where its find lies. */
const deep = (c: (typeof CREVICES)[keyof typeof CREVICES]) =>
  p(c.at.u, c.at.v - 0.6);

/** The nests in the Kelp Corridors: the cabezon's in a granite nook off the route, the lingcod's on it. */
const CABEZON_NEST = p(88, 6.5);
const LINGCOD_NEST = p(46, 5);

/** A flat ledge at the waterline on the breakwater's west face, where the sick sea lion lies. */
const LEDGE = p(128.3, -6);
/** The healthy sea lions' loop around the breakwater's toe. */
const SEA_LION_LOOP = [
  p(116, -20),
  p(126, -16),
  p(126, 4),
  p(116, 8),
  p(112, -8),
];

/** The mid-route station line, where the McAbee branch leaves the main route, about halfway. */
const MID_LINE = p(32, 5);

/** Where the ammonite lies in McAbee's rubble. */
const AMMONITE = p(2, -20);

/** Where the swell can uncover lost dive gear, from the shallows out to the deep end of the Anchovy Line. */
const TIDE = [
  p(104, -20),
  p(116, -14),
  p(120, -2),
  p(114, 14),
  p(104, 6),
  p(94, -8),
  p(84, 10),
  p(76, -10),
  p(66, 8),
  p(54, -4),
  p(38, 12),
  p(26, -4),
  p(12, 8),
  p(10, -10),
  p(-6, -14),
  p(-14, 9),
  p(-26, 20),
  p(-46, 12),
  p(70, 26),
  p(84, 42),
  p(98, 56),
  p(110, 64),
];

/** The Surge Gate: a granite wall across the zone with one gap, at this u. */
const GATE_U = -64;
const GATE = { v0: 13, v1: 20 };

const LANES = [
  { path: MAIN.slice(2, 12), half: 2.6 },
  {
    path: [p(104, -6), p(80, -10), p(56, -6), p(36, -6), p(14, -8), p(0, -2)],
    half: 2.2,
  },
  { path: TO_MCABEE, half: 1.8 },
  { path: MAIN.slice(13), half: 2.4 },
];

const rocks = (z: Placer) => {
  // The breakwater: riprap from the beach out past its tip, breaking the surface.
  z.wall(p(130, -40), p(133, 14), 2.6);
  z.rock(LEDGE.u, LEDGE.v, 1.6, 0.35, { y: -0.4 });
  z.field({ at: p(125, -8), ru: 4, rv: 18 }, 22, 0.7, 1.8, { sy: 0.7 });
  z.field({ at: p(118, 10), ru: 6, rv: 5 }, 6, 0.6, 1.4);

  // Granite reef in the Kelp Corridors.
  for (const r of [
    { at: p(98, 6), ru: 8, rv: 5, n: 12 },
    { at: p(74, -6), ru: 7, rv: 4, n: 8 },
    { at: p(44, 10), ru: 9, rv: 5, n: 12 },
    { at: p(18, -2), ru: 8, rv: 5, n: 10 },
    { at: p(-12, 4), ru: 6, rv: 4, n: 6 },
  ]) {
    z.field(r, r.n, 0.6, 2.2, { avoid: LANES });
  }
  // The lingcod's rocks, sheltering its nest from the north.
  // The cabezon's nook: granite behind the nest to the north, where he lies on the rock.
  z.rock(CABEZON_NEST.u - 0.5, CABEZON_NEST.v + 2.4, 1.5, 0.7);
  z.rock(CABEZON_NEST.u + 2.2, CABEZON_NEST.v + 1.2, 1, 0.75);
  const den = z.rock(47, 8.5, 2.2, 0.65);
  z.onTop(den, 1.2, 0.8, 0.3, -0.2);
  z.rock(44, 9.5, 1.6, 0.7);

  // McAbee Boulders: pale fill heaped on the granite, nothing like the rock around it.
  // A nook in the heap, open to the south so the camera sees into it, holds the ammonite.
  z.field({ at: p(2, -20), ru: 6, rv: 4 }, 26, 0.35, 1.3, {
    stone: "fill",
    sy: 0.6,
    avoid: [{ path: [AMMONITE, p(AMMONITE.u, AMMONITE.v - 6)], half: 1.5 }],
  });
  z.field({ at: p(-8, -16), ru: 4, rv: 4 }, 5, 1, 2);
  z.field({ at: p(12, -14), ru: 4, rv: 3 }, 4, 1, 1.8);

  // A few rocks standing out of the Urchin Barren.
  z.field({ at: p(-34, 15), ru: 12, rv: 7 }, 7, 0.7, 1.8, { avoid: LANES });

  // The Surge Gate's wall, with its one gap.
  z.wall(p(GATE_U, -36), p(GATE_U, GATE.v0), 2.4);
  z.wall(p(GATE_U, GATE.v1), p(GATE_U, 76), 2.4);

  // Slabs of the cannery's foundations, until its walls and pilings are built.
  z.field({ at: p(-98, -4), ru: 12, rv: 8 }, 10, 1, 2.4, {
    stone: "fill",
    sy: 0.35,
    avoid: LANES,
  });
};

export const CANNERY_ROW: ZonePlan = {
  name: "Cannery Row",
  seed: 7,
  bounds: { u0: -122, u1: 134, v0: -40, v1: 72 },
  shore: (u) => -34 - 2 * smooth(40, 0, Math.abs(u)) + 8 * smooth(-50, -100, u),
  depth: (offshore) =>
    Math.max(-3, offshore < 15 ? offshore * 0.4 : 6 + (offshore - 15) * 0.17),
  mounds: [
    // The breakwater's toe and the reef around it.
    { at: p(124, -6), ru: 7, rv: 20, h: 1.4, ground: "reef" },
    // Granite reef under the kelp.
    { at: p(98, 6), ru: 9, rv: 6, h: 2, ground: "reef" },
    { at: CABEZON_NEST, ru: 4, rv: 3.5, h: 0.6, ground: "reef" },
    { at: p(74, -6), ru: 8, rv: 5, h: 1.5, ground: "reef" },
    { at: p(44, 10), ru: 10, rv: 6, h: 2.2, ground: "reef" },
    { at: p(18, -2), ru: 9, rv: 6, h: 1.8, ground: "reef" },
    { at: p(-12, 4), ru: 7, rv: 5, h: 1.2, ground: "reef" },
    // McAbee's heap of dumped fill.
    { at: p(2, -20), ru: 8, rv: 5.5, h: 1.8, ground: "fill" },
    // The barren is reef grazed bare.
    { at: p(-34, 15), ru: 15, rv: 8, h: 1, ground: "barren" },
    // The cannery's footing.
    { at: p(-98, -4), ru: 14, rv: 9, h: 1, ground: "fill" },
  ],
  ridges: [
    { from: p(131, -44), to: p(133, 16), half: 9, top: -1.5, ground: "reef" },
    {
      from: p(GATE_U, -44),
      to: p(GATE_U, GATE.v0 - 2),
      half: 6,
      top: -3,
      ground: "reef",
    },
    {
      from: p(GATE_U, GATE.v1 + 2),
      to: p(GATE_U, 90),
      half: 6,
      top: -3,
      ground: "reef",
    },
  ],
  crevices: Object.values(CREVICES),
  paint: [{ at: p(-34, 15), ru: 16, rv: 9, kind: "barren" }],
  groves: [
    { at: p(118, 12), ru: 8, rv: 7, n: 24 },
    { at: p(86, 0), ru: 26, rv: 14, n: 150 },
    { at: p(30, 5), ru: 28, rv: 15, n: 160 },
    { at: p(-2, -12), ru: 14, rv: 8, n: 40 },
    { at: p(-98, 12), ru: 10, rv: 7, n: 26 },
  ],
  lanes: LANES,
  clearings: [
    { ...p(112, -22), r: 5 },
    { ...LINGCOD_NEST, r: 3 },
    { ...CABEZON_NEST, r: 2.5 },
    { ...MID_LINE, r: 3.5 },
  ],
  stations: [
    { id: "beach", name: "San Carlos Beach", at: p(112, -23) },
    { id: "mid", name: "McAbee Fork", at: MID_LINE },
    { id: "exit", name: "Cannery Row exit", at: p(-114, -12) },
  ],
  areas: [
    {
      id: "beach",
      beat: 1,
      name: "San Carlos Beach",
      sub: "Shore entry",
      minutes: 1,
      guide:
        "Swim with {swim}. Above you on the breakwater a sea lion is convulsing: the reason you're here.",
      at: p(112, -22),
      r: 11,
      light: { water: 0x35_60_4f, dark: 0.7, reach: 1.7, sun: 1 },
    },
    {
      id: "breakwater",
      beat: 2,
      name: "The Breakwater",
      sub: "Sea lions hauled out above",
      minutes: 3,
      guide:
        "{rise} to the surface beside the seizing sea lion and hold {act} to calm it. {sink} to the rocks for nudibranchs and the wolf eel's den; {labels} shows what your lamp reaches.",
      at: p(122, 0),
      r: 15,
      light: { water: 0x2f_5a_4c, dark: 0.78, reach: 1.45, sun: 0.9 },
    },
    {
      id: "kelp",
      beat: 3,
      name: "Kelp Corridors",
      sub: "Lingcod and cabezon nests",
      minutes: 3,
      at: p(58, 2),
      r: 46,
      light: { water: 0x34_48_26, dark: 0.85, reach: 1.2, sun: 0.75 },
    },
    {
      id: "mcabee",
      beat: 4,
      name: "McAbee Boulders",
      sub: "Optional · the ammonite",
      minutes: 3,
      optional: true,
      at: p(2, -19),
      r: 12,
      light: { water: 0x30_48_3c, dark: 0.82, reach: 1.3, sun: 0.8 },
    },
    {
      id: "anchovy",
      beat: 5,
      name: "The Anchovy Line",
      sub: "Clue trail toward Moss Landing",
      minutes: 2,
      guide:
        "Dead anchovies hang in a line out into the bay. Bag a water sample under each drift: the readings are the clue. It's deep out here, so {rise} to the surface for air.",
      at: p(80, 30),
      r: 30,
      light: { water: 0x10_28_3a, dark: 0.9, reach: 1.05, sun: 0.5 },
    },
    {
      id: "barren",
      beat: 6,
      name: "Urchin Barren",
      sub: "A red herring",
      minutes: 2,
      guide:
        "Kelp grazed down to bare rock by purple urchins. Keep a body length off the floor, or {sink} into their spines. Bag a water sample here to set against the Anchovy Line's.",
      at: p(-34, 15),
      r: 17,
      light: { water: 0x2c_4a_48, dark: 0.8, reach: 1.3, sun: 0.9 },
    },
    {
      id: "surge",
      beat: 7,
      name: "Surge Gate",
      sub: "Co-op: anchor and swim",
      minutes: 1,
      at: p(GATE_U, 16.5),
      r: 10,
      light: { water: 0x18_32_38, dark: 0.9, reach: 1.05, sun: 0.5 },
    },
    {
      id: "ruins",
      beat: 8,
      name: "Cannery Ruins",
      sub: "Boss · giant Pacific octopus",
      minutes: 3,
      at: p(-98, -2),
      r: 26,
      light: { water: 0x05_0b_10, dark: 0.95, reach: 0.95, sun: 0.2 },
    },
  ],
  route: { main: MAIN, branches: [TO_MCABEE, ANCHOVY], clues: DRIFTS },
  rocks,
  populate: (z) => {
    const drone = [
      mapPoint(-20, 16, -4.5),
      mapPoint(-40, 22, -5),
      mapPoint(-46, 10, -4),
      mapPoint(-28, 6, -4.5),
    ];
    const lie = (id: string, item: ItemKey, at: MapPoint) => ({
      id,
      item,
      at: z.onFloor(at.u, at.v, 0.08),
    });
    return {
      spawns: [mapPoint(110, -21, -2), mapPoint(114, -21, -2)],
      creatures: [
        // The sick sea lion lies hauled out on the ledge; two healthy ones loop the breakwater's toe.
        {
          id: "sealion-sick",
          kind: "sealion",
          at: mapPoint(LEDGE.u, LEDGE.v, 0.35),
        },
        ...[0, 2].map((start, i): CreatureSpawn => {
          const loop = [
            ...SEA_LION_LOOP.slice(start),
            ...SEA_LION_LOOP.slice(0, start),
          ].map((q) => mapPoint(q.u, q.v, -3 - i));
          return {
            id: `sealion-${i + 1}`,
            kind: "sealion",
            variant: "healthy",
            at: loop[0],
            route: loop,
          };
        }),
        {
          id: "lingcod",
          kind: "lingcod",
          at: z.onFloor(LINGCOD_NEST.u, LINGCOD_NEST.v),
        },
        {
          id: "cabezon",
          kind: "cabezon",
          at: z.onFloor(CABEZON_NEST.u, CABEZON_NEST.v),
        },
        // Schools over each nest scatter when its guard starts hunting; a third mills in open kelp.
        { id: "rockfish-cabezon", kind: "rockfish", at: z.onFloor(89, 5, 3.5) },
        { id: "rockfish-lingcod", kind: "rockfish", at: z.onFloor(48, 3, 3.5) },
        { id: "rockfish-kelp", kind: "rockfish", at: z.onFloor(68, 0, 4) },
        { id: "drone", kind: "drone", at: drone[0], route: drone },
        // Dead anchovies hang in midwater over each sample on the line.
        ...DRIFTS.map((d, i): CreatureSpawn => ({
          id: `anchovies-${i + 1}`,
          kind: "anchovies",
          at: z.onFloor(d.u, d.v, 5),
        })),
        ...URCHINS.map((u, i): CreatureSpawn => ({
          id: `urchins-${i + 1}`,
          kind: "urchins",
          at: z.onFloor(u.u, u.v),
        })),
      ],
      loot: [
        // On open sand by the line, so the first find teaches bagging.
        lie("urchin-beach", "urchin-test", p(108, -18)),
        lie("abalone-breakwater", "abalone-shell", p(126, -10)),
        // On the breakwater's rocks, the tutorial's specimens; the wolf eel keeps to its den.
        lie("nudibranch-breakwater", "opalescent-nudibranch", p(127, -14)),
        lie("sea-lemon-breakwater", "sea-lemon", p(124.5, 2)),
        lie("wolf-eel-den", "wolf-eel", deep(CREVICES.breakwater)),
        lie("snail-east", "turban-snail", p(92, -4)),
        lie("snail-west", "turban-snail", p(26, 11)),
        lie("star-crevice", "sunflower-star", deep(CREVICES.east)),
        lie("star-west", "sunflower-star", deep(CREVICES.west)),
        lie("ammonite", "ammonite", AMMONITE),
        // Nitrate climbs sample by sample out along the line; the barren's is ordinary water.
        ...(
          [
            "nitrate-anchovy-1",
            "nitrate-anchovy-2",
            "nitrate-anchovy-3",
          ] as const
        ).map((item, i) =>
          lie(item, item, p(DRIFTS[i].u + 1, DRIFTS[i].v - 1))
        ),
        lie("bloom-anchovy", "bloom-sample", p(99, 51)),
        lie("nitrate-barren", "nitrate-barren", p(-29, 13)),
        lie("urchin-barren", "urchin-test", p(-36, 13)),
        lie("urchin-crevice", "urchin-test", deep(CREVICES.barren)),
      ],
      tide: TIDE.map((t) => z.onFloor(t.u, t.v, 0.4)),
      jellies: [
        // Nettles between the drifts, clear of them so they do not outshine the dead fish.
        { ...mapPoint(64, 16, -4), scale: 0.7, phase: 0, hero: false },
        { ...mapPoint(78, 31, -6), scale: 1.25, phase: 3.3, hero: true },
        { ...mapPoint(94, 46, -7), scale: 0.6, phase: 6.1, hero: false },
      ],
    };
  },
};
