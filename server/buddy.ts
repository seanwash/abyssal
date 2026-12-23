import type { Arena, ArenaDiver } from "../shared/arena";
import {
  DIVER_HALF_HEIGHT,
  DIVER_RADIUS,
  SURFACE_Y,
  SWIM_SPEED,
  VERTICAL_SPEED,
} from "../shared/constants";
import { SPECIES } from "../shared/creatures";
import { steerVelocity } from "../shared/creatures/common";
import type { Creature } from "../shared/creatures/common";
import { SHOCK_RADIUS } from "../shared/creatures/drone";
import { groundHeight } from "../shared/level";
import type { Point } from "../shared/level";
import { BAG_SLOTS, LOOT } from "../shared/loot/haul";
import type { Loot } from "../shared/loot/haul";
import { ITEMS } from "../shared/loot/items";
import type { DiverSim } from "../shared/protocol";

export interface BuddyContext {
  /** Whether the person it follows has climbed out at the station. */
  leadAboard: boolean;
  station: { x: number; z: number };
  loot: Loot[];
  /** How many finds are in its own bag. */
  bagged: number;
  /** Whether the bag of the person it follows is full. */
  leadFull: boolean;
}

/** Below this much air it draws nothing and bags nothing, so it never starts a job it has to abandon. */
const BUSY_AIR = 35;
/** It bags finds this near itself and this near the person it follows. */
const BAG_NEAR = 7;
const BAG_LEASH = 14;
/** A find the person it follows came this close to, and then left this far behind, is one they swam past. */
const PASS_NEAR = 4;
const PASS_GONE = 5;
/** How far past a guard's territory the person it follows has to come before it goes to draw. */
const DRAW_NEAR = 5;
/** Seconds it chases one find before giving up on it, and for how long it then leaves that find alone. */
const GIVE_UP = 8;
const SKIP = 60;

/**
 * What each bot remembers about finds: the one it is after and since when, the ones it gave up on
 * and until when, by the arena's clock, and the ones the person it follows has come near.
 */
interface Memory {
  id: string;
  since: number;
  skip: Map<string, number>;
  passed: Set<string>;
}
const memories = new WeakMap<ArenaDiver, Memory>();

const memoryOf = (me: ArenaDiver) => {
  let m = memories.get(me);
  if (!m) {
    m = { id: "", since: 0, skip: new Map(), passed: new Set() };
    memories.set(me, m);
  }
  return m;
};

/** Where the buddy swims, whether it uses its tool, and whether it only edges forward. */
interface Plan {
  goal: Point;
  act: boolean;
  slow: boolean;
}

const dist = (p: Point, s: Point) =>
  Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z);

/** The fossil the lead is prying, while it still lies there. */
const pryingLoot = (lead: ArenaDiver | undefined, loot: Loot[]) => {
  const target = lead?.target;
  return target?.kind === "pry"
    ? loot.find((l) => l.id === target.id && l.state === LOOT.lying)
    : undefined;
};

/** Whether the machine is near the buddy or the person it follows. */
const droneNear = (drone: Point, s: Point, lead: ArenaDiver | undefined) =>
  dist(drone, s) < 8 || (lead !== undefined && dist(drone, lead.sim) < 8);

/** A step aside from `c`, square to the line between them, to slip a lunge or a shock. */
const sidestep = (c: Point, s: Point) => {
  const dx = s.x - c.x;
  const dz = s.z - c.z;
  const l = Math.hypot(dx, dz) || 1;
  return {
    x: s.x + (dx / l) * 1.5 - (dz / l) * 3,
    y: s.y,
    z: s.z + (dz / l) * 1.5 + (dx / l) * 3,
  };
};

/** The machine near it or the person it follows, if there is one still in the fight. */
const machineNear = (arena: Arena, s: Point, lead: ArenaDiver | undefined) =>
  arena.creatures.find(
    (c) =>
      SPECIES[c.kind].action === "harpoon" &&
      !SPECIES[c.kind].done(c) &&
      droneNear(c, s, lead)
  );

/**
 * A nest guard to draw: one still in the fight and not hiding whose nest the person it follows has
 * come near. It hovers over the eggs, the spot a guard defends first, so the guard goes for it
 * and calms twice as fast for its buddy.
 */
