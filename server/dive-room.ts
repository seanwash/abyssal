import { Room, ServerError } from "@colyseus/core";
import type { Client } from "@colyseus/core";

import { AIR_MAX, Arena, swimSpeed } from "../shared/arena";
import type { ArenaDiver } from "../shared/arena";
import { DT, MAX_DIVERS, TICK_RATE } from "../shared/constants";
import { SPECIES } from "../shared/creatures";
import type { Creature } from "../shared/creatures/common";
import { SLOTS } from "../shared/gear/gear";
import { buildFor, giveAway, wear, wearer } from "../shared/gear/locker";
import { rollPiece } from "../shared/gear/roll";
import { rewardId, scatter } from "../shared/gear/tide";
import { BOT_KITS, isKit, KIT_ORDER, leftOver } from "../shared/kits";
import { nearestStation } from "../shared/level";
import type { Level } from "../shared/level";
import { bagSlots, Haul } from "../shared/loot/haul";
import { stepDiver } from "../shared/physics";
import { lineEntry } from "../shared/progress";
import {
  BOT_ID,
  CLOSE_REPLACED,
  ERROR_DIVE_FULL,
  sanitizeInput,
  swimInput,
} from "../shared/protocol";
import type { DiverInput, DiverSim, JoinOptions } from "../shared/protocol";
import {
  canClimb,
  foundSpots,
  logTrip,
  newLog,
  stationReach,
} from "../shared/station";
import type {
  LockerMessage,
  StationLog,
  StationMessage,
} from "../shared/station";
import { buildLevel } from "../shared/zones";
import { buddyInput } from "./buddy";
import { loadLog, writeLog } from "./save";
import { CreatureState, DiveState, DiverState, LootState } from "./schema";
import type { DiveStateType, DiverStateType } from "./schema";

interface Seat {
  diver: string;
  sim: DiverSim;
  /** The diver's fight state. It is in the arena only while the diver is in the water. */
  fight: ArenaDiver;
  queue: DiverInput[];
  lastSeq: number;
  /** Out of the water at the field station. */
  aboard: boolean;
  /** The station it last climbed out at, by id, where it goes back in; unset until it climbs out. */
  line?: string;
}

const MAX_INPUTS_PER_TICK = 4;
const MAX_QUEUE = 20;
/** How long a dropped diver's seat and position wait for the same tab to come back. */
const AWAY_MS = 15 * 60 * 1000;

interface AwaySeat {
  /** The diver's seat, with its fight state and bag, while its tab is away. */
  seat: Seat;
  name: string;
  suit: number;
  expires: { clear: () => void };
}

/** The tab's own id when it sent a usable one, so a reload or a dropped connection finds its seat again. */
const diverKey = (client: Client, options: JoinOptions) => {
  const id = options.diver;
  return typeof id === "string" && /^[A-Za-z0-9_-]{8,64}$/u.test(id)
    ? id
    : `session:${client.sessionId}`;
};

export class DiveRoom extends Room {
  // Extra connections let a returning tab in before the server notices its old connection dropped;
  // onAuth enforces MAX_DIVERS. A locked room would make matchmaking open a second room for the party.
  maxClients = MAX_DIVERS * 2;
  autoDispose = false;
  declare state: DiveStateType;
  private level!: Level;
  private arena!: Arena;
  private haul!: Haul;
  private log!: StationLog;
  /** Whether this party's log goes to disk; not without a usable party code. */
  private saving = false;
  private seats = new Map<string, Seat>();
  private away = new Map<string, AwaySeat>();

