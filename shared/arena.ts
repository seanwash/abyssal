import { SURFACE_Y } from "./constants";
import { SPECIES } from "./creatures";
import type { CreatureEvent } from "./creatures";
import { Agitation } from "./creatures/calm";
import { dist3 } from "./creatures/common";
import type { Creature, CreatureShape, World } from "./creatures/common";
import { has, NO_GEAR, spared } from "./gear/gear";
import type { Build, Piece } from "./gear/gear";
import {
  buddyReach,
  canHarpoon,
  canPing,
  PING,
  reviveSpeed,
  SHARE_KEEP,
  SHARE_RATE,
  wouldShare,
} from "./kits";
import type { Level, Point } from "./level";
import { clearLine, collide } from "./physics";
import { lineEntry, Progress } from "./progress";
import type { DiverSim } from "./protocol";

/**
 * The fight: air, buddy breathing, what the action key acts on, and wipes. Each kind of creature
 * lives in its own module under `creatures/`, and this file runs them all the same way. What
 * stays done for the evening and where a wipe starts the divers again is `progress.ts`'s. The server runs these rules; the client only draws their results and predicts which target
 * the action key would pick.
 */

export const AIR_MAX = 100;
const HARPOON_RELOAD = 0.55;
const REVIVE_TIME = 2.5;
const REVIVE_AIR = 40;
const SHARED_AIR = 15;
const SURFACE_REFILL = 28;
/** A diver this near the surface breathes there. */
const BREATHES = 1.6;
/** Seconds after both divers are down before they start again at the last station line. */
const WIPE_RESET = 4;
/** Seconds every creature backs off after a diver runs out of air, so the buddy can reach them. */
const RESCUE_WINDOW = 6;
/** How near a buddy has to be for gear that helps them both, and how fast one that evens out their air moves it, each second. */
const TOGETHER = 8;
const EVEN_RATE = 12;
/** What a surfacing with Mola's Bask gives below: how much faster it swims, and for how many seconds. */
const BASK = { speed: 0.25, time: 12 };
/** Calm a soothing ping gives each animal it reaches, and the most it can bring one to. */
const PING_CALM = 0.2;
const PING_CALM_MOST = 0.95;

export const PHASE = { dive: 0, wiped: 1 } as const;

export interface ArenaDiver {
  id: string;
  sim: DiverSim;
  /** Its seat, which decides which side of a station's line it goes in at. */
  slot: number;
  /** Its kit's key in `kits.ts`, or "" before it picks one. */
  kit: string;
  air: number;
  down: boolean;
  /** Buddy-breathing progress while down, 0 to 1. */
  revive: number;
  act: boolean;
  /** Whether the action key was held the tick before, so a press can be told from a hold. */
  actWas: boolean;
  /** Seconds before its tool is ready again. */
  reload: number;
  /** Seconds between harpoon shots. */
  reloadTime: number;
  /** What the action key aimed at this tick, while it was held. */
  target: Target | null;
  /** What its gear adds up to. It changes only at the station. */
  build: Build;
  /** Seconds it still swims faster after surfacing with Mola's Bask. */
  bask: number;
}

/** How fast a diver swims, as a multiple of the usual, in the precision clients are sent. */
export const swimSpeed = (d: ArenaDiver) =>
  Math.fround(
    1 +
      d.build.stats.swim +
      (d.bask > 0 && d.sim.y < SURFACE_Y - BREATHES ? BASK.speed : 0)
  );

/** The fight's own events: every species shares them, and the HUD and main.ts play them. */
export type FightEvent =
  | "harpoon"
  | "ping"
  | "found"
  | "shared"
  | "glanced"
  | "agitated"
  | "bite"
  | "shock"
  | "calmed"
  | "wrecked"
  | "down"
  | "revived"
  | "clear"
  | "checkpoint"
  | "wiped"
  | "reset"
  | "bagged"
  | "pried"
  | "dropped"
  | "returned"
  | "aboard"
  | "dived";

