/**
 * Dives with copies of the built client in Node, through the real Blood server, with a delay each way.
 * A check imports `diver` and drives as many as it needs. Settings come from the environment: `WEB` is
 * the folder with the built client, `PORT` the server's, `LAG` and `JIT` the delay and its spread in
 * milliseconds, and `BEASTS` how many animals load a voice.
 */
import { readFileSync } from "node:fs";

const WEB = process.env.WEB ?? new URL("../web/", import.meta.url).pathname;
const PORT = process.env.PORT ?? 8199;
const LAG = Number(process.env.LAG ?? 60);
const JIT = Number(process.env.JIT ?? 20);
/** Least time between two messages, so a check that looks at `last` every 2 ms sees each one. */
const APART = 4;

/** Sounds in the order the client loads them: each animal's voice, then the shared ones. */
const VOICE = ["hum_short", "hum_long", "coil", "calmed"];
const SOUNDS = [
  ...Array.from(
    { length: Number(process.env.BEASTS ?? 1) },
    () => VOICE
  ).flat(),
  ..."sea bell voice knock sour settled bite in out down revived bagged pried climbed logged rare named opened".split(
    " "
  ),
];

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
 * drops a diver whose steps arrive that way.
 */
export const lane = (lag = LAG, spread = JIT) => {
  const queue = [];
  const run = () => {
    queue[0].arrive();
    queue.shift();
    if (queue.length > 0) {
      setTimeout(run, Math.max(APART, queue[0].due - performance.now()));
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

  const host = {
    ear_load: () => {
      sounds += 1;
      return sounds - 1;
    },
    ear_play: (sound, _gain, rate) => {
      d.plays.push([performance.now(), SOUNDS[sound], Number(rate.toFixed(2))]);
    },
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
    7
  );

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