  onCreate(options: JoinOptions = {}) {
    this.state = new DiveState();
    this.level = buildLevel();
    this.arena = new Arena(this.level);
    const party =
      typeof options.party === "string" &&
      /^[A-Z0-9]{1,12}$/u.test(options.party)
        ? options.party
        : "";
    this.saving = !!party;
    this.log = party ? loadLog(party) : newLog("");
    this.haul = new Haul(this.level, foundSpots(this.log));
    this.arena.reach = () => [
      ...this.haul.reachable(),
      ...stationReach(this.level),
    ];
    for (const l of this.haul.loot) {
      this.state.loot.set(
        l.id,
        Object.assign(new LootState(), { item: l.item })
      );
    }
    this.state.seed = this.level.seed;
    this.state.serverTick = 0;
    for (const c of this.arena.creatures) {
      const s = new CreatureState();
      s.kind = c.kind;
      this.state.creatures.set(c.id, s);
    }
    this.setPatchRate(1000 / TICK_RATE);
    this.setSimulationInterval(() => this.tick(), 1000 / TICK_RATE);
    // The room outlives its last connection while dropped divers may return.
    this.clock.setInterval(() => {
      if (!this.clients.length && !this.away.size) {
        this.disconnect();
      }
    }, 60_000);

    this.onMessage("input", (client: Client, raw: unknown) => {
      const seat = this.seats.get(client.sessionId);
      const input = sanitizeInput(raw);
      if (!seat || !input || input.seq <= seat.lastSeq) {
        return;
      }
      seat.lastSeq = input.seq;
      seat.queue.push(input);
      if (seat.queue.length > MAX_QUEUE) {
        seat.queue.splice(0, seat.queue.length - MAX_QUEUE);
      }
    });
    this.onMessage("climb", (client: Client) => {
      const seat = this.seats.get(client.sessionId);
      if (
        seat &&
        !seat.aboard &&
        !seat.fight.down &&
        canClimb(this.level, seat.sim)
      ) {
        this.climb(client.sessionId, seat);
      }
    });
    this.onMessage("dive", (client: Client, raw: unknown) => {
      const seat = this.seats.get(client.sessionId);
      const kit = (raw as { kit?: unknown } | undefined)?.kit;
      if (seat?.aboard) {
        this.pickKit(seat, isKit(kit) ? [kit] : []);
        this.dive(client.sessionId, seat);
      }
    });
    this.onMessage("wear", (client: Client, raw: unknown) => {
      this.changeLocker(client, raw, (name, piece) => {
        // Gear left on a diver who isn't here is free to take.
        const on = wearer(this.log.gear, piece);
        if (on !== undefined && !this.names().includes(on)) {
          wear(this.log.gear, on, piece);
        }
        return wear(this.log.gear, name, piece);
      });
    });
    this.onMessage("give", (client: Client, raw: unknown) => {
      this.changeLocker(client, raw, (_name, piece) =>
        giveAway(this.log.gear, piece)
      );
    });
    this.onMessage("buddy", () => {
      if (this.state.divers.has(BOT_ID)) {
        this.removeDiver(BOT_ID);
      } else if (this.state.divers.size < MAX_DIVERS) {
        this.addDiver(BOT_ID, BOT_ID, "Buddy (bot)");
      }
    });
  }

  onAuth(client: Client, options: JoinOptions = {}) {
    const diver = diverKey(client, options);
    // The bot's seat goes to a person, so it does not count here.
    const others = [...this.seats.values()].filter(
      (s) => s.diver !== diver && s.diver !== BOT_ID
    ).length;
    if (others >= MAX_DIVERS) {
      throw new ServerError(
        ERROR_DIVE_FULL,
        "This dive already has two divers."
      );
    }
    return true;
  }

  onJoin(client: Client, options: JoinOptions = {}) {
    const diver = diverKey(client, options);
    const held = [...this.seats].find(([, seat]) => seat.diver === diver);
    const away = this.away.get(diver);
    const asked = String(options.name ?? "").slice(0, 24);
    const named = [...this.away].find(([, a]) => asked && a.name === asked);
    if (held) {
      const [id, seat] = held;
      const old = this.state.divers.get(id);
      if (!old) {
        throw new Error(`Seat ${id} has no diver state`);
      }
      this.seats.delete(id);
      this.arena.removeDiver(id);
      this.state.divers.delete(id);
      this.sit(client.sessionId, seat, old.name, old.suit, "came back");
      this.clients.get(id)?.leave(CLOSE_REPLACED);
    } else if (away) {
      away.expires.clear();
      this.away.delete(diver);
      this.freeBotSeat();
      this.sit(client.sessionId, away.seat, away.name, away.suit, "came back");
    } else if (named) {
      // Gear is worn by name, so someone who closed their tab and opened the link again is the same diver.
      const [key, { seat, suit, name, expires }] = named;
      expires.clear();
      this.away.delete(key);
      this.freeBotSeat();
      this.sit(client.sessionId, { ...seat, diver }, name, suit, "came back");
    } else {
      // A held seat gives way to a new diver once the party would otherwise be full.
      const people = [...this.seats.values()].filter(
        (s) => s.diver !== BOT_ID
      ).length;
      const [oldest] = this.away.keys();
      if (people + this.away.size >= MAX_DIVERS && oldest !== undefined) {
        this.release(oldest);
      }
      this.freeBotSeat();
      this.addDiver(client.sessionId, diver, asked);
    }
    client.send("station", { log: this.log } satisfies StationMessage);
  }