/**
 * A table of what to do for each of the fight's own events. A species' own event fails typecheck
 * in it, since only that creature's view plays those.
 */
export type FightTable<T> = Partial<
  Record<FightEvent, T> & Record<CreatureEvent, never>
>;

/**
 * Something that happened this tick, broadcast to clients for effects and messages. `k` is one of
 * the fight's own events, or a `CreatureEvent` that a species names for itself about the creature
 * `id`, which only that creature's view plays.
 */
export interface Fx {
  k: FightEvent | CreatureEvent;
  id?: string;
  by?: string;
  p?: [number, number, number];
  q?: [number, number, number];
  t?: number;
  /** The item a loot event is about, by its key in `shared/loot/items.ts`. */
  item?: string;
  /** The piece of gear a loot event is about. */
  gear?: Piece;
  /** How far a ping reached, in metres. */
  r?: number;
  /** How many finds a loot event covers. */
  n?: number;
  /** The area or station a progress event is about, by its id in the level. */
  place?: string;
  /** The areas a reset covers, by id. */
  areas?: string[];
}

/** What the action key would do, and to whom: buddy-breathe a downed diver, a creature's action, or one of a `Reachable`'s. */
export interface Target {
  kind: "buddy" | "share" | "calm" | "harpoon" | Reachable["kind"];
  id: string;
}

/**
 * Something other than a diver or a creature that the action key can aim at, such as a find on
 * the floor or the station's line. Its own module decides what the action does.
 */
export interface Reachable extends Located {
  kind: "bag" | "pry" | "climb";
  /** How far the action key reaches it, in metres of 3D distance. */
  range: number;
  /** Within this distance the action key reaches it whichever way the diver faces. */
  reachAround: number;
}

interface Located {
  id: string;
  x: number;
  y: number;
  z: number;
}

/**
 * How far the action key has to reach a creature `dx, dy, dz` away, counting height at half
 * weight, since height is the hardest distance to judge in the isometric view.
 */
export const reachDistance = (dx: number, dy: number, dz: number) =>
  Math.hypot(dx, dy * 0.5, dz);

/** How squarely `dx, dy, dz` lies in front of a diver facing along `fx, fz`, counting height at half weight. */
const ahead = (fx: number, fz: number, dx: number, dy: number, dz: number) =>
  (dx * fx + dz * fz) / Math.max(1e-6, Math.hypot(dx, dy * 0.5, dz));

/** The nearest pick so far, and how far it is. */
interface Pick {
  target: Target | null;
  dist: number;
}

/** A diver as the action key sees it. */
type Buddy = Located & { down: boolean; air: number };

/**
 * The nearest buddy the kit `me` carries reaches: a downed one to buddy-breathe, or else, for a
 * medic, one running low to pass air to.
 */
const pickBuddy = (
  me: Located & { kit: string; air: number },
  divers: Buddy[]
): Target | null => {
  const near = divers
    .filter((d) => d.id !== me.id)
    .map((d) => ({ d, dist: Math.hypot(d.x - me.x, d.y - me.y, d.z - me.z) }))
    .filter(({ dist }) => dist < buddyReach(me.kit))
    .toSorted((a, b) => a.dist - b.dist);
  const down = near.find(({ d }) => d.down);
  if (down) {
    return { kind: "buddy", id: down.d.id };
  }
  const low = near.find(({ d }) => wouldShare(me.kit, me, d));
  return low ? { kind: "share", id: low.d.id } : null;
};

/** The nearest creature still in the fight that the action key reaches from `me`, facing along `fx, fz`, with the kit `me` carries. */
const pickCreature = (
  level: Level,
  me: Located & { kit: string },
  fx: number,
  fz: number,
  creatures: (Located & CreatureShape)[]
) => {
  let best: Pick = { target: null, dist: Infinity };
  for (const c of creatures) {
    const sp = SPECIES[c.kind];
    if (
      !sp ||
      sp.done(c) ||
      sp.hidden?.(c) ||
      (sp.action === "harpoon" && !canHarpoon(me.kit))
    ) {
      continue;
    }
    const dx = c.x - me.x;
    const dy = c.y - me.y;
    const dz = c.z - me.z;
    const dist = reachDistance(dx, dy, dz);
    if (dist > sp.range || dist >= best.dist) {
      continue;
    }
    if (ahead(fx, fz, dx, dy, dz) < 0.2 && dist > sp.reachAround) {
      continue;
    }
    if (sp.needsSight && !clearLine(level, me, c)) {
      continue;
    }
    best = { target: { kind: sp.action, id: c.id }, dist };
  }
  return best;
};

