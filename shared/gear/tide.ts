import { SPECIES } from "../creatures";
import type { Level, Point } from "../level";
import type { Haul } from "../loot/haul";
import { rollPiece } from "./roll";

/**
 * Lost dive gear the swell uncovers. Each time the party goes in from the station, new pieces
 * replace the ones it took last time, at places picked from the level's `tide`; those it left
 * stay where they lie. The deeper a place, the better its gear tends to be.
 */
const TIDE_IDS = Array.from({ length: 6 }, (_, i) => `tide-${i + 1}`);

/** The loot id of what a creature leaves. */
export const rewardId = (creature: string) => `gear-${creature}`;

/** Every loot id gear can have in a level, so the client can set up each one's label ahead of time. */
export const gearIds = (level: Level) => [
  ...TIDE_IDS,
  ...level.creatures
    .filter((s) => SPECIES[s.kind].gear)
    .map((s) => rewardId(s.id)),
];

/** The share a place's depth adds to its luck: nothing in the shallows, about as much again at 13 m. */
const depthLuck = (p: Point) => Math.max(0, (-p.y - 5) / 8);

export const scatter = (
  level: Level,
  haul: Haul,
  luck: number,
  owned: Set<string>,
  rng: () => number
) => {
  const taken = new Set<Point>();
  for (const p of level.tide) {
    if (haul.lyingNear(p, 1.5)) {
      taken.add(p);
    }
  }
  for (const id of TIDE_IDS) {
    const free = level.tide.filter((p) => !taken.has(p));
    if (haul.out(id) || !free.length) {
      continue;
    }
    const at = free[Math.floor(rng() * free.length)];
    taken.add(at);
    haul.lay(id, rollPiece(rng, luck + depthLuck(at), owned), at);
  }
};