  onLeave(client: Client) {
    const id = client.sessionId;
    const seat = this.seats.get(id);
    const d = this.state.divers.get(id);
    // A connection replaced by its own diver's newer one has already handed its seat over.
    if (!seat || !d) {
      return;
    }
    this.seats.delete(id);
    this.arena.removeDiver(id);
    this.state.divers.delete(id);
    const expires = this.clock.setTimeout(
      () => this.release(seat.diver),
      AWAY_MS
    );
    this.away.set(seat.diver, { seat, name: d.name, suit: d.suit, expires });
    console.log(
      `[dive ${this.roomId}] ${d.name} dropped; holding the seat for ${AWAY_MS / 60_000} min`
    );
  }

  /** A person arriving takes the seat from the bot when the party would otherwise be over two. */
  private freeBotSeat() {
    if (this.seats.size >= MAX_DIVERS && this.seats.has(BOT_ID)) {
      this.removeDiver(BOT_ID);
    }
  }

  private addDiver(id: string, diver: string, name: string) {
    const used = new Set(
      [...this.state.divers.values(), ...this.away.values()].map((d) => d.suit)
    );
    const suit = used.has(0) ? 1 : 0;
    const spawn = this.level.spawns[suit];
    const sim: DiverSim = {
      x: spawn.x,
      y: spawn.y,
      z: spawn.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: Math.PI,
    };
    this.arena.addDiver(id, sim, suit);
    const fight = this.arena.divers.get(id);
    if (!fight) {
      throw new Error(`Diver ${id} is missing from the arena after joining it`);
    }
    // The bot shoots at a third of a person's rate, so it helps with the drone without winning the fight alone.
    if (id === BOT_ID) {
      fight.reloadTime = 1.6;
    }
    // People start the evening at the station, with yesterday's finds on the shelf; the bot starts wherever they are.
    const aboard =
      id === BOT_ID ? [...this.seats.values()].every((s) => s.aboard) : true;
    const seat: Seat = { diver, sim, fight, queue: [], lastSeq: 0, aboard };
    if (id === BOT_ID && !aboard) {
      this.pickKit(seat, BOT_KITS);
    }
    // Gear is worn by name, so two divers who give the same one are told apart.
    const given = name || (suit === 0 ? "Diver I" : "Diver II");
    this.sit(
      id,
      seat,
      this.names().includes(given) ? `${given} II` : given,
      suit,
      "joined"
    );
  }

  private sit(
    id: string,
    seat: Seat,
    name: string,
    suit: number,
    verb: string
  ) {
    // The tab may have reloaded and restarted its input numbering.
    seat.queue = [];
    seat.lastSeq = 0;
    seat.fight.id = id;
    if (seat.aboard) {
      this.arena.removeDiver(id);
    } else {
      this.arena.divers.set(id, seat.fight);
    }
    this.haul.join(seat.fight, name);
    const d = new DiverState();
    d.name = name;
    d.suit = suit;
    this.seats.set(id, seat);
    this.fit(seat, name);
    this.write(d, seat, 0);
    this.state.divers.set(id, d);
    console.log(
      `[dive ${this.roomId}] ${name} ${verb} (${this.seats.size}/${MAX_DIVERS})`
    );
  }

  private removeDiver(id: string) {
    console.log(
      `[dive ${this.roomId}] ${this.state.divers.get(id)?.name ?? id} left`
    );
    const seat = this.seats.get(id);
    if (seat) {
      this.haul.leave(seat.fight);
    }
    this.seats.delete(id);
    this.arena.removeDiver(id);
    this.state.divers.delete(id);
  }

