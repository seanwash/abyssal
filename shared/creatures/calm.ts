import type { ArenaDiver } from "../arena";
import { has } from "../gear/gear";
import type { Creature } from "./common";

/**
 * Calming, the rule every sick animal shares. Holding the action key on one raises its calm meter
 * at its species' rate, twice as fast while it is going for another diver, so one diver draws it
 * while the other calms. While it is busy, such as coiling, lunging or seizing, the key does
 * nothing, and a diver still holding on a moment into it knocks its calm back, and again for each
 * further second they hold on, so a long seizure costs more than a quick lunge.
 */

/** How much faster an animal calms for a diver it is not going for. */
export const DRAW = 2;
/** How much calm each knock costs. */
const KNOCK = 0.25;
/** Seconds into a busy spell before holding on costs calm, about the time it takes to react to the tell. */
const GRACE = 0.25;
/** Seconds between knocks while a diver keeps holding on. */
const AGAIN = 1;

/** Raises the calm of `c` for one step of diver `by` holding the key on it. Returns whether it is now fully calm. */
export const soothe = (
  c: Creature,
  by: ArenaDiver,
  rate: number,
  dt: number
) => {
  const drawn = c.prey !== "" && c.prey !== by.id;
  c.kept = has(by.build, "ricketts");
  c.meter = Math.min(
    1,
    c.meter + rate * (1 + by.build.stats.calm) * (drawn ? DRAW : 1) * dt
  );
  return c.meter >= 1;
};

/** How long each animal has been busy, and when in this spell holding on next costs calm. */
export class Agitation {
  private busyFor = new Map<string, number>();
  private nextKnock = new Map<string, number>();

  /**
   * One step for `c`: `busy` is whether it is busy, and `held` whether a diver held the key on it
   * this step. Returns whether this step knocked its calm back.
   */
  step(c: Creature, busy: boolean, held: boolean, dt: number) {
    if (!busy) {
      this.busyFor.delete(c.id);
      this.nextKnock.delete(c.id);
      return false;
    }
    const t = (this.busyFor.get(c.id) ?? 0) + dt;
    this.busyFor.set(c.id, t);
    const next = this.nextKnock.get(c.id) ?? GRACE;
    if (!held || t < next) {
      return false;
    }
    this.nextKnock.set(c.id, Math.max(next, t - dt) + AGAIN);
    c.meter = Math.max(0, c.meter - KNOCK * (c.kept ? 0.5 : 1));
    return true;
  }
}