/** The nearest `Reachable` the action key reaches, if it is nearer than `best`; otherwise `best`. */
const pickReachable = (
  me: Located,
  fx: number,
  fz: number,
  reach: Reachable[],
  nearest: Pick
) => {
  let best = nearest;
  for (const r of reach) {
    const dx = r.x - me.x;
    const dy = r.y - me.y;
    const dz = r.z - me.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > r.range || dist >= best.dist) {
      continue;
    }
    if (ahead(fx, fz, dx, dy, dz) < 0.2 && dist > r.reachAround) {
      continue;
    }
    best = { target: { kind: r.kind, id: r.id }, dist };
  }
  return best;
};

/**
 * What the action key would act on for a diver at `me` facing `me.yaw` with the kit `me.kit`: a
 * buddy within reach to revive or pass air to always comes first, otherwise the nearest creature
 * still in the fight that is in front and that its kit can act on. "In front" is a wide cone that
 * counts height at half weight, so a creature below or above the diver still counts when it is
 * ahead. Nothing in front leaves the key to the kit, such as the sonar's ping.
 */
export const pickTarget = (
  level: Level,
  me: Located & { yaw: number; kit: string; air: number },
  divers: Buddy[],
  creatures: (Located & CreatureShape)[],
  reach: Reachable[] = []
): Target | null => {
  const buddy = pickBuddy(me, divers);
  if (buddy) {
    return buddy;
  }
  const fx = Math.sin(me.yaw);
  const fz = Math.cos(me.yaw);
  return pickReachable(
    me,
    fx,
    fz,
    reach,
    pickCreature(level, me, fx, fz, creatures)
  ).target;
};

/** No `Reachable`s, until the server fills them in. */
const noReach = (): Reachable[] => [];

/** Refills a diver at the surface, as fast as its gear lets it. */
const refill = (d: ArenaDiver, dt: number) => {
  if (has(d.build, "mola")) {
    d.air = AIR_MAX;
    d.bask = BASK.time;
    return;
  }
  const rate = SURFACE_REFILL * (has(d.build, "elephant-seal") ? 0.5 : 1);
  d.air = Math.min(AIR_MAX, d.air + rate * dt);
};

export class Arena implements World {
  readonly divers = new Map<string, ArenaDiver>();
  creatures: Creature[] = [];
  phase: number = PHASE.dive;
  phaseTime = 0;
  /** Seconds of diving this evening. */
  clock = 0;
  fx: Fx[] = [];
  /** Everything besides divers and creatures the action key can aim at; the server fills it in. */
  reach: () => Reachable[] = noReach;
  readonly level: Level;
  readonly progress: Progress;
  private agitation = new Agitation();
  /** The areas the divers were in when they were all down. */
  private wipedIn = new Set<string>();

  constructor(level: Level) {
    this.level = level;
    this.progress = new Progress(level);
    this.creatures = level.creatures.map((s) => SPECIES[s.kind].spawn(s));
  }

  addDiver(id: string, sim: DiverSim, slot: number) {
    this.divers.set(id, {
      id,
      sim,
      slot,
      air: AIR_MAX,
      down: false,
      revive: 0,
      act: false,
      kit: "",
      actWas: false,
      reload: 0,
      reloadTime: HARPOON_RELOAD,
      target: null,
      build: NO_GEAR,
      bask: 0,
    });
  }

  removeDiver(id: string) {
    this.divers.delete(id);
  }

