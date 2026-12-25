/**
 * Everything the browser will not let WebAssembly do itself: load the module, pass its calls to
 * WebGL2 and Web Audio, and pass the browser's keys to it. No game logic, shaders, sounds or layout
 * live here; those are all in Blood. Numbers name things: a mesh, sound or target is its index in a
 * list.
 */
const canvas = document.querySelector("#view");
const gl = canvas.getContext("webgl2", {
  alpha: false,
  antialias: false,
  powerPreference: "high-performance",
});
/**
 * Made with no speaker attached. Chrome stops the page for a third of a second to open one here, but
 * opens it beside the game when `start` asks for it afterwards.
 */
const ears = new AudioContext({ sinkId: { type: "none" } });
const master = ears.createGain();
// A WaveShaper only sees -1 to 1. Fit peaks up to twice full scale into that
// range, then restore unity up to 0.7. Round off peaks between samples too,
// leaving headroom above the curve's 0.88 ceiling for the return to device rate.
// With no release time, a blow cannot turn down the next note or breath.
const curve = Float32Array.from({ length: 4097 }, (_, i) => {
  const x = (i - 2048) / 1024;
  const over = Math.abs(x) - 0.7;
  return over <= 0 ? x : Math.sign(x) * (0.7 + 0.18 * Math.tanh(over / 0.18));
});
master
  .connect(new GainNode(ears, { gain: 0.5 }))
  .connect(new WaveShaperNode(ears, { curve, oversample: "4x" }))
  .connect(ears.destination);
const sounds = [];
/** The sound that lasts until it is let go. */
let held;
let single;
const programs = [];
const meshes = [];
const targets = [{ fb: null }];
/** The longest message or address the page can pass in. A party's whole locker comes in one. */
const SCRATCH = 65_536;
const utf8 = new TextDecoder();
let wasm;
/** The WebSocket to the party's dive, and what to do with what it brings. */
let wire;
let heard;
let hungUp;
let turnedAway;
/** The code the server closes with when this page is from another version of the game. */
const OTHER_VERSION = 4001;
/** Long enough to read why, in milliseconds. */
const BEFORE_RELOAD = 2500;

const u8 = (p, n) => new Uint8Array(wasm.memory.buffer, p, n);
const f32 = (p, n) => new Float32Array(wasm.memory.buffer, p, n);
const u32 = (p, n) => new Uint32Array(wasm.memory.buffer, p, n);
const text = (p, n) => utf8.decode(u8(p, n));

/** What this browser's diver has learned, a bit each. One who dived before this was kept knows it all. */
localStorage.learned ??= localStorage.diver ? -1 : 0;

/** This browser's name in party logs, made on its first dive. It never goes in the page's address. */
const diver = () => {
  localStorage.diver ??= crypto.randomUUID();
  return localStorage.diver;
};

/**
 * This page's own name, so the server knows it when it calls again after losing the line. A reload keeps
 * it. A duplicated tab copies the storage but is another page, so it gets a new one.
 */
const reloaded =
  performance.getEntriesByType("navigation")[0]?.type === "reload";
const page = (reloaded && sessionStorage.page) || crypto.randomUUID();
sessionStorage.page = page;
if (!reloaded) {
  delete sessionStorage.dived;
  delete sessionStorage.updated;
}

const compile = (kind, source) => {
  const s = gl.createShader(kind);
  gl.shaderSource(s, source);
  gl.compileShader(s);
  return s;
};

/**
 * Readies a program on its first use. Asking after a program waits for it, so every program is
 * handed over first and the browser builds them side by side.
 */
const ready = (id) => {
  const it = programs[id];
  if (!it.g) {
    const { p } = it;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const logs = gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s));
      throw new Error([gl.getProgramInfoLog(p), ...logs].join("\n"));
    }
    gl.useProgram(p);
    for (let i = 0; i < 5; i += 1) {
      gl.uniform1i(gl.getUniformLocation(p, `t${i}`), i);
    }
    it.g = gl.getUniformLocation(p, "G");
  }
  return it;
};

