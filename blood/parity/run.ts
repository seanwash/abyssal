/**
 * Holds the reef and the lingcod fight in Blood, compiled to WebAssembly, against the TypeScript game's.
 * Build first: `blood build parity --target wasm32-unknown-unknown --emit cdylib -o /tmp/parity.wasm`,
 * then `npx tsx blood/parity/run.ts /tmp/parity.wasm` from the repository root.
 */
import { readFileSync } from "node:fs";

import { Arena } from "../../shared/arena";
import { LING, isLingcod } from "../../shared/creatures/lingcod";
import { mulberry32 } from "../../shared/rng";
import { buildLevel } from "../../shared/zones";

interface Exports {
  memory: WebAssembly.Memory;
  __wasm_call_ctors?: () => void;
  blood_alloc: (bytes: number, align: number) => number;
  parity_reef: () => bigint;
  parity_heights: (h: bigint, p: number, n: number) => number;
  parity_boulders: (h: bigint, p: number, n: number) => number;
  parity_kelp: (h: bigint, p: number, n: number) => number;
  parity_dive: (reef: bigint) => bigint;
  parity_fight: (
    reef: bigint,
    dive: bigint,
    ask: number,
    asked: number,
    out: number,
    room: number
  ) => void;
}

const { instance } = await WebAssembly.instantiate(
  readFileSync(process.argv[2]),
  {}
);
const e = instance.exports as unknown as Exports;
e.__wasm_call_ctors?.();

const t0 = performance.now();
const level = buildLevel();
const t1 = performance.now();
const reef = e.parity_reef();
const t2 = performance.now();
console.log(
  `build: TypeScript ${(t1 - t0).toFixed(0)} ms, Blood ${(t2 - t1).toFixed(0)} ms`
);

const ROOM = 4_194_304;
const buf = Math.trunc(e.blood_alloc(ROOM, 16));
const f64 = (at: number, n: number) => new Float64Array(e.memory.buffer, at, n);
const worst = (name: string, got: ArrayLike<number>, want: number[]) => {
  let d = 0;
  for (const [i, w] of want.entries()) {
    d = Math.max(d, Math.abs(got[i] - w));
  }
  console.log(`${name}: ${want.length} numbers, largest difference ${d}`);
};

const nh = e.parity_heights(reef, buf, ROOM / 4);
console.log(`floor samples: ${nh} vs ${level.ground.height.length}`);
worst("floor", new Float32Array(e.memory.buffer, buf, nh), [
  ...level.ground.height,
]);
const nb = e.parity_boulders(reef, buf, ROOM / 8);
console.log(`boulders: ${nb} vs ${level.boulders.length}`);
worst(
  "boulders",
  f64(buf, nb * 7),
  level.boulders.flatMap((b) => [b.x, b.y, b.z, b.r, b.sy, b.rot, b.seed])
);
const nk = e.parity_kelp(reef, buf, ROOM / 8);
console.log(`kelp: ${nk} vs ${level.kelp.length}`);
worst(
  "kelp",
  f64(buf, nk * 6),
  level.kelp.flatMap((k) => [k.x, k.z, k.floorY, k.height, k.phase, k.lean])
);

/**
 * The same fight in both, with nobody singing: only here does the lingcod go for a singer beyond its
 * notice. Two divers wander round the nest on random paths, taking turns to hold
 * the action key, and after each step the lingcod and both divers' air must agree. The key calms the
 * lingcod only in TypeScript, so a fight ends there, and Blood takes its cooldown, which calm sets.
 */
const DT = 1 / 30;
const STEPS = 1800;
const FIELDS = [
  "mode",
  "prey",
  "x",
  "y",
  "z",
  "yaw",
  "pitch",
  "air 1",
  "air 2",
  "revive 1",
  "revive 2",
];
const furthest = FIELDS.map(() => 0);
const seen = new Set<string>();
let took = [0, 0];
let compared = 0;
for (let fight = 0; fight < 200; fight += 1) {
  const rnd = mulberry32(fight + 1);
  const arena = new Arena(level);
  arena.creatures = arena.creatures.filter((c) => c.id === "lingcod");
  const [ling] = arena.creatures;
  if (!isLingcod(ling)) {
    throw new Error("The arena has no lingcod");
  }
  const { home } = ling;
  const sims = [0, 1].map(() => ({
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
  }));
  for (const [i, sim] of sims.entries()) {
    arena.addDiver(String(i), sim, i);
  }
  const paths = sims.map(() => ({
    r: 1 + rnd() * 4,
    swing: rnd() * 3,
    pace: 0.2 + rnd() * 0.6,
    turn: rnd() * 6.28,
    high: 0.4 + rnd() * 1.6,
    hold: 0.3 + rnd() * 1.2,
  }));
  const dive = e.parity_dive(reef);
  for (let step = 0; step < STEPS && arena.phase === 0; step += 1) {
    const t = step * DT;
    // Taken afresh each step: memory that grows leaves old views empty.
    const ask = f64(buf, 11);
    ask[10] = ling.cooldown;
    for (const [i, p] of paths.entries()) {
      const d = arena.divers.get(String(i));
      if (!d) {
        throw new Error(`Diver ${i} is not in the arena`);
      }
      if (d.down) {
        d.act = false;
        ask[i * 5 + 4] = 0;
        continue;
      }
      const a = p.turn + t * p.pace;
      const r = Math.max(0.6, p.r + Math.sin(t * 0.7 + p.turn) * p.swing);
      const at = {
        x: home.x + Math.cos(a) * r,
        y: home.y + p.high + Math.sin(t * 0.5),
        z: home.z + Math.sin(a) * r,
        yaw: Math.atan2(-Math.cos(a), -Math.sin(a)),
      };
      Object.assign(sims[i], at);
      d.act = Math.sin(t * p.hold + p.turn) > -0.2;
      ask.set([at.x, at.y, at.z, at.yaw, d.act ? 1 : 0], i * 5);
    }
    const a = performance.now();
    arena.tick(DT);
    const b = performance.now();
    if (ling.mode === LING.calm) {
      break;
    }
    e.parity_fight(reef, dive, buf, 11, buf + 256, 11);
    took = [took[0] + b - a, took[1] + performance.now() - b];
    const out = f64(buf + 256, 11);
    for (const f of arena.fx) {
      seen.add(f.k);
    }
    arena.fx = [];
    const divers = [...arena.divers.values()];
    const want = [
      ling.mode,
      ling.prey === "" ? -1 : Number(ling.prey),
      ling.x,
      ling.y,
      ling.z,
      ling.yaw,
      ling.pitch,
      divers[0].air,
      divers[1].air,
      divers[0].revive,
      divers[1].revive,
    ];
    compared += 1;
    for (const [k, w] of want.entries()) {
      furthest[k] = Math.max(furthest[k], Math.abs(out[k] - w));
    }
  }
}
console.log(
  `fight: ${compared} steps of 200 fights, with ${[...seen].toSorted().join(", ")}`
);
console.log(
  FIELDS.map((f, i) => `${f} ${furthest[i].toExponential(1)}`).join(", ")
);
console.log(
  `fight step: TypeScript ${((took[0] / compared) * 1000).toFixed(2)} µs, Blood ${((took[1] / compared) * 1000).toFixed(2)} µs`
);