  /**
   * After a wipe: every creature in the areas the divers were in that is not yet calmed or wrecked
   * starts over, and both divers go back in at the last station line passed, with full air.
   */
  private restart() {
    const areas = new Set<string>();
    this.creatures = this.creatures.map((c, i) => {
      const area = this.progress.area(c.id);
      if (!this.wipedIn.has(area) || SPECIES[c.kind].done(c)) {
        return c;
      }
      areas.add(area);
      const s = this.level.creatures[i];
      return SPECIES[s.kind].spawn(s);
    });
    const line = this.progress.station();
    for (const d of this.divers.values()) {
      d.air = AIR_MAX;
      d.down = false;
      d.revive = 0;
      Object.assign(d.sim, {
        ...lineEntry(this.level, line, d.slot),
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: Math.PI,
      });
    }
    this.phase = PHASE.dive;
    this.phaseTime = 0;
    this.wipedIn.clear();
    this.fx.push({ k: "reset", place: line.id, areas: [...areas] });
  }

  /** Runs one fixed step of the fight, after every diver has moved. */
  tick(dt: number) {
    for (const d of this.divers.values()) {
      d.target = null;
    }
    if (this.phase === PHASE.wiped) {
      this.phaseTime -= dt;
      if (this.phaseTime <= 0) {
        this.restart();
      }
      return;
    }
    this.clock += dt;
    this.breathe(dt);
    this.act(dt);
    for (const c of this.creatures) {
      const sp = SPECIES[c.kind];
      sp.think(c, this, dt);
      if (sp.ashore?.(c)) {
        continue;
      }
      const from = { x: c.x, z: c.z };
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      collide(this.level, c, sp.size.r, sp.size.h, from);
    }
    this.checkPhase();
  }

  alive() {
    return [...this.divers.values()].filter((d) => !d.down);
  }

  nearest(
    from: Point,
    within: number,
    origin: Point = from,
    needSight = false
  ) {
    let best: ArenaDiver | null = null;
    let bestD = Infinity;
    for (const d of this.alive()) {
      if (dist3(d.sim, origin) > within) {
        continue;
      }
      const dd = dist3(d.sim, from);
      if (dd >= bestD) {
        continue;
      }
      if (needSight && !clearLine(this.level, from, d.sim)) {
        continue;
      }
      best = d;
      bestD = dd;
    }
    return best;
  }

  hunting(from: Point, within: number) {
    let best: Creature | null = null;
    let bestD = within;
    for (const c of this.creatures) {
      const d = dist3(c, from);
      if (d < bestD && SPECIES[c.kind].threat?.(c, this)) {
        best = c;
        bestD = d;
      }
    }
    return best;
  }

  hurt(d: ArenaDiver, air: number) {
    d.air -=
      air *
      spared(d.build.stats.guard) *
      (has(d.build, "killdeer") ? 2 / 3 : 1);
    if (d.air <= 0) {
      this.goDown(d);
    }
  }

  emit(f: Fx) {
    this.fx.push(f);
  }

  private breathe(dt: number) {
    for (const d of this.divers.values()) {
      d.reload = Math.max(0, d.reload - dt);
      if (d.down) {
        continue;
      }
      if (d.sim.y > SURFACE_Y - BREATHES) {
        refill(d, dt);
      } else {
        d.bask = Math.max(0, d.bask - dt);
        d.air -= this.airUse(d) * dt;
      }
      if (d.air <= 0) {
        this.goDown(d);
      }
    }
    this.evenAir(dt);
  }

  /** The air a diver uses each second below, less what its gear and a buddy's nearby spare it. */
  private airUse(d: ArenaDiver) {
    const { air, depth } = d.build.stats;
    const deep = has(d.build, "elephant-seal") ? 0 : 1 - Math.min(0.8, depth);
    const aura = this.near(d)?.build.stats.aura ?? 0;
    return (0.75 + Math.max(0, -d.sim.y) * 0.06 * deep) * spared(air + aura);
  }

