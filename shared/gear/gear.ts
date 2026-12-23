import { ITEMS } from "../loot/items";
import type { ItemKey } from "../loot/items";

/**
 * Gear a diver wears, one piece per slot, and what it changes. A piece carries stats, and a named
 * one also a power that changes a rule of the dive. What a diver wears and the Atlas families the
 * party has filled add up to a `Build`, which the arena, the haul and the client read. No gear is
 * made from an animal: a piece named for one borrows what that animal does.
 */

export const SLOTS = {
  tank: { name: "Tank", item: "gear-tank" },
  fins: { name: "Fins", item: "gear-fins" },
  lamp: { name: "Lamp", item: "gear-lamp" },
  rig: { name: "Rig", item: "gear-rig" },
} as const satisfies Record<string, { name: string; item: ItemKey }>;

export type Slot = keyof typeof SLOTS;
export const SLOT_ORDER = Object.keys(SLOTS) as Slot[];

/** How rare a piece is, from most common to rarest. */
export const TIERS = ["tuned", "rare", "named"] as const;
export type Tier = (typeof TIERS)[number];

/** A stat's line on a piece: `gain` for more of a good thing, `less` for a drawback. */
interface Stat {
  /** What a tuned piece with this extra line is called, before its make. */
  prefix: string;
  gain: string;
  less: string;
  /** The least and most one line rolls. */
  roll: readonly [number, number];
  /** Counted in whole things, such as bag slots, rather than a share. */
  whole?: boolean;
}

export const STATS = {
  air: {
    prefix: "Unhurried",
    gain: "less air used",
    less: "more air used",
    roll: [0.05, 0.12],
  },
  depth: {
    prefix: "Midnight",
    gain: "less extra air used by depth",
    less: "more extra air used by depth",
    roll: [0.15, 0.35],
  },
  guard: {
    prefix: "Barnacled",
    gain: "less air lost to bites and shocks",
    less: "more air lost to bites and shocks",
    roll: [0.1, 0.22],
  },
  swim: {
    prefix: "Mackerel",
    gain: "faster swimming",
    less: "slower swimming",
    roll: [0.03, 0.08],
  },
  calm: {
    prefix: "Gentle",
    gain: "faster calming",
    less: "slower calming",
    roll: [0.08, 0.18],
  },
  reload: {
    prefix: "Quick",
    gain: "faster harpoon and sonar",
    less: "slower harpoon and sonar",
    roll: [0.1, 0.22],
  },
  harpoon: {
    prefix: "Barbed",
    gain: "stronger harpoon",
    less: "weaker harpoon",
    roll: [0.15, 0.4],
  },
  ping: {
    prefix: "Echoing",
    gain: "farther, longer sonar",
    less: "shorter sonar",
    roll: [0.15, 0.35],
  },
  medic: {
    prefix: "Kindly",
    gain: "faster reviving and passing air",
    less: "slower reviving and passing air",
    roll: [0.2, 0.45],
  },
  light: {
    prefix: "Moonlit",
    gain: "farther lamp",
    less: "shorter lamp",
    roll: [0.1, 0.22],
  },
  luck: {
    prefix: "Beachcomber’s",
    gain: "better gear found",
    less: "worse gear found",
    roll: [0.12, 0.3],
  },
  bag: {
    prefix: "Deep-pocketed",
    gain: "bag slot",
    less: "fewer bag slots",
    roll: [1, 1],
    whole: true,
  },
  aura: {
    prefix: "Schooling",
    gain: "less air used by your buddy nearby",
    less: "more air used by your buddy nearby",
    roll: [0.08, 0.16],
  },
} as const satisfies Record<string, Stat>;

export type StatKey = keyof typeof STATS;
const STAT_ORDER = Object.keys(STATS) as StatKey[];
/** One stat a piece carries and how much of it. */
export type Line = [StatKey, number];

/** Each slot's makes, its main stat, and the extra lines it can roll. */
export const MAKES: Record<
  Slot,
  { makes: string[]; main: StatKey; extra: StatKey[] }
> = {
  tank: {
    makes: ["Steel 72", "Aluminum 80", "Twin 45s"],
    main: "air",
    extra: ["depth", "guard", "swim", "medic", "aura"],
  },
  fins: {
    makes: ["Rubber Fins", "Split Fins", "Long Blades"],
    main: "swim",
    extra: ["air", "guard", "reload", "calm"],
  },
  lamp: {
    makes: ["Dive Torch", "Canister Light", "Helmet Lamp"],
    main: "light",
    extra: ["calm", "luck", "ping", "depth", "aura"],
  },
  rig: {
    makes: ["Harness", "Backplate", "Dive Vest"],
    main: "guard",
    extra: ["harpoon", "reload", "bag", "medic", "ping", "luck"],
  },
};

/** A named piece: its fixed stats, the rule its power changes, and what it is named for. */
export interface Named {
  name: string;
  slot: Slot;
  lines: Line[];
  power: string;
  note: string;
  /** Never found by chance: only a species that names it in its `gear` leaves it, such as a boss. */
  gift?: boolean;
}

