/**
 * Takes two divers from Cannery Row to the trial reef and back through the real server, with a reload
 * and a server restart on the way. `SERVER` is the built server and `WEB` the folder with the built
 * client; both default to where `blood build` puts them.
 */
/* oxlint-disable no-await-in-loop, no-bitwise -- a check does one thing after another, and reads flags out of bytes. */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

process.env.PORT ??= "8197";
const { diver, wait } = await import("./two.mjs");

const WEB = process.env.WEB ?? new URL("../web/", import.meta.url).pathname;
const SERVER =
  process.env.SERVER ?? new URL("../build/server", import.meta.url).pathname;
const SAVES = mkdtempSync(`${tmpdir()}/zones-`);
const LOG = `${SAVES}/zones.txt`;
const [CANNERY, TRIAL, SLOUGH] = [0, 1, 2];
const WHO = ["diver-aaaa", "diver-bbbb"];

const fails = [];
const check = (name, passed, more = "") => {
  if (!passed) {
    fails.push(name);
  }
  console.log(passed ? "ok  " : "FAIL", name, more);
};
const until = async (test, most = 5000) => {
  const from = performance.now();
  while (!test() && performance.now() - from < most) {
    await wait(20);
  }
  return test();
};

let server = null;
const start = async (trial) => {
  const env = { ...process.env, ABYSSAL_SAVES: SAVES, ABYSSAL_WEB: WEB };
  if (trial) {
    env.ABYSSAL_TRIAL = "1";
  }
  server = spawn(SERVER, { env, stdio: "inherit" });
  await wait(1500);
};
const stop = async () => {
  server.kill();
  await wait(300);
};

/** The zone and seat of the last message, and a diver as it tells of them. */
const zone = (d) => (d.last ? Math.floor(d.last.getUint8(1) / 2) : null);
const seat = (d) => d.last.getUint8(1) % 2;
const body = (d) => {
  const from = 14 + seat(d) * 103;
  return {
    aboard: (d.last.getUint8(from) & 8) !== 0,
    at: [1, 5, 9].map((k) => d.last.getFloat32(from + k, true)),
    back: (d.last.getUint8(from) & 64) !== 0,
  };
};
const far = (a, b) => Math.hypot(...a.map((x, k) => x - b[k]));
const map = (u, v, y) => [(u - v) * Math.SQRT1_2, y, -(u + v) * Math.SQRT1_2];
const tap = async (d, code) => {
  d.key(code, 1);
  await wait(80);
  d.key(code, 0);
  await wait(300);
};
/** Swims until `d` is within `near` of `to`. */
const swim = async (d, to, near = 0.7) => {
  for (let i = 0; i < 700 && far(body(d).at, to) > near; i += 1) {
    const [x, y, z] = to.map((n, k) => n - body(d).at[k]);
    const flat = Math.hypot(x, z);
    const right = (x - z) / Math.max(flat, 0.01);
    const up = (-x - z) / Math.max(flat, 0.01);
    d.key("KeyD", flat > 0.4 && right > 0.4);
    d.key("KeyA", flat > 0.4 && right < -0.4);
    d.key("KeyW", flat > 0.4 && up > 0.4);
    d.key("KeyS", flat > 0.4 && up < -0.4);
    d.key("KeyJ", y < -0.3);
    d.key("KeyK", y > 0.3);
    await wait(30);
  }
  for (const code of ["KeyD", "KeyA", "KeyW", "KeyS", "KeyJ", "KeyK"]) {
    d.key(code, 0);
  }
};
const lines = (word) =>
  readFileSync(LOG, "utf-8")
    .split("\n")
    .filter((line) => line.startsWith(`${word} `));

const [A, B] = WHO;
const answers = {
  ammonite: "hauled",
  nitrate: "moss_landing",
  sickness: "bloom",
};
writeFileSync(
  LOG,
  `${[
    "abyssal log 1",
    "trips 3",
    `find ammonite 1 ${A} ${B}`,
    ...Object.entries(answers).map(([q, a]) => `settled ${q} ${a} ${A} ${B}`),
    "later a line from a newer game",
  ].join("\n")}\n`
);