  /** The other diver, while both are up and together. */
  private near(d: ArenaDiver) {
    return this.alive().find(
      (b) => b !== d && dist3(b.sim, d.sim) < TOGETHER && !d.down
    );
  }

  /** With Siphonophore's Thread on either diver, air flows from the fuller tank to the emptier while they are together. */
  private evenAir(dt: number) {
    const [a] = this.alive();
    const b = a && this.near(a);
    if (!b || !(has(a.build, "siphonophore") || has(b.build, "siphonophore"))) {
      return;
    }
    const gap = a.air - b.air;
    const flow = Math.sign(gap) * Math.min(Math.abs(gap) / 2, EVEN_RATE * dt);
    a.air -= flow;
    b.air += flow;
  }

  private goDown(d: ArenaDiver) {
    if (d.down) {
      return;
    }
    d.air = 0;
    d.down = true;
    d.revive = 0;
    this.fx.push({ k: "down", id: d.id });
    for (const c of this.creatures) {
      SPECIES[c.kind].backOff(c, RESCUE_WINDOW);
    }
  }

  private act(dt: number) {
    for (const c of this.creatures) {
      c.tended = false;
      c.marked = Math.max(0, c.marked - dt);
    }
    const reviving = new Set<string>();
    const all = [...this.divers.values()];
    const others = all.map((d) => ({
      id: d.id,
      x: d.sim.x,
      y: d.sim.y,
      z: d.sim.z,
      down: d.down,
      air: d.air,
    }));
    const reach = this.reach();
    /** The first diver holding the key on each busy animal this tick. */
    const holding = new Map<string, string>();
    for (const d of all) {
      const pressed = d.act && !d.actWas;
      d.actWas = d.act;
      if (d.down || !d.act) {
        continue;
      }
      const t = pickTarget(
        this.level,
        { id: d.id, ...d.sim, kit: d.kit, air: d.air },
        others,
        this.creatures,
        reach
      );
      d.target = t;
      if (!t) {
        if (pressed) {
          this.ping(d);
        }
      } else if (t.kind === "buddy") {
        reviving.add(t.id);
        this.revive(d, this.diver(t.id), dt);
      } else if (t.kind === "share") {
        this.share(d, this.diver(t.id), dt);
      } else if (t.kind === "calm" || t.kind === "harpoon") {
        this.actOn(d, t.id, holding, dt);
      }
    }
    this.agitate(holding, dt);
    for (const c of this.creatures) {
      c.tended ||= c.kept;
    }
    for (const d of all) {
      if (d.down && !reviving.has(d.id)) {
        d.revive = Math.max(0, d.revive - 0.25 * dt);
      }
    }
  }

  private diver(id: string) {
    const d = this.divers.get(id);
    if (!d) {
      throw new Error(`Diver ${id} is not in the arena`);
    }
    return d;
  }

  /** `d` buddy-breathes the downed `buddy` for a step, at its kit's speed. */
  private revive(d: ArenaDiver, buddy: ArenaDiver, dt: number) {
    buddy.revive +=
      (dt / REVIVE_TIME) * reviveSpeed(d.kit) * (1 + d.build.stats.medic);
    if (buddy.revive >= 1) {
      buddy.down = false;
      buddy.revive = 0;
      buddy.air = REVIVE_AIR;
      d.air = Math.max(5, d.air - SHARED_AIR);
      this.fx.push({ k: "revived", id: buddy.id, by: d.id });
    }
  }

  /** A medic passes air to `buddy` for a step, keeping some for itself. */
  private share(d: ArenaDiver, buddy: ArenaDiver, dt: number) {
    const give = Math.min(
      SHARE_RATE * (1 + d.build.stats.medic) * dt,
      d.air - SHARE_KEEP,
      AIR_MAX - buddy.air
    );
    if (give <= 0) {
      return;
    }
    if (buddy.air < SHARE_KEEP + 1 && buddy.air + give >= SHARE_KEEP + 1) {
      this.fx.push({ k: "shared", id: buddy.id, by: d.id });
    }
    d.air -= give;
    buddy.air += give;
  }