const named = {
  "elephant-seal": {
    name: "Elephant Seal’s Breath",
    slot: "tank",
    lines: [["air", 0.1]],
    power:
      "Depth costs you no extra air. The surface refills you half as fast.",
    note: "Northern elephant seals from Año Nuevo dive past a kilometre and a half, with only minutes at the surface between dives.",
  },
  siphonophore: {
    name: "Siphonophore’s Thread",
    slot: "tank",
    lines: [
      ["air", 0.08],
      ["aura", 0.12],
    ],
    power: "While your buddy is near, your air and theirs even out.",
    note: "A siphonophore is a colony on one long stem. What any one of them eats feeds all the others.",
  },
  killdeer: {
    name: "Killdeer’s Feint",
    slot: "fins",
    lines: [
      ["swim", 0.06],
      ["guard", 0.1],
    ],
    power:
      "Animals and machines go for you before your buddy, and their hits cost you a third less.",
    note: "A killdeer drags a wing as if it were broken, to lead danger away from its nest.",
  },
  mola: {
    name: "Mola’s Bask",
    slot: "fins",
    lines: [["swim", 0.05]],
    power:
      "Surfacing fills your tank at once. Back below, you swim a quarter faster for 12 seconds.",
    note: "Ocean sunfish lie at the surface to warm up again between dives into cold water.",
  },
  ricketts: {
    name: "Ricketts’s Lantern",
    slot: "lamp",
    lines: [
      ["light", 0.12],
      ["calm", 0.12],
    ],
    power:
      "An animal you have been calming never slips back while it waits, and holding on too long costs half as much.",
    note: "Ed Ricketts ran a lab on Cannery Row and taught a generation to look at the whole tide pool at once.",
  },
  dolphin: {
    name: "Dolphin’s Melon",
    slot: "lamp",
    lines: [
      ["light", 0.1],
      ["ping", 0.2],
    ],
    power:
      "Your sonar pings soothe every sick animal they reach. You still finish calming it by hand.",
    note: "The melon is the rounded forehead a dolphin uses to focus its clicks into a beam.",
  },
  otter: {
    name: "Otter’s Pocket",
    slot: "rig",
    lines: [
      ["bag", 3],
      ["air", -0.1],
    ],
    power: "Three more finds in your bag, and the weight of them.",
    note: "A sea otter keeps food, and often a favourite rock, in the loose skin under its arm.",
  },
  platt: {
    name: "Platt’s Axe",
    slot: "rig",
    lines: [
      ["guard", 0.12],
      ["harpoon", 0.15],
    ],
    power: "Your harpoon goes through plating from any side.",
    note: "Julia Platt, zoologist and mayor of Pacific Grove, took an axe to the gate that closed the public beach, then founded the refuge next door.",
  },
} as const satisfies Record<string, Named>;

export type NamedKey = keyof typeof named;
/** Every named piece by its key. Lookups take any string, since saves carry the key as text. */
export const NAMED: Record<string, Named> = named;

/** A piece of gear, wherever it is: on the reef, in a bag or in the party's locker. */
export interface Piece {
  id: string;
  slot: Slot;
  tier: Tier;
  name: string;
  /** What kind of tank, fins, lamp or rig it is. */
  make: string;
  lines: Line[];
  /** The named piece it is, whose power it has. */
  named?: string;
}

/** Atlas families: once the party has logged every one of `items`, both divers have the boon. */
export const FAMILIES: {
  name: string;
  items: ItemKey[];
  boon: Line;
}[] = [
  {
    name: "Kelp grazers",
    items: ["urchin-test", "turban-snail", "abalone-shell"],
    boon: ["swim", 0.05],
  },
  {
    name: "Patients",
    items: ["sealion-swab", "lingcod-swab", "cabezon-swab"],
    boon: ["calm", 0.1],
  },
  {
    name: "Reef portraits",
    items: ["opalescent-nudibranch", "sea-lemon", "wolf-eel", "sunflower-star"],
    boon: ["luck", 0.2],
  },
];

/** How many of a family's finds are among the logged `items`. */
export const familyCount = (f: { items: string[] }, items: Set<string>) =>
  f.items.filter((i) => items.has(i)).length;

/** Everything a diver's gear and the party's families add up to. */
export interface Build {
  stats: Record<StatKey, number>;
  powers: Set<string>;
}

export const sumBuild = (pieces: Piece[], logged: Set<string>): Build => {
  const stats = Object.fromEntries(STAT_ORDER.map((k) => [k, 0])) as Record<
    StatKey,
    number
  >;
  const boons = FAMILIES.filter(
    (f) => familyCount(f, logged) === f.items.length
  ).map((f) => f.boon);
  for (const [k, v] of [...pieces.flatMap((p) => p.lines), ...boons]) {
    stats[k] += v;
  }
  return {
    stats,
    powers: new Set(pieces.flatMap((p) => (p.named ? [p.named] : []))),
  };
};

export const NO_GEAR: Build = sumBuild([], new Set());

export const has = (b: Build, power: NamedKey) => b.powers.has(power);

/** What is left of a cost after a build takes `share` off it: never less than two fifths. */
export const spared = (share: number) => 1 - Math.min(0.6, share);

/** One stat as a line of text, such as "+12% faster calming". */
export const lineText = ([key, v]: Line) => {
  const s: Stat = STATS[key];
  const n = s.whole ? `${Math.abs(v)}` : `${Math.round(Math.abs(v) * 100)}%`;
  const plural = s.whole && v > 1 ? "s" : "";
  return `${s.whole && v > 0 ? "+" : ""}${n} ${v < 0 ? s.less : s.gain}${plural}`;
};

/** A build's stats that are not zero, in the order pieces list them. */
export const buildLines = (stats: Record<StatKey, number>): Line[] =>
  STAT_ORDER.map((k): Line => [k, stats[k]]).filter(
    ([, v]) => Math.abs(v) > 0.004
  );

export const isGear = (item: string) => ITEMS[item]?.category === "gear";
export const isStat = (k: unknown): k is StatKey =>
  typeof k === "string" && Object.hasOwn(STATS, k);
export const isSlot = (k: unknown): k is Slot =>
  typeof k === "string" && Object.hasOwn(SLOTS, k);