const FIND = map(-2, 0, -6.6);
const LINE = map(-8, 0, -0.7);

await start(true);
let a = await diver("zones", A, undefined, "page-aaaa");
const b = await diver("zones", B, undefined, "page-bbbb");
await until(() => a.last && b.last);
await wait(600);
check(
  "both start at the station in Cannery Row",
  [a, b].every((d) => zone(d) === CANNERY && body(d).aboard)
);

await tap(a, "KeyF");
await wait(500);
check("one diver alone does not take the party", zone(a) === CANNERY);
await tap(b, "KeyF");
await until(() => zone(a) === TRIAL && zone(b) === TRIAL);
check(
  "once both ask, both are at the trial reef's station",
  [a, b].every((d) => zone(d) === TRIAL && body(d).aboard)
);
check("the log says where they are", lines("zone")[0] === "zone trial");

await tap(a, "Space");
await tap(b, "Space");
await until(() => !body(a).aboard && !body(b).aboard);
await swim(a, map(-5, 0, -4));
const before = body(a).at;
a.stop();
await wait(1500);
a = await diver("zones", A, undefined, "page-aaaa");
await until(() => a.last);
await wait(800);
check(
  "a reload puts the diver back where they were, in the same zone",
  zone(a) === TRIAL && body(a).back && far(body(a).at, before) < 2,
  `${far(body(a).at, before).toFixed(2)} m away`
);
check("their buddy never left it", zone(b) === TRIAL && !body(b).aboard);

/** Takes `d` to the find and holds the key there, then out at the line. */
const trip = async (d) => {
  await swim(d, FIND);
  d.key("Space", 1);
  await wait(1200);
  d.key("Space", 0);
  await swim(d, LINE);
  await tap(d, "Space");
  await until(() => body(d).aboard);
};
await trip(a);
check(
  "the trial reef's find is logged",
  lines("find").length === 2 &&
    lines("find")[1].includes(`turban_snail 4 ${A}`),
  lines("find")[1]
);
await tap(a, "KeyF");
await wait(400);
check("nobody goes while the buddy is in the water", zone(a) === TRIAL);
await swim(b, LINE);
await tap(b, "Space");
await until(() => body(b).aboard);
// `a` already asked for the slough, which comes after the trial reef, and going round again is Cannery Row.
await tap(a, "KeyF");
await tap(b, "KeyF");
await until(() => zone(a) === CANNERY && zone(b) === CANNERY);
check(
  "both are back in Cannery Row",
  [a, b].every((d) => zone(d) === CANNERY && body(d).aboard)
);
check("the log is as it was before zones", lines("zone").length === 0);

await tap(a, "KeyF");
await tap(b, "KeyF");
await until(() => zone(a) === TRIAL && zone(b) === TRIAL);
await tap(a, "Space");
await until(() => !body(a).aboard);
await trip(a);
check(
  "the evening there went on: its find is still gone",
  zone(a) === TRIAL &&
    lines("trips")[0] === "trips 6" &&
    lines("find").length === 2,
  lines("trips")[0]
);

await stop();
await start(true);
await until(() => a.opened > 1 && b.opened > 1, 20_000);
await wait(1000);
check(
  "after the server restarts, both are at the trial reef again",
  [a, b].every((d) => zone(d) === TRIAL && body(d).aboard)
);
await stop();
await start(false);
await until(() => a.opened > 2 && b.opened > 2, 20_000);
await wait(1000);
check(
  "a server for players has no trial reef, so both are back in Cannery Row",
  [a, b].every((d) => zone(d) === CANNERY && body(d).aboard)
);
await tap(a, "KeyF");
await tap(b, "KeyF");
await until(() => zone(a) === SLOUGH && zone(b) === SLOUGH);
check(
  "page one is worked out, so they can go on to Elkhorn Slough",
  [a, b].every((d) => zone(d) === SLOUGH && body(d).aboard)
);
check(
  "nothing in the log was lost",
  lines("settled").length === 3 && lines("later").length === 1
);

a.stop();
b.stop();
await stop();
console.log(fails.length > 0 ? `${fails.length} FAILED` : "ALL OK");
process.exit(fails.length > 0 ? 1 : 0);
