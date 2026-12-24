/**
 * Dives with copies of the built client in Node, through the real Blood server, with a delay each way.
 * A check imports `diver` and drives as many as it needs. Settings come from the environment: `WEB` is
 * the folder with the built client, `PORT` the server's, and `LAG` and `JIT` the delay and its spread
 * in milliseconds. Sounds are named from the source beside this file, so build the client from it.
 */
import { readdirSync, readFileSync } from "node:fs";

const WEB = process.env.WEB ?? new URL("../web/", import.meta.url).pathname;
const PORT = process.env.PORT ?? 8199;
const LAG = Number(process.env.LAG ?? 60);
const JIT = Number(process.env.JIT ?? 20);
/** The bit of what a page has learned that says it has seen the opening, so a check starts in its dive. */
const SEEN_OPENING = 256;

const source = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");
const CLIENT = readdirSync(new URL("../client/", import.meta.url))
  .filter((file) => file.endsWith(".blood"))
  .map((file) => source(`client/${file}`))
  .join("\n");

/** The text of the function called `name`, up to the brace that closes it. */
const body = (name, text = CLIENT) => {
  const from = text.indexOf(`fn ${name}(`);
  if (from === -1) {
    throw new Error(
      `two.mjs names sounds from the source, and found no ${name}`
    );
  }
  return text.slice(from, text.indexOf("\n}", from));
};