const guardToDraw = (arena: Arena, lead: ArenaDiver) =>
  arena.creatures.find((c) => {
    const sp = SPECIES[c.kind];
    return (
      sp.action === "calm" &&
      sp.territory !== undefined &&
      !sp.done(c) &&
      !sp.hidden?.(c) &&
      dist(c.home, lead.sim) < sp.territory + DRAW_NEAR
    );
  });

/** Drawing the guard `c`: over its eggs, slipping aside when it coils at the bot. */
const draw = (c: Creature, me: ArenaDiver): Plan => {
  if (c.prey === me.id && c.charge > 0) {
    return { goal: sidestep(c, me.sim), act: false, slow: false };
  }
  const over = { x: c.home.x, y: c.home.y + 1.3, z: c.home.z };
  return { goal: over, act: false, slow: dist(over, me.sim) < 1.2 };
};

/** Fighting the machine `c`: harpooning it unless it hunts the bot, which draws it and slips its shock instead. */
const fightMachine = (c: Creature, me: ArenaDiver): Plan => {
  const s = me.sim;
  if (c.prey !== me.id) {
    // Inside harpoon range it only edges forward, so it keeps facing the machine while it fires.
    const close = dist(c, s) < 5;
    return { goal: c, act: close, slow: close };
  }
  if (c.charge > 0 && dist(c, s) < SHOCK_RADIUS + 1.5) {
    return { goal: sidestep(c, s), act: false, slow: false };
  }
  // Out of shock range but close enough that it keeps hunting the bot.
  const dx = s.x - c.x;
  const dz = s.z - c.z;
  const l = Math.hypot(dx, dz) || 1;
  return {
    goal: { x: c.x + (dx / l) * 4, y: c.y, z: c.z + (dz / l) * 4 },
    act: false,
    slow: false,
  };
};

/** Whether `p` lies inside the territory of a creature still in the fight. */
const guarded = (arena: Arena, p: Point) =>
  arena.creatures.some((c) => {
    const keep = SPECIES[c.kind].territory;
    return (
      keep !== undefined && !SPECIES[c.kind].done(c) && dist(c.home, p) < keep
    );
  });

/**
 * The nearest find it can bag by itself near it and the person it follows, and leaves to the
 * person unless they swam past it or their bag is full: one with open water over it, outside any
 * nest, that the person is not taking and the bot has not given up on.
 */
const findToBag = (
  arena: Arena,
  me: ArenaDiver,
  lead: ArenaDiver,
  ctx: BuddyContext
) => {
  const m = memoryOf(me);
  let best: Loot | undefined;
  let bestD = BAG_NEAR;
  for (const l of ctx.loot) {
    const fromLead = dist(l, lead.sim);
    // A find taken and later grown back counts as passed only once the person comes near it again.
    if (l.state !== LOOT.lying) {
      m.passed.delete(l.id);
    } else if (fromLead < PASS_NEAR) {
      m.passed.add(l.id);
    }
    if (
      l.state !== LOOT.lying ||
      ITEMS[l.item]?.pry ||
      lead.target?.id === l.id ||
      !(ctx.leadFull || (m.passed.has(l.id) && fromLead > PASS_GONE)) ||
      (m.skip.get(l.id) ?? 0) > arena.clock ||
      fromLead > BAG_LEASH ||
      groundHeight(arena.level, l.x, l.z) > l.y + 0.5 ||
      guarded(arena, l)
    ) {
      continue;
    }
    const d = dist(l, me.sim);
    if (d < bestD) {
      best = l;
      bestD = d;
    }
  }
  return best;
};

/** Whether the bot has chased the find `l` too long, such as one it cannot get at; then it leaves that find alone for a while. */
const givenUp = (arena: Arena, me: ArenaDiver, l: Loot) => {
  const chase = memoryOf(me);
  // The clock starts over when the reef resets.
  if (chase.id !== l.id || chase.since > arena.clock) {
    chase.id = l.id;
    chase.since = arena.clock;
  }
  if (arena.clock - chase.since < GIVE_UP) {
    return false;
  }
  chase.skip.set(l.id, arena.clock + SKIP);
  chase.id = "";
  return true;
};

/** Bagging the find `l`: it hovers a body length over it, clear of any urchin spines, and holds the key. */
const bag = (l: Loot, me: ArenaDiver): Plan => {
  const over = { x: l.x, y: l.y + 1.05, z: l.z };
  const close = dist(over, me.sim) < 0.6;
  return { goal: over, act: close, slow: dist(over, me.sim) < 1.6 };
};