  private release(diver: string) {
    const away = this.away.get(diver);
    if (!away) {
      return;
    }
    away.expires.clear();
    this.away.delete(diver);
    this.haul.leave(away.seat.fight);
  }

  /**
   * Gives a diver without a kit the first one in `wanted` that the other divers, in the water, at
   * the station or away, don't carry, or else one left over. A diver keeps its kit until its dive ends.
   */
  private pickKit(seat: Seat, wanted: readonly string[]) {
    if (seat.fight.kit) {
      return;
    }
    const taken = [
      ...[...this.seats.values()].filter((s) => s !== seat),
      ...[...this.away.values()].map((a) => a.seat),
    ].map((s) => s.fight.kit);
    seat.fight.kit = leftOver(taken, [...wanted.filter(isKit), ...KIT_ORDER]);
  }

  /** The names of the divers connected now, in the water or at the station. */
  private names() {
    return [...this.state.divers.values()].map((d) => d.name);
  }

  /** Works out what the gear a diver wears gives it. */
  private fit(seat: Seat, name: string) {
    seat.fight.build = buildFor(this.log.gear, name, this.log.finds);
  }

  /** Writes the party's log to disk, and returns when, or why it could not. */
  private save(): { savedAt?: number; error?: string } {
    if (!this.saving) {
      return { error: "No party code, so this log is not saved." };
    }
    try {
      writeLog(this.log);
      return { savedAt: Date.now() };
    } catch (error) {
      const why = `Could not save: ${(error as Error).message}`;
      console.error(`[dive ${this.roomId}] ${why}`);
      return { error: why };
    }
  }

  /** A diver at the station changes the locker: `change` does it and returns why not, when it can't. */
  private changeLocker(
    client: Client,
    raw: unknown,
    change: (name: string, piece: string) => string
  ) {
    const seat = this.seats.get(client.sessionId);
    const name = this.state.divers.get(client.sessionId)?.name;
    const piece = (raw as { piece?: unknown } | undefined)?.piece;
    if (!seat?.aboard || name === undefined || typeof piece !== "string") {
      return;
    }
    const { gear } = this.log;
    const refused = change(name, piece);
    if (refused) {
      client.send("locker", { gear, error: refused } satisfies LockerMessage);
      return;
    }
    this.fit(seat, name);
    const { error } = this.save();
    this.broadcast("locker", { gear, error } satisfies LockerMessage);
  }

  /** The better of the divers' luck, and the named pieces the party has, on the reef or logged: what a roll goes by. */
  private odds() {
    const luck = Math.max(
      0,
      ...[...this.seats.values()].map((s) => s.fight.build.stats.luck)
    );
    const out = this.haul.loot.filter((l) => this.haul.out(l.id));
    const owned = new Set(
      [...this.log.gear.pieces, ...out.map((l) => l.gear)].flatMap((g) =>
        g?.named ? [g.named] : []
      )
    );
    return { luck, owned };
  }

  /** The diver climbs out at the station: its bag is logged and saved, and it leaves the water. */
  private climb(id: string, seat: Seat) {
    const name = this.state.divers.get(id)?.name ?? "";
    const bag = this.haul.unload(seat.fight);
    // Gear goes in the locker, and never among the finds the case is argued from.
    const gear = bag.flatMap((c) => (c.loot.gear ? [c.loot.gear] : []));
    const finds = bag
      .filter((c) => !c.loot.gear)
      .map((c) => ({ item: c.loot.item, spot: c.loot.id, by: c.by }));
    // An empty bag leaves the log as it was.
    const fresh = bag.length ? logTrip(this.log, finds) : [];
    this.log.gear.pieces.push(...gear);
    seat.aboard = true;
    seat.line = nearestStation(this.level, seat.sim.x, seat.sim.z).id;
    // Climbing out at the zone's last line ends the dive: the next starts at the first line, with a fresh pick of kit.
    if (seat.line === this.level.stations.at(-1)?.id) {
      seat.line = this.level.stations[0].id;
      seat.fight.kit = "";
    }
    this.arena.removeDiver(id);
    Object.assign(seat.fight, {
      air: AIR_MAX,
      down: false,
      revive: 0,
      act: false,
      target: null,
    });
    Object.assign(seat.sim, { vx: 0, vy: 0, vz: 0 });
    this.arena.fx.push({ k: "aboard", id, n: bag.length });
    const msg: StationMessage = {
      log: this.log,
      fresh,
      gear,
      by: id,
      ...(bag.length ? this.save() : {}),
    };
    this.broadcast("station", msg);
    console.log(
      `[dive ${this.roomId}] ${name} climbed out and logged ${fresh.length} find(s) and ${gear.length} piece(s) of gear${msg.savedAt ? ", saved" : ""}`
    );
  }

