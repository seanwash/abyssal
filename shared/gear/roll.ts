import { MAKES, NAMED, SLOT_ORDER, STATS, TIERS } from "./gear";
import type { Line, NamedKey, Piece, Slot, StatKey, Tier } from "./gear";

/** What a creature leaves for the divers besides its find: `least` sets the lowest tier, and `named` gives one piece outright. */
export interface Reward {
  least?: Tier;
  named?: NamedKey;
}

/** The chance of each tier before luck; the rest are tuned. */
const NAMED_CHANCE = 0.06;
const RARE_CHANCE = 0.24;
/** However lucky the divers, no more than this many are named, or rare and named together. */
const MOST_NAMED = 0.25;
const MOST_FINE = 0.8;

/** A rare piece's name is one of each. */
const FIRST = [
  "Kelp",
  "Harbor",
  "Fog",
  "Tide",
  "Lantern",
  "Granite",
  "Moon",
  "Sardine",
  "Pelican",
  "Whaler’s",
  "Current",
  "Silver",
];
const SECOND = [
  "Whisper",
  "Vigil",
  "Drift",
  "Promise",
  "Hush",
  "Compass",
  "Song",
  "Keeper",
  "Errand",
  "Mercy",
  "Watch",
  "Wake",
];

type Rng = () => number;

const pick = <T>(rng: Rng, from: readonly T[]): T =>
  from[Math.min(from.length - 1, Math.floor(rng() * from.length))];

/** A value in a stat's range, rounded to a whole percent. */
const rollLine = (rng: Rng, key: StatKey): Line => {
  const [lo, hi] = STATS[key].roll;
  return [key, Math.round((lo + rng() * (hi - lo)) * 100) / 100];
};

const rollTier = (rng: Rng, luck: number, least: Tier): Tier => {
  if (least === "named") {
    return "named";
  }
  const f = 1 + Math.max(0, luck);
  const fine = Math.min(MOST_FINE, (NAMED_CHANCE + RARE_CHANCE) * f);
  const best = Math.min(MOST_NAMED, NAMED_CHANCE * f);
  // Rolling only among the tiers allowed keeps named against rare at the same odds.
  const r = rng() * (least === "rare" ? fine : 1);
  if (r < best) {
    return "named";
  }
  return r < fine ? "rare" : "tuned";
};

const id = (rng: Rng) =>
  Array.from({ length: 10 }, () => Math.floor(rng() * 36).toString(36)).join(
    ""
  );

const namedPiece = (rng: Rng, key: string): Piece => {
  const n = NAMED[key];
  return {
    id: id(rng),
    slot: n.slot,
    tier: "named",
    name: n.name,
    make: pick(rng, MAKES[n.slot].makes),
    lines: n.lines.map((l): Line => [...l]),
    named: key,
  };
};

/** `n` different stats from `from`, each rolled. */
const extras = (rng: Rng, from: StatKey[], n: number) => {
  const left = [...from];
  return Array.from({ length: n }, () => {
    const [key] = left.splice(Math.floor(rng() * left.length), 1);
    return rollLine(rng, key);
  });
};

/**
 * A new piece. `luck` raises the odds of the finer tiers, as a share of the usual ones. A named
 * piece is one the party does not have yet, by the keys in `owned`, until it has them all.
 */
export const rollPiece = (
  rng: Rng,
  luck: number,
  owned: Set<string>,
  { least = TIERS[0], named }: Reward = {}
): Piece => {
  if (named) {
    return namedPiece(rng, named);
  }
  const tier = rollTier(rng, luck, least);
  if (tier === "named") {
    const all = Object.keys(NAMED).filter((k) => !NAMED[k].gift);
    const unseen = all.filter((k) => !owned.has(k));
    return namedPiece(rng, pick(rng, unseen.length ? unseen : all));
  }
  const slot: Slot = pick(rng, SLOT_ORDER);
  const { makes, main, extra } = MAKES[slot];
  const make = pick(rng, makes);
  const more = extras(rng, extra, tier === "rare" ? 3 : 1);
  return {
    id: id(rng),
    slot,
    tier,
    name:
      tier === "rare"
        ? `${pick(rng, FIRST)} ${pick(rng, SECOND)}`
        : `${STATS[more[0][0]].prefix} ${make}`,
    make,
    lines: [rollLine(rng, main), ...more],
  };
};
