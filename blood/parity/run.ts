/**
 * Holds the reef Blood grows, compiled to WebAssembly, against the one the TypeScript game grows.
 * Build first: `blood build parity --target wasm32-unknown-unknown --emit cdylib -o /tmp/parity.wasm`,
 * then `npx tsx blood/parity/run.ts /tmp/parity.wasm` from the repository root.
 */
import { readFileSync } from "node:fs";

import { buildLevel } from "../../shared/zones";

interface Exports {
  memory: WebAssembly.Memory;
  __wasm_call_ctors?: () => void;
  blood_alloc: (bytes: number, align: number) => number;
  parity_reef: () => bigint;
  parity_heights: (h: bigint, p: number, n: number) => number;
  parity_boulders: (h: bigint, p: number, n: number) => number;
  parity_kelp: (h: bigint, p: number, n: number) => number;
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