/** What a function calls each sound it loads: the field it goes in, or else the tape it is on. */
const loads = (name) =>
  [
    ...body(name).matchAll(
      /(?:(?<field>\w+): (?:\.Some\(\()?)?Speaker\.load\((?<tape>\w+)/gu
    ),
  ].map(({ groups: { field, tape } }) => field ?? tape);

/** Sounds in the order the client loads them: as `open` makes each part, with the animals as Cannery Row lists them. */
export const SOUNDS = [
  ...body("open").matchAll(
    /(?<animals>each_creature)\(|(?<part>\w+\.open)\(/gu
  ),
].flatMap(({ groups: { animals, part } }) =>
  animals
    ? [
        ...body("cannery_animals", source("rules/cannery_row.blood")).matchAll(
          /^ {8}(?<kind>\w+)\(/gmu
        ),
      ].flatMap(({ groups: { kind } }) => loads(`${kind}_voice`))
    : loads(part)
);

/** The times diver `d` heard the sound called `name`. Stops the check if the game has no such sound, or its sounds go by number. */
export const heard = (d, name) => {
  if (!SOUNDS.includes(name)) {
    throw new Error(
      `two.mjs: no sound is called ${name}, only ${[...new Set(SOUNDS)].join(", ")}`
    );
  }
  if (d.plays.some(([, sound]) => typeof sound === "number")) {
    throw new Error(`two.mjs: cannot look for ${name} among unnamed sounds`);
  }
  return d.plays.filter(([, sound]) => sound === name);
};

const client = await WebAssembly.compile(readFileSync(`${WEB}/abyssal.wasm`));
/** Clients that hang up a dead line themselves also tell the server which page is calling. */
const namesPage = WebAssembly.Module.imports(client).some(
  (i) => i.name === "wire_hang_up"
);

export { setTimeout as wait } from "node:timers/promises";

const word = () => Math.random().toString(36).slice(2, 12);

/**
 * One way along the line. Whatever goes in comes out later and in the same order, as on a real
 * connection. A timer for each message would not do: two can fire in the wrong order, and the server
 * drops a diver whose steps arrive that way. On a busy machine a timer fires late, and then everything
 * due by now goes at once, or the line would fall further and further behind.
 */
export const lane = (lag = LAG, spread = JIT) => {
  const queue = [];
  const run = () => {
    do {
      queue[0].arrive();
      queue.shift();
    } while (queue.length > 0 && queue[0].due <= performance.now());
    if (queue.length > 0) {
      setTimeout(run, queue[0].due - performance.now());
    }
  };
  return (arrive) => {
    const delay = lag + Math.random() * spread;
    queue.push({ arrive, due: performance.now() + delay });
    if (queue.length === 1) {
      setTimeout(run, delay);
    }
  };
};

/** Starts a diver called `who` in `party`. `page` names the page they call from. */
export const diver = async (
  party,
  who = `node-${word()}`,
  port = PORT,
  page = `page-${word()}`
) => {
  const d = {
    /** Every message heard. A check that counts events takes them from here, as `last` can skip some. */
    all: [],
    arrivedAt: 0,
    bytes: 0,
    calls: 0,
    gaveUp: 0,
    heardAt: 0,
    hidden: false,
    hung: 0,
    last: null,
    msgs: 0,
    /** A check may set this to log what the line does. */
    note: null,
    opened: 0,
    plays: [],
    seen: null,
    sent: 0,
    sentAt: 0,
    track: [],
    unsent: 0,
    ws: null,
  };
  const up = lane();
  const down = lane();
  let game = 0;
  let line = null;
  let made = 0;
  let sounds = 0;
  let names = [];
  let w = null;
  let scratch = 0;

  const put = (bytes) => {
    const p = w.blood_alloc(Math.max(bytes.length, 1), 16);
    new Uint8Array(w.memory.buffer, p, bytes.length).set(bytes);
    return [p, bytes.length];
  };
  const hear = (data) => {
    d.heardAt = performance.now();
    d.msgs += 1;
    d.bytes += data.byteLength;
    d.last = new DataView(data);
    d.all.push(d.last);
    new Uint8Array(w.memory.buffer, scratch, data.byteLength).set(
      new Uint8Array(data)
    );
    w.abyssal_hear(game, scratch, data.byteLength);
  };
  const call = (code, version) => {
    line?.close();
    const it = new WebSocket(
      `ws://127.0.0.1:${port}/dive/${code}/${who}${namesPage ? `/${page}` : ""}${version ? `/${version}` : ""}`
    );
    it.binaryType = "arraybuffer";
    line = it;
    d.ws = it;
    d.calls += 1;
    const nth = d.calls;
    d.note?.(`calling, call ${nth}`);
    it.addEventListener("open", () => {
      d.opened += 1;
      d.note?.(`socket open, call ${nth}`);
    });
    it.addEventListener("error", (e) =>
      d.note?.(`socket error, call ${nth}: ${e.message ?? e.type}`)
    );
    it.addEventListener("message", ({ data }) => {
      d.arrivedAt = performance.now();
      down(() => {
        if (line === it) {
          hear(data);
        }
      });
    });
    // The close waits its turn behind the last messages, so nothing reaches the client after it.
    it.addEventListener("close", ({ code: why, wasClean }) => {
      d.note?.(`socket closed, call ${nth}, code ${why} clean ${wasClean}`);
      down(() => {
        if (line === it) {
          line = null;
          d.hung += 1;
          w.abyssal_hung_up(game);
        }
      });
    });
  };
  const send = (bytes) => {
    const to = line;
    up(() => {
      if (to?.readyState === WebSocket.OPEN) {
        to.send(bytes);
        d.sent += 1;
        d.sentAt = performance.now();
      } else {
        d.unsent += 1;
      }
    });
  };

  const play = (sound, rate) => {
    d.plays.push([
      performance.now(),
      names[sound] ?? sound,
      Number(rate.toFixed(2)),
    ]);
  };
  const host = {
    ear_hold: (sound, _gain, rate) => play(sound, rate),
    ear_load: () => {
      sounds += 1;
      return sounds - 1;
    },
    ear_play: (sound, _gain, rate) => play(sound, rate),
    ear_single: (sound, gain, rate) => gain && play(sound, rate),
    ear_play_from: (sound) => play(sound, 1),
    // The shaders' globals hold what is drawn: row 10 is this diver, 11 the buddy and 20 the lingcod.
    gpu_use: (_pass, p, n) => {
      if (n >= 84) {
        const row = new Float32Array(w.memory.buffer, p, n);
        d.seen = {
          bud: [...row.subarray(44, 48)],
          ling: [...row.subarray(80, 83)],
          me: [...row.subarray(40, 43)],
        };
      }
    },
    // Clients that say which version they are pass it last.
    wire_call: (p, n, version) =>
      call(Buffer.from(w.memory.buffer, p, n).toString(), version),
    wire_hang_up: () => {
      const it = line;
      line = null;
      d.gaveUp += 1;
      it?.close();
    },
    wire_send: (p, n) => send(new Uint8Array(w.memory.buffer, p, n).slice()),
  };
  const number = () => {
    made += 1;
    return made;
  };
  const imports = {};
  for (const { module, name } of WebAssembly.Module.imports(client)) {
    imports[module] ??= {};
    imports[module][name] = host[name] ?? number;
  }
  const running = await WebAssembly.instantiate(client, imports);
  w = running.exports;
  w.__wasm_call_ctors?.();
  [scratch] = put(new Uint8Array(65_536));
  game = w.abyssal_open(
    ...put(Buffer.from(`?quality=1&party=${party}`)),
    ...put(readFileSync(`${WEB}/plate.ttf`)),
    ...put(readFileSync(`${WEB}/plate-italic.ttf`)),
    7,
    0,
    SEEN_OPENING
  );
  // A number is better than a wrong name, so without a name for every sound they all go by number.
  if (sounds === SOUNDS.length) {
    names = SOUNDS;
  } else {
    console.warn(
      `two.mjs: the client loads ${sounds} sounds, but its source names ${SOUNDS.length}`
    );
  }
  for (const each of d.plays) {
    each[1] = names[each[1]] ?? each[1];
  }

  const codes = {};
  /** Presses or lets go of a key. `held` says the browser is repeating it. */
  d.key = (code, isDown, held = 0) => {
    codes[code] ??= put(Buffer.from(code));
    w.abyssal_key(game, ...codes[code], isDown, held, performance.now());
  };
  let last = performance.now();
  d.timer = setInterval(() => {
    if (d.hidden) {
      return;
    }
    const now = performance.now();
    w.abyssal_frame(game, (now - last) / 1000, 1280, 720, 1);
    last = now;
    d.track.push({ t: now, ...d.seen });
  }, 12);
  d.stop = () => {
    clearInterval(d.timer);
    const it = line;
    line = null;
    it?.close();
  };
  return d;
};
