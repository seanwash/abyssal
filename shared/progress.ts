import { SPECIES } from "./creatures";
import type { Creature } from "./creatures/common";
import { areaAt, floorHeight, toMap, toWorld } from "./level";
import type { Level, Point, Station } from "./level";

/**
 * How far the divers have come this evening, which a room keeps until it closes. The last station
 * line a diver passed is where a wipe brings both divers back. An area whose animals are all
 * calmed and whose machines are all wrecked stays that way for the evening. A wipe resets only the
 * areas the divers were in, and there only what was not yet calmed or wrecked.
 */

/** A diver this near a station's line, across the water, has passed it. */
const PASS = 6;

/** Where the diver in seat `slot` goes into the water at station `s`: beside its line, a little down. */
export const lineEntry = (level: Level, s: Station, slot: number): Point => {
  const m = toMap(s.x, s.z);
  const w = toWorld(m.u + (slot ? 2 : -2), m.v + 2);
  const y = Math.min(-1.2, Math.max(-2, floorHeight(level, w.x, w.z) + 1));
  return { x: w.x, y, z: w.z };
};

export class Progress {
  /** The id of the last station line a diver passed. */
  line: string;
  private readonly level: Level;
  /** Each creature's area, by creature id: the area its spawn lies in. */
  private areaOf = new Map<string, string>();
  /** The areas with something to calm or wreck, and those of them that are clear. */
  private fights = new Set<string>();
  private clear = new Set<string>();

  constructor(level: Level) {
    this.level = level;
    const [first] = level.stations;
    if (!first) {
      throw new Error(`${level.name} has no station`);
    }
    this.line = first.id;
    for (const s of level.creatures) {
      const area = areaAt(level, s.at.x, s.at.z)?.id ?? "";
      this.areaOf.set(s.id, area);
      const sp = SPECIES[s.kind];
      if (!sp.done(sp.spawn(s))) {
        this.fights.add(area);
      }
    }
  }

  /** The station whose line is the checkpoint. */
  station(): Station {
    const s = this.level.stations.find((x) => x.id === this.line);
    if (!s) {
      throw new Error(`No station ${this.line} in ${this.level.name}`);
    }
    return s;
  }

  /** Marks the station line one of `divers` is at as passed. Returns it when it is a new checkpoint. */
  pass(divers: Point[]): Station | null {
    for (const s of this.level.stations) {
      if (
        s.id !== this.line &&
        divers.some((d) => Math.hypot(d.x - s.x, d.z - s.z) < PASS)
      ) {
        this.line = s.id;
        return s;
      }
    }
    return null;
  }

  /** The areas with a fight whose every creature in `creatures` is now done, each returned once. */
  newlyClear(creatures: Creature[]): string[] {
    const open = new Set<string>();
    for (const c of creatures) {
      if (!SPECIES[c.kind].done(c)) {
        open.add(this.area(c.id));
      }
    }
    const out = [...this.fights].filter(
      (a) => !open.has(a) && !this.clear.has(a)
    );
    for (const a of out) {
      this.clear.add(a);
    }
    return out;
  }

  /** The ids of the areas the points lie in. */
  areasAt(points: Point[]) {
    return new Set(points.map((p) => areaAt(this.level, p.x, p.z)?.id ?? ""));
  }

  /** The area a creature belongs to. */
  area(id: string) {
    return this.areaOf.get(id) ?? "";
  }
}