/** Points the bound buffer's floats at attributes `first`, `first + 1`, … of the given sizes. */
const layout = (first, sizes, divisor) => {
  const stride = sizes.reduce((a, b) => a + b, 0) * 4;
  let at = 0;
  for (const [i, n] of sizes.entries()) {
    gl.enableVertexAttribArray(first + i);
    gl.vertexAttribPointer(first + i, n, gl.FLOAT, false, stride, at);
    gl.vertexAttribDivisor(first + i, divisor);
    at += n * 4;
  }
};

const texture = (w, h, [internal, format, type], filter, compare) => {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
  for (const [k, v] of [
    [gl.TEXTURE_MIN_FILTER, filter],
    [gl.TEXTURE_MAG_FILTER, filter],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_COMPARE_MODE, compare ? gl.COMPARE_REF_TO_TEXTURE : gl.NONE],
  ]) {
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  return t;
};

const imports = {
  gpu_program(vp, vn, fp, fn) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, text(vp, vn)));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, text(fp, fn)));
    gl.linkProgram(p);
    return programs.push({ p }) - 1;
  },
  gpu_use(id, p, n) {
    const it = ready(id);
    gl.useProgram(it.p);
    gl.uniform4fv(it.g, f32(p, n));
  },
  gpu_mesh(lp, ln) {
    const vao = gl.createVertexArray();
    const [verts, index, inst] = [1, 2, 3].map(() => gl.createBuffer());
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
    gl.bindBuffer(gl.ARRAY_BUFFER, verts);
    layout(0, u8(lp, ln), 0);
    return meshes.push({ vao, verts, index, inst, n: 0 }) - 1;
  },
  gpu_fill(id, vp, vn, ip, n) {
    const m = meshes[id];
    gl.bindVertexArray(m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.verts);
    gl.bufferData(gl.ARRAY_BUFFER, f32(vp, vn), gl.DYNAMIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, u32(ip, n), gl.DYNAMIC_DRAW);
    m.n = n;
  },
  gpu_instances(id, lp, ln, p, n) {
    const m = meshes[id];
    gl.bindVertexArray(m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.inst);
    gl.bufferData(gl.ARRAY_BUFFER, f32(p, n), gl.DYNAMIC_DRAW);
    layout(8, u8(lp, ln), 1);
  },
  gpu_draw(id, instances) {
    const m = meshes[id];
    gl.bindVertexArray(m.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0, instances);
  },
  /** An offscreen picture: `color` for a floating-point one, `shadow` for a depth map to compare against. */
  gpu_target(w, h, color, depth, shadow) {
    const t = { fb: gl.createFramebuffer(), w, h };
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    if (color) {
      const kind = [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT];
      t.color = texture(w, h, kind, gl.LINEAR, false);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        t.color,
        0
      );
    }
    if (depth) {
      const kind = [gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT];
      t.depth = texture(w, h, kind, shadow ? gl.LINEAR : gl.NEAREST, shadow);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.DEPTH_ATTACHMENT,
        gl.TEXTURE_2D,
        t.depth,
        0
      );
    }
    return targets.push(t) - 1;
  },
  gpu_picture(w, h, p, n) {
    const kind = [gl.R8, gl.RED, gl.UNSIGNED_BYTE];
    const color = texture(w, h, kind, gl.LINEAR, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, kind[1], kind[2], u8(p, n));
    return targets.push({ color }) - 1;
  },
  gpu_numbers(w, h) {
    const kind = [gl.RGBA32F, gl.RGBA, gl.FLOAT];
    return (
      targets.push({ color: texture(w, h, kind, gl.NEAREST, false), w }) - 1
    );
  },
  gpu_write(id, p, n) {
    const { color, w } = targets[id];
    gl.bindTexture(gl.TEXTURE_2D, color);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      w,
      n / 4 / w,
      gl.RGBA,
      gl.FLOAT,
      f32(p, n)
    );
  },
  gpu_drop(id) {
    const t = targets[id];
    gl.deleteFramebuffer(t.fb);
    gl.deleteTexture(t.color ?? null);
    gl.deleteTexture(t.depth ?? null);
  },
  gpu_pass(id, r, g, b) {
    const { fb, w = canvas.width, h = canvas.height } = targets[id];
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, w, h);
    gl.depthMask(true);
    gl.clearColor(r, g, b, 1);
    gl.clear(gl.COLOR_BUFFER_BIT + gl.DEPTH_BUFFER_BIT);
  },
  gpu_texture(unit, id, depth) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(
      gl.TEXTURE_2D,
      depth ? targets[id].depth : targets[id].color
    );
  },
  gpu_state(blend, test, write) {
    const set = (cap, on) => (on ? gl.enable(cap) : gl.disable(cap));
    set(gl.BLEND, blend);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    set(gl.DEPTH_TEST, test);
    gl.depthMask(!!write);
  },
  ear_load(p, n, round) {
    const buffer = ears.createBuffer(1, n, 32_000);
    buffer.copyToChannel(f32(p, n), 0);
    return sounds.push({ buffer, loop: !!round }) - 1;
  },
  ear_play(id, gain, rate, pan) {
    const { buffer, loop } = sounds[id];
    // Before the first key the browser holds all sound back; only a loop is worth starting then.
    if (ears.state !== "running" && !loop) {
      return;
    }
    const it = new AudioBufferSourceNode(ears, {
      buffer,
      loop,
      playbackRate: rate,
    });
    const place = new StereoPannerNode(ears, { pan });
    it.connect(new GainNode(ears, { gain })).connect(place).connect(master);
    it.start();
  },
  ear_single(id, gain, rate) {
    single?.level.gain.setTargetAtTime(0, ears.currentTime, 0.005);
    single?.it.stop(ears.currentTime + 0.04);
    single = undefined;
    if (!gain || ears.state !== "running") {
      return;
    }
    const it = new AudioBufferSourceNode(ears, {
      buffer: sounds[id].buffer,
      playbackRate: rate,
    });
    const level = new GainNode(ears, { gain });
    it.connect(level).connect(master);
    it.start();
    single = { it, level };
  },
  ear_play_from(id, gain, pan, from) {
    if (ears.state !== "running") {
      return;
    }
    const it = new AudioBufferSourceNode(ears, { buffer: sounds[id].buffer });
    const level = new GainNode(ears, { gain: 0 });
    // A sound begun partway in would click.
    level.gain.linearRampToValueAtTime(gain, ears.currentTime + 0.015);
    const place = new StereoPannerNode(ears, { pan });
    it.connect(level).connect(place).connect(master);
    it.start(0, from);
  },
  /** Swells in and dies away softly, so that a tap is a touch of it and a hold is all of it. */
  ear_hold(id, gain, rate) {
    imports.ear_let_go();
    if (ears.state !== "running") {
      return;
    }
    const it = new AudioBufferSourceNode(ears, {
      buffer: sounds[id].buffer,
      loop: true,
      playbackRate: rate,
    });
    const level = new GainNode(ears, { gain: 0 });
    level.gain.setTargetAtTime(gain, ears.currentTime, 0.06);
    it.connect(level).connect(master);
    it.start();
    held = { it, level };
  },
  ear_let_go() {
    held?.level.gain.setTargetAtTime(0, ears.currentTime, 0.07);
    held?.it.stop(ears.currentTime + 0.6);
    held = undefined;
  },
  wire_call(p, n, version) {
    const at = new URL(
      `dive/${text(p, n)}/${diver()}/${page}/${version}`,
      location.href
    );
    at.protocol = at.protocol.replace("http", "ws");
    at.search = "";
    wire?.close();
    const it = new WebSocket(at);
    wire = it;
    it.binaryType = "arraybuffer";
    // A line already given up on has nothing more to say.
    it.addEventListener("message", ({ data }) => {
      if (wire === it) {
        heard(new Uint8Array(data));
      }
    });
    it.addEventListener(
      "message",
      () => {
        // A reload knows by this that there was a dive to lose.
        sessionStorage.dived = "yes";
        // The versions match, so the next update may reload the page again.
        delete sessionStorage.updated;
      },
      { once: true }
    );
    it.addEventListener("close", ({ code }) => {
      if (wire !== it) {
        return;
      }
      if (code === OTHER_VERSION) {
        turnedAway();
      } else {
        hungUp();
      }
    });
  },
  wire_hang_up() {
    wire?.close();
    wire = undefined;
  },
  wire_send(p, n) {
    if (wire?.readyState === WebSocket.OPEN) {
      wire.send(u8(p, n));
    }
  },
  wire_copy_address() {
    navigator.clipboard.writeText(location.href);
  },
  wire_remember(learned) {
    localStorage.learned = learned;
  },
  ear_mute(on) {
    master.gain.setTargetAtTime(on ? 0 : 1, ears.currentTime, 0.03);
  },
};