  /**
   * The diver goes back in with full air at station `line`: by default the one it climbed out at,
   * or the last line the party passed for a diver that has not climbed out this evening.
   */
  private dive(
    id: string,
    seat: Seat,
    line = seat.line ?? this.arena.progress.line
  ) {
    const d = this.state.divers.get(id);
    const station = this.level.stations.find((s) => s.id === line);
    if (!station) {
      throw new Error(`No station ${line} to dive from`);
    }
    // Finds logged since may have filled a family, whose boon starts with this dive.
    this.fit(seat, d?.name ?? "");
    // The bot is often still swimming back when its person dives again, so it does not count.
    if ([...this.seats.values()].every((s) => s.aboard || s.diver === BOT_ID)) {
      const { luck, owned } = this.odds();
      scatter(this.level, this.haul, luck, owned, Math.random);
    }
    seat.aboard = false;
    Object.assign(seat.sim, {
      ...lineEntry(this.level, station, d?.suit ?? 0),
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: Math.PI,
    });
    Object.assign(seat.fight, {
      air: AIR_MAX,
      down: false,
      revive: 0,
      reload: 0,
      bask: 0,
      act: false,
      target: null,
    });
    this.arena.divers.set(id, seat.fight);
    this.arena.fx.push({ k: "dived", id });
  }

  private tick() {
    this.state.serverTick += 1;
    for (const [id, seat] of this.seats) {
      const d = this.state.divers.get(id);
      if (d && id === BOT_ID) {
        this.stepBot(id, seat, d);
      } else if (d) {
        this.stepPerson(seat, d);
      }
    }
    this.arena.tick(DT);
    this.haul.tick(this.arena.divers.values(), DT);
    this.applyFx();
    this.arena.fx.push(...this.haul.fx);
    this.haul.fx = [];
    this.writeState();
    if (this.arena.fx.length) {
      this.broadcast("fx", this.arena.fx);
      this.arena.fx = [];
    }
  }

  /** The bot climbs out and dives with the person it follows, and swims by its own input while in the water. */
  private stepBot(id: string, seat: Seat, d: DiverStateType) {
    const a = seat.fight;
    const lead = [...this.seats.values()].find((s) => s !== seat);
    if (lead && seat.aboard && !lead.aboard) {
      this.pickKit(seat, BOT_KITS);
      this.dive(id, seat, lead.line);
    } else if (
      lead?.aboard &&
      !seat.aboard &&
      !a.down &&
      canClimb(this.level, seat.sim)
    ) {
      this.climb(id, seat);
    }
    if (seat.aboard) {
      return;
    }
    const input = {
      seq: d.ack + 1,
      ...buddyInput(this.arena, a, {
        leadAboard: !!lead?.aboard,
        station: nearestStation(this.level, seat.sim.x, seat.sim.z),
        loot: this.haul.loot,
        bagged: this.haul.bag(a).length,
        slots: bagSlots(a.build),
        leadFull:
          !!lead &&
          this.haul.bag(lead.fight).length >= bagSlots(lead.fight.build),
      }),
    };
    stepDiver(this.level, seat.sim, swimInput(input, a.down), DT, swimSpeed(a));
    a.act = !!input.act;
    d.ack = input.seq;
  }

  /** A person's queued inputs, a few per tick. */
  private stepPerson(seat: Seat, d: DiverStateType) {
    const a = seat.fight;
    const batch = seat.queue.splice(0, MAX_INPUTS_PER_TICK);
    for (const input of batch) {
      // A diver at the station stays put, but its inputs are still acknowledged.
      if (!seat.aboard) {
        stepDiver(
          this.level,
          seat.sim,
          swimInput(input, a.down),
          DT,
          swimSpeed(a)
        );
      }
      d.ack = input.seq;
    }
    // A tap that starts and ends within one batch still counts as a press.
    if (batch.length) {
      a.act = !seat.aboard && batch.some((i) => i.act);
    }
  }