  /**
   * A sonar ping from `d`: every creature in reach is marked, and one hiding is found. The finds
   * around it are the client's to show, from the ping's place.
   */
  private ping(d: ArenaDiver) {
    if (!canPing(d.kit) || d.reload > 0) {
      return;
    }
    const { stats } = d.build;
    const radius = PING.radius * (1 + stats.ping);
    d.reload = PING.reload / (1 + stats.reload);
    const p: [number, number, number] = [d.sim.x, d.sim.y, d.sim.z];
    this.fx.push({ k: "ping", by: d.id, p, r: radius });
    for (const c of this.creatures) {
      const sp = SPECIES[c.kind];
      if (sp.done(c) || dist3(c, d.sim) > radius) {
        continue;
      }
      c.marked = PING.mark * (1 + stats.ping);
      if (sp.hidden?.(c) && sp.pinged?.(c)) {
        this.fx.push({ k: "found", id: c.id, by: d.id });
      } else if (sp.action === "harpoon") {
        this.fx.push({ k: "found", id: c.id, by: d.id });
      }
      if (sp.action === "calm" && has(d.build, "dolphin") && !sp.busy(c)) {
        c.meter = Math.max(
          c.meter,
          Math.min(PING_CALM_MOST, c.meter + PING_CALM)
        );
      }
    }
  }

  /**
   * Diver `d` holds the action key on creature `id`: it calms or harpoons it, unless the creature
   * is busy, which `holding` records for `agitate`, or shielded from this diver.
   */
  private actOn(
    d: ArenaDiver,
    id: string,
    holding: Map<string, string>,
    dt: number
  ) {
    const c = this.creatures.find((x) => x.id === id);
    if (!c) {
      throw new Error(
        `Diver ${d.id} aimed at creature ${id}, which is not in the arena`
      );
    }
    const sp = SPECIES[c.kind];
    c.tended = true;
    if (sp.busy(c)) {
      if (!holding.has(c.id)) {
        holding.set(c.id, d.id);
      }
      return;
    }
    if (sp.action === "harpoon") {
      if (d.reload > 0 || !canHarpoon(d.kit)) {
        return;
      }
      d.reload = d.reloadTime / (1 + d.build.stats.reload);
      this.fx.push({
        k: "harpoon",
        id: c.id,
        by: d.id,
        p: [d.sim.x, d.sim.y, d.sim.z],
        q: [c.x, c.y, c.z],
      });
    }
    if (sp.shielded?.(c, d.id) && !has(d.build, "platt")) {
      this.fx.push({ k: "glanced", id: c.id, by: d.id, p: [c.x, c.y, c.z] });
      return;
    }
    sp.acted(c, this, d, dt);
  }

  /** Holding the key on a busy animal past the tell knocks its calm back (`creatures/calm.ts`). */
  private agitate(holding: Map<string, string>, dt: number) {
    for (const c of this.creatures) {
      const sp = SPECIES[c.kind];
      if (sp.action !== "calm" || sp.done(c)) {
        continue;
      }
      const by = holding.get(c.id);
      if (this.agitation.step(c, sp.busy(c), by !== undefined, dt)) {
        this.fx.push({ k: "agitated", id: c.id, by });
      }
    }
  }

  /** A new station line passed, areas newly clear, or both divers down. */
  private checkPhase() {
    const all = [...this.divers.values()];
    const line = this.progress.pass(this.alive().map((d) => d.sim));
    if (line) {
      this.fx.push({ k: "checkpoint", place: line.id });
    }
    for (const area of this.progress.newlyClear(this.creatures)) {
      this.fx.push({ k: "clear", place: area });
    }
    if (all.length && all.every((d) => d.down)) {
      this.phase = PHASE.wiped;
      this.phaseTime = WIPE_RESET;
      this.wipedIn = this.progress.areasAt(all.map((d) => d.sim));
      this.fx.push({ k: "wiped", place: this.progress.line });
    }
  }
}