const fail = (error) => {
  document.querySelector("#fault").textContent = `The dive stopped. ${error}`;
  throw error;
};

const start = async () => {
  if (!gl?.getExtension("EXT_color_buffer_float")) {
    throw new Error("This browser has no WebGL2 with floating-point colour.");
  }
  const { instance } = await WebAssembly.instantiateStreaming(
    fetch("abyssal.wasm"),
    { env: imports }
  );
  wasm = instance.exports;
  wasm.__wasm_call_ctors?.();
  /** Lends the module `s` as UTF-8, in the scratch space it gave us. */
  const scratch = wasm.blood_alloc(SCRATCH, 16);
  const lend = (s) =>
    new TextEncoder().encodeInto(s, u8(scratch, SCRATCH)).written;
  const fonts = await Promise.all(
    ["plate.ttf", "plate-italic.ttf"].map(async (file) => {
      const got = await fetch(file);
      const bytes = new Uint8Array(await got.arrayBuffer());
      const at = wasm.blood_alloc(bytes.length, 16);
      u8(at, bytes.length).set(bytes);
      return [at, bytes.length];
    })
  );
  // A page opened without a party starts one, so its address is always the invitation.
  const here = new URL(location.href);
  // `new` is for someone else's first dive in this browser. It goes from the address, so a reload keeps
  // what they learn.
  if (here.searchParams.has("new")) {
    localStorage.learned = 0;
    here.searchParams.delete("new");
    history.replaceState(null, "", here);
  }
  if (!here.searchParams.has("party") && !here.searchParams.has("at")) {
    here.searchParams.set("party", crypto.randomUUID().slice(0, 8));
    history.replaceState(null, "", here);
  }
  const game = wasm.abyssal_open(
    scratch,
    lend(location.search),
    ...fonts.flat(),
    Math.random() * 2 ** 32,
    sessionStorage.dived === "yes",
    localStorage.learned
  );
  heard = (bytes) => {
    u8(scratch, SCRATCH).set(bytes);
    wasm.abyssal_hear(game, scratch, bytes.length);
  };
  hungUp = () => wasm.abyssal_hung_up(game);
  // Reloads once. If that did not bring the right version, doing it again would never end.
  turnedAway = () => {
    const reloads = !sessionStorage.updated;
    wasm.abyssal_turned_away(game, reloads);
    if (reloads) {
      sessionStorage.updated = "yes";
      setTimeout(() => location.reload(), BEFORE_RELOAD);
    }
  };
  const key = (e, down) => {
    // The browser's own shortcuts, such as reload and copy, are not the game's keys.
    if (down && (e.metaKey || e.ctrlKey)) {
      return;
    }
    // Safari calls sound that waits for a key "interrupted", where Chrome says "suspended".
    if (ears.state !== "running") {
      ears.resume();
    }
    if (
      wasm.abyssal_key(game, scratch, lend(e.code), down, e.repeat, e.timeStamp)
    ) {
      e.preventDefault();
    }
  };
  addEventListener("keydown", (e) => key(e, 1));
  addEventListener("keyup", (e) => key(e, 0));
  addEventListener("blur", () => wasm.abyssal_release_keys(game));

  let last = performance.now();
  const frame = (now) => {
    const w = Math.round(innerWidth * devicePixelRatio);
    const h = Math.round(innerHeight * devicePixelRatio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const seconds = Math.max(now - last, 0) / 1000;
    wasm.abyssal_frame(game, seconds, w, h, devicePixelRatio);
    last = now;
  };
  // The first frame draws one of everything. Reading a pixel waits until the card has done it.
  frame(last);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  document.body.className = "diving";
  performance.mark("dive");
  ears.setSinkId?.("");
  last = performance.now();
  const loop = (now) => {
    try {
      frame(now);
    } catch (error) {
      fail(error);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
};

try {
  await start();
} catch (error) {
  fail(error);
}