  /** The haul's side of the arena's events: a wipe gives bags back, and a beaten creature drops its loot. */
  private applyFx() {
    for (const f of this.arena.fx) {
      if (f.k === "wiped") {
        for (const a of this.arena.divers.values()) {
          this.haul.giveBack(a);
        }
      } else if (f.k === "calmed" || f.k === "wrecked") {
        const c = this.arena.creatures.find((x) => x.id === f.id);
        const drops = c && SPECIES[c.kind].drops;
        if (c && drops) {
          this.haul.drop(drops, { x: c.x, y: c.y, z: c.z });
        }
        if (c) {
          this.reward(c, f.by ?? "");
        }
      }
    }
  }

  /** Gear comes loose beside a creature diver `by` just calmed or wrecked, if its species leaves any. */
  private reward(c: Creature, by: string) {
    const how = SPECIES[c.kind].gear;
    const id = rewardId(c.id);
    if (!how || this.haul.out(id)) {
      return;
    }
    const { luck, owned } = this.odds();
    const gear = rollPiece(Math.random, luck, owned, how);
    // A step toward the diver, so it lies in reach, clear of the swab, the wreck and any ledge.
    const earner = this.arena.divers.get(by);
    const d = earner?.sim ?? { x: c.x - 1, z: c.z + 1 };
    const l = Math.hypot(d.x - c.x, d.z - c.z) / 1.2 || 1;
    const at = {
      x: c.x + (d.x - c.x) / l,
      y: c.y,
      z: c.z + (d.z - c.z) / l,
    };
    this.haul.lay(id, gear, at, earner);
    this.arena.fx.push({
      k: "dropped",
      id,
      item: SLOTS[gear.slot].item,
      gear,
      p: [at.x, at.y, at.z],
    });
  }

  /** Copies the simulation into the synced state: divers, loot, creatures, then the phase. */
  private writeState() {
    for (const [id, seat] of this.seats) {
      const d = this.state.divers.get(id);
      if (d) {
        this.write(d, seat, d.ack);
      }
    }
    for (const l of this.haul.loot) {
      let s = this.state.loot.get(l.id);
      if (!s) {
        s = Object.assign(new LootState(), { item: l.item });
        this.state.loot.set(l.id, s);
      }
      s.item = l.item;
      s.gear = l.gearText ?? "";
      s.x = l.x;
      s.y = l.y;
      s.z = l.z;
      s.state = l.state;
      s.work = l.work;
      s.hands = l.hands;
    }
    for (const c of this.arena.creatures) {
      const s = this.state.creatures.get(c.id);
      if (!s) {
        throw new Error(`Creature ${c.id} has no synced state`);
      }
      s.x = c.x;
      s.y = c.y;
      s.z = c.z;
      s.yaw = c.yaw;
      s.pitch = c.pitch;
      s.mode = c.mode;
      s.meter = c.meter;
      s.charge = c.charge;
      s.prey = c.prey;
      s.marked = c.marked;
    }
    this.state.phase = this.arena.phase;
    this.state.line = this.arena.progress.line;
    this.state.phaseTime = this.arena.phaseTime;
    this.state.clock = this.arena.clock;
  }

  private write(d: DiverStateType, seat: Seat, ack: number) {
    const s = seat.sim;
    const a = seat.fight;
    d.x = s.x;
    d.y = s.y;
    d.z = s.z;
    d.vx = s.vx;
    d.vy = s.vy;
    d.vz = s.vz;
    d.yaw = s.yaw;
    d.ack = ack;
    d.air = a.air;
    d.down = a.down ? 1 : 0;
    d.revive = a.revive;
    d.aboard = seat.aboard ? 1 : 0;
    d.kit = a.kit;
    d.swim = swimSpeed(a);
    d.light = 1 + a.build.stats.light;
    d.slots = bagSlots(a.build);
    const bag = this.haul.bag(a);
    if ([...d.bag].join(",") !== bag.join(",")) {
      d.bag.clear();
      d.bag.push(...bag);
    }
  }
}