/** Behind the lead, but at the edge of a creature's territory, such as the lingcod's nest, rather than following into it. */
const followGoal = (arena: Arena, l: DiverSim) => {
  let goal: Point = {
    x: l.x - Math.sin(l.yaw) * 2,
    y: l.y + 0.3,
    z: l.z - Math.cos(l.yaw) * 2,
  };
  for (const c of arena.creatures) {
    const keep = SPECIES[c.kind].territory;
    if (!keep) {
      continue;
    }
    const n = c.home;
    const dx = goal.x - n.x;
    const dz = goal.z - n.z;
    const r = Math.hypot(dx, dz);
    if (r < keep) {
      goal = {
        x: n.x + (dx / (r || 1)) * keep,
        y: goal.y + 1.5,
        z: n.z + (dz / (r || 1)) * keep,
      };
    }
  }
  return goal;
};

/** What the buddy does this tick, in order of priority. */
const plan = (arena: Arena, me: ArenaDiver, ctx: BuddyContext): Plan => {
  const s = me.sim;
  const lead = [...arena.divers.values()].find((d) => d !== me);
  const prying = pryingLoot(lead, ctx.loot);
  if (ctx.leadAboard) {
    return {
      goal: { x: ctx.station.x, y: SURFACE_Y - 0.9, z: ctx.station.z },
      act: false,
      slow: false,
    };
  }
  if (lead?.down) {
    return { goal: lead.sim, act: dist(lead.sim, s) < 2.2, slow: false };
  }
  if (prying && me.air >= 22) {
    const close = dist(prying, s) < 1.1;
    return {
      goal: { x: prying.x, y: prying.y + 0.5, z: prying.z },
      act: close,
      slow: close,
    };
  }
  if (me.air < 22) {
    return {
      goal: { x: s.x, y: SURFACE_Y - 0.9, z: s.z },
      act: false,
      slow: false,
    };
  }
  const machine = machineNear(arena, s, lead);
  if (machine) {
    return fightMachine(machine, me);
  }
  if (!lead) {
    return { goal: s, act: false, slow: false };
  }
  const guard = me.air >= BUSY_AIR ? guardToDraw(arena, lead) : undefined;
  if (guard) {
    return draw(guard, me);
  }
  const find =
    me.air >= BUSY_AIR && ctx.bagged < BAG_SLOTS
      ? findToBag(arena, me, lead, ctx)
      : undefined;
  if (find && !givenUp(arena, me, find)) {
    return bag(find, me);
  }
  return { goal: followGoal(arena, lead.sim), act: false, slow: false };
};

/** The swim input that steers toward the plan's goal. */
const swim = (arena: Arena, s: DiverSim, { goal, act, slow }: Plan) => {
  const speed = slow ? SWIM_SPEED * 0.3 : SWIM_SPEED;
  const v = steerVelocity(
    arena.level,
    s,
    goal,
    speed,
    DIVER_RADIUS,
    DIVER_HALF_HEIGHT
  );
  let x = v.x / SWIM_SPEED;
  let z = v.z / SWIM_SPEED;
  const len = Math.hypot(x, z);
  if (len > 1) {
    x /= len;
    z /= len;
  }
  if (slow && len < 0.3 && len > 1e-3) {
    x = (x / len) * 0.3;
    z = (z / len) * 0.3;
  }
  const y = Math.max(-1, Math.min(1, v.y / VERTICAL_SPEED));
  return { x, y, z, act: act ? 1 : 0 };
};

/**
 * A computer buddy for the second seat. It follows the human diver, surfaces when its own air runs
 * low, buddy-breathes the human when they go down, helps pry a fossil the human is prying, and
 * swims to the station's line when the human climbs out. It harpoons a machine that comes near,
 * or draws it and slips its shock when the machine hunts the bot. When the human nears a nest it
 * draws the guard by hovering over the eggs, so the human calms it twice as fast; it never calms
 * anything itself. Otherwise it bags the finds the human swam past without taking, or any near
 * them once their bag is full, outside the nests.
 */
export const buddyInput = (arena: Arena, me: ArenaDiver, ctx: BuddyContext) =>
  swim(arena, me.sim, plan(arena, me, ctx));
