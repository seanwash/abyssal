/**
 * Kits: each diver picks one at the field station before a dive and keeps it until the dive ends
 * at the zone's last station line, so a station line partway along never swaps it. Two divers
 * carry different kits, and the bot buddy takes one left over. What each kit lets the action key
 * do is decided here; the arena and the bot buddy ask these helpers rather than naming kits.
 *
 * - Harpoon: the only kit that harpoons machines.
 * - Sonar: a press of the action key with nothing in front pings. The ping finds hidden animals,
 *   such as the camouflaged cabezon, shows the finds around it, and marks machines, whose plating
 *   then turns no harpoon for a few seconds.
 * - Field medic: buddy-breathes a downed diver twice as fast from arm's length, and passes air to
 *   a buddy who is running low.
 */

export const KITS = {
  harpoon: {
    name: "Harpoon",
    blurb: "The only kit that wrecks machines: press {act} to fire.",
  },
  sonar: {
    name: "Sonar",
    blurb:
      "Press {act} in open water to ping: it finds hidden animals and finds, and opens a machine's plating for the harpoon.",
  },
  medic: {
    name: "Field medic",
    blurb:
      "Buddy-breathes twice as fast from arm's length, and holds {act} on a buddy low on air to pass them yours.",
  },
} as const;

export type KitKey = keyof typeof KITS;

/** The kits in the order the station shows them. */
export const KIT_ORDER = Object.keys(KITS) as KitKey[];

export const isKit = (k: unknown): k is KitKey =>
  typeof k === "string" && k in KITS;

/** The first kit in `order` nobody in `taken` carries. Every kit is free while a party has at most two divers. */
export const leftOver = (taken: string[], order: KitKey[] = KIT_ORDER) => {
  const free = order.find((k) => !taken.includes(k));
  if (!free) {
    throw new Error(`No kit left over from ${taken.join(", ")}`);
  }
  return free;
};

/** The bot buddy's choice of what is left: a harpoon first, since it can't calm, then the medic's kit. */
export const BOT_KITS: KitKey[] = ["harpoon", "medic", "sonar"];

export const canHarpoon = (kit: string) => kit === "harpoon";

/** How far the action key reaches a buddy, in metres. */
export const buddyReach = (kit: string) => (kit === "medic" ? 3.4 : 1.9);

/** How much faster than anyone else this kit buddy-breathes a downed diver. */
export const reviveSpeed = (kit: string) => (kit === "medic" ? 2 : 1);

/** A medic passes air to a buddy below this much who has at least this much less than the medic. */
export const SHARE_BELOW = 60;
export const SHARE_GAP = 10;
/** Air a medic passes each second, and the least the medic keeps. */
export const SHARE_RATE = 18;
export const SHARE_KEEP = 25;

/** Whether diver `me` with `kit` would pass air to `buddy`. */
export const wouldShare = (
  kit: string,
  me: { air: number },
  buddy: { air: number; down: boolean }
) =>
  kit === "medic" &&
  !buddy.down &&
  buddy.air < SHARE_BELOW &&
  buddy.air < me.air - SHARE_GAP &&
  me.air > SHARE_KEEP;

export const canPing = (kit: string) => kit === "sonar";

/** A ping's reach in metres, seconds between pings, how long a machine stays marked, and how long the finds it shows stay labelled. */
export const PING = { radius: 15, reload: 3, mark: 8, show: 10 } as const;
