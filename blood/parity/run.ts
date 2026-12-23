/**
 * Holds the Blood rules, compiled to WebAssembly, against the TypeScript game's on the same inputs.
 * Build first: `blood build parity --target wasm32-unknown-unknown --emit cdylib -o /tmp/parity.wasm`,
 * then `npx tsx blood/parity/run.ts /tmp/parity.wasm` from the repository root.
 */
import { readFileSync } from "node:fs";

import { DT } from "../../shared/constants";
import { stepDiver } from "../../shared/physics";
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
  parity_swim: (h: bigint, s: number, n: number, k: number, m: number) => void;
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

// Dives from random places, each holding a random stroke for a second at a time so it hits rock.
const rnd = mulberry32(42);
const DIVES = 400;
const STEPS = 300;
const got: number[] = [];
const want: number[] = [];
let ts = 0;
let blood = 0;
for (let dive = 0; dive < DIVES; dive += 1) {
  const b = level.boulders[Math.floor(rnd() * level.boulders.length)];
  const s = {
    x: b.x + (rnd() - 0.5) * 8,
    y: -1 - rnd() * 8,
    z: b.z + (rnd() - 0.5) * 8,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
  };
  const strokes: number[] = [];
  let a = 0;
  let y = 0;
  for (let i = 0; i < STEPS; i += 1) {
    if (i % 30 === 0) {
      a = rnd() * Math.PI * 2;
      y = Math.floor(rnd() * 3) - 1;
    }
    strokes.push(Math.sin(a), y, Math.cos(a));
  }
  f64(buf, 7).set([s.x, s.y, s.z, s.vx, s.vy, s.vz, s.yaw]);
  f64(buf + 64, strokes.length).set(strokes);
  const a0 = performance.now();
  e.parity_swim(reef, buf, 7, buf + 64, strokes.length);
  const a1 = performance.now();
  for (let i = 0; i < STEPS; i += 1) {
    const [x, up, z] = strokes.slice(i * 3, i * 3 + 3);
    stepDiver(level, s, { seq: 0, x, y: up, z, act: 0 }, DT);
  }
  const a2 = performance.now();
  blood += a1 - a0;
  ts += a2 - a1;
  got.push(...f64(buf, 7));
  want.push(s.x, s.y, s.z, s.vx, s.vy, s.vz, s.yaw);
}
worst(`${DIVES} dives of ${STEPS} steps`, got, want);
const per = (ms: number) => ((ms * 1e6) / (DIVES * STEPS)).toFixed(0);
console.log(`swim step: TypeScript ${per(ts)} ns, Blood ${per(blood)} ns`);
