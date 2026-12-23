import { color, oneMinus, uv } from "three/tsl";
import * as THREE from "three/webgpu";

import type { Target } from "../../../shared/arena";
import { SPECIES } from "../../../shared/creatures";
import { SLOT_ORDER, SLOTS, TIERS } from "../../../shared/gear/gear";
import type { Piece, Slot, Tier } from "../../../shared/gear/gear";
import { gearIds } from "../../../shared/gear/tide";
import type { Level } from "../../../shared/level";
import { LOOT } from "../../../shared/loot/haul";
import { ITEMS } from "../../../shared/loot/items";
import type { Category, ItemKey } from "../../../shared/loot/items";
import { rim } from "../fight-kit";
import { ISO } from "../iso";
import { KEYS, presses } from "../keys";
import type { DiverSnapshot, LootSnapshot } from "../net";
import { buildLook, glowUniform } from "./looks";

/**
 * Finds on the reef: each one's model, its glint, and its ground label. Labels read like Diablo
 * II's: the Latin name in the category's colour over a dark plate, shown once a lamp reaches the
 * find, and for every find in the light while Alt is held. Every model is built up front, so a
 * drop or a reef reset never compiles a material mid-dive.
 */

/** Each category's colour, as on the ground labels: plain, blue, set green, unique gold. */
export const TINT: Record<Category, number> = {
  specimen: 0xec_e4_ce,
  sample: 0x8a_a8_ff,
  fossil: 0x74_e0_74,
  evidence: 0xd9_b4_5a,
  gear: 0xcf_e6_e0,
};

/** Each gear tier's colour, on its shaft of light and its label: blue, yellow and orange. */
export const TIER_TINT: Record<Tier, number> = {
  tuned: 0x7f_b2_ff,
  rare: 0xf0_dc_5a,
  named: 0xff_9a_3c,
};

/** How tall and how bright each tier's shaft of light is. */
const SHAFT: Record<Tier, { height: number; strength: number }> = {
  tuned: { height: 0.6, strength: 0.35 },
  rare: { height: 1, strength: 0.7 },
  named: { height: 1.5, strength: 1 },
};

const shaftGeometry = new THREE.CylinderGeometry(0.1, 0.16, 2.4, 12, 1, true);
shaftGeometry.translate(0, 1.2, 0);

/** A shaft of light over gear that shows through the dark, brightest at its foot. */
const shaftMaterial = (tier: Tier) => {
  const m = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  m.colorNode = color(TIER_TINT[tier])
    .mul(oneMinus(uv().y).pow(1.5))
    .mul(oneMinus(rim(1.5)))
    .mul(SHAFT[tier].strength);
  return m;
};

/** What a piece is, such as "Rare fins". */
export const gearKind = (p: Piece) =>
  `${p.tier[0].toUpperCase()}${p.tier.slice(1)} ${SLOTS[p.slot].name.toLowerCase()}`;

/** What a spot where gear can lie has ready: a model for each slot and its shaft of light. */
interface GearLook {
  models: Record<Slot, THREE.Object3D>;
  shaft: THREE.Mesh;
  /** The piece it shows now, by id. */
  piece: string;
}

interface One {
  root: THREE.Group;
  look: THREE.Object3D;
  glow: ReturnType<typeof glowUniform>;
  label: HTMLElement;
  meter: HTMLElement;
  fill: HTMLElement;
  spin: number;
  gear?: GearLook;
  /** Half its label's width in pixels, or 0 until measured. */
  half: number;
}

/** How far a lamp reaches a find for its label to show, in the lamp's own 3D distance. */
const LABEL_REACH = ISO.radius * 0.95;

let altHeld = false;
addEventListener("keydown", (e) => {
  if (presses(e, KEYS.labels)) {
    altHeld = true;
    e.preventDefault();
  }
});
addEventListener("keyup", (e) => {
  if (presses(e, KEYS.labels)) {
    altHeld = false;
  }
});
addEventListener("blur", () => {
  altHeld = false;
});

export class LootView {
  readonly objects: THREE.Object3D[] = [];
  private all = new Map<string, One>();
  /** Until when each find a sonar ping reached shows its label, by find id, in `performance.now()` time. */
  private revealed = new Map<string, number>();
  /** Rare and named gear a lamp has just reached for the first time, since the caller last drained it. */
  readonly shone: LootSnapshot[] = [];
  private seenGear = new Set<string>();
  private shafts = {} as Record<Tier, THREE.Material>;
  /** One of every gear model and shaft, drawn under the loading plate so the first piece on the reef never stalls a frame. */
  private swatch = new THREE.Group();
  private layer = document.createElement("div");
  /** The labels placed so far this frame: middle, bottom, half width and height, in pixels. */
  private placed: { x: number; y: number; half: number; tall: number }[] = [];
  private v = new THREE.Vector3();

  constructor(level: Level) {
    this.layer.className = "loot-labels";
    document.body.append(this.layer);
    const items = new Map(level.loot.map((s) => [s.id, s.item] as const));
    for (const s of level.creatures) {
      const drops = SPECIES[s.kind]?.drops;
      if (drops) {
        items.set(`drop-${drops}`, drops);
      }
    }
    for (const [id, item] of items) {
      this.add(id, item);
    }
    this.addGear(level);
  }

  /** Every spot gear can lie in gets its models up front. They share their materials, whichever piece turns up. */
  private addGear(level: Level) {
    const glow = glowUniform();
    glow.value = 0.35;
    const models = Object.fromEntries(
      SLOT_ORDER.map((s) => [s, buildLook(SLOTS[s].item, glow)])
    ) as Record<Slot, THREE.Object3D>;
    for (const tier of TIERS) {
      this.shafts[tier] = shaftMaterial(tier);
      this.swatch.add(new THREE.Mesh(shaftGeometry, this.shafts[tier]));
    }
    this.swatch.add(...Object.values(models));
    this.swatch.position.y = -80;
    this.swatch.traverse((o) => {
      o.frustumCulled = false;
    });
    this.objects.push(this.swatch);
    for (const id of gearIds(level)) {
      const one = this.add(id, SLOTS.tank.item);
      one.root.clear();
      const own = Object.fromEntries(
        SLOT_ORDER.map((s) => [s, models[s].clone()])
      ) as Record<Slot, THREE.Object3D>;
      const shaft = new THREE.Mesh(shaftGeometry, this.shafts.tuned);
      one.root.add(shaft, ...Object.values(own));
      one.root.traverse((o) => {
        o.frustumCulled = true;
      });
      one.gear = { models: own, shaft, piece: "" };
    }
  }

  /** Every pipeline is built: the swatch has done its job. */
  warmed() {
    this.swatch.visible = false;
  }

  /** Notes rare and named gear the first time a lamp reaches it. */
  private firstLight(l: LootSnapshot) {
    if (!l.gear || this.seenGear.has(l.gear.id)) {
      return;
    }
    this.seenGear.add(l.gear.id);
    if (l.gear.tier !== "tuned") {
      this.shone.push(l);
    }
  }

  /** Shows the piece `p` at a gear spot. */
  private dress(one: One, p: Piece | undefined) {
    const look = one.gear;
    if (!look || !p || look.piece === p.id) {
      return;
    }
    look.piece = p.id;
    one.half = 0;
    for (const s of SLOT_ORDER) {
      look.models[s].visible = s === p.slot;
    }
    one.look = look.models[p.slot];
    look.shaft.material = this.shafts[p.tier];
    look.shaft.scale.y = SHAFT[p.tier].height;
    one.label.className = `loot-label tier-${p.tier}`;
    const [name, make] = one.label.children;
    name.textContent = p.name;
    make.textContent = gearKind(p);
  }

  private add(id: string, item: ItemKey): One {
    const glow = glowUniform();
    const look = buildLook(item, glow);
    const root = new THREE.Group();
    root.add(look);
    root.visible = false;
    this.objects.push(root);
    const it = ITEMS[item];
    const label = document.createElement("div");
    label.className = `loot-label cat-${it?.category ?? "specimen"}${it?.rare ? " rare" : ""}`;
    const latin = document.createElement("span");
    latin.className = "latin";
    latin.textContent = it?.latin ?? item;
    const common = document.createElement("span");
    common.className = "common";
    common.textContent = it
      ? `${it.common}${it.pry ? " · needs both divers" : ""}`
      : "";
    label.append(latin, common);
    const meter = document.createElement("div");
    meter.className = "loot-meter";
    const fill = document.createElement("span");
    fill.className = "fill";
    meter.append(fill);
    label.append(meter);
    this.layer.append(label);
    const one: One = {
      root,
      look,
      glow,
      label,
      meter,
      fill,
      spin: Math.random() * 6,
      half: 0,
    };
    this.all.set(id, one);
    return one;
  }

  update(
    dt: number,
    t: number,
    loot: LootSnapshot[],
    divers: DiverSnapshot[],
    target: Target | null,
    camera: THREE.Camera,
    w: number,
    h: number
  ) {
    this.placed = [];
    const lamps = divers.filter((d) => !d.aboard);
    const seen = new Set<string>();
    const reach = LABEL_REACH * (altHeld ? 1.5 : 1);
    for (const l of loot) {
      const one = this.all.get(l.id);
      if (!one) {
        continue;
      }
      seen.add(l.id);
      const lying = l.state === LOOT.lying;
      one.root.visible = lying;
      if (!lying) {
        one.label.classList.remove("show");
        continue;
      }
      this.dress(one, l.gear);
      one.root.position.set(l.x, l.y - 0.08, l.z);
      // A find being worked loose rocks in place.
      one.look.rotation.y = l.work > 0 ? Math.sin(t * 30) * 0.08 * l.work : 0;
      const aimed =
        target &&
        (target.kind === "bag" || target.kind === "pry") &&
        target.id === l.id;
      // A slow glint every few seconds, so a find shows as a spark at the edge of the light before its label does.
      one.spin += dt;
      const glint = Math.max(0, Math.sin(one.spin * 1.3) ** 24);
      const goal = aimed ? 0.9 + Math.sin(t * 6) * 0.15 + l.work : glint * 0.9;
      one.glow.value += (goal - one.glow.value) * (1 - Math.exp(-10 * dt));

      const lit =
        (this.revealed.get(l.id) ?? 0) > performance.now() ||
        lamps.some(
          (d) =>
            Math.hypot(d.x - l.x, (d.y - l.y) * ISO.vertical, d.z - l.z) <
            reach * d.light
        );
      if (lit) {
        this.firstLight(l);
      }
      one.label.classList.toggle("show", lit || !!aimed);
      one.label.classList.toggle("aimed", !!aimed);
      one.meter.classList.toggle("show", l.work > 0.02);
      one.fill.style.width = `${(Math.min(1, l.work) * 100).toFixed(1)}%`;
      if (lit || aimed) {
        this.v.set(l.x, l.y + 0.35, l.z).project(camera);
        const x = (this.v.x * 0.5 + 0.5) * w;
        const y = this.clearOf(one, x, (-this.v.y * 0.5 + 0.5) * h, !!aimed);
        one.label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      }
    }
    for (const [id, one] of this.all) {
      if (!seen.has(id)) {
        one.root.visible = false;
        one.label.classList.remove("show");
      }
    }
  }

  /** How far down the screen a label's bottom goes: at `y`, or above the labels already there, such as a clue's beside the gear an animal left. */
  private clearOf(one: One, x: number, y: number, aimed: boolean) {
    // Measured once per name, since reading a width makes the browser lay the page out.
    one.half ||= one.label.offsetWidth / 2;
    const { half } = one;
    const tall = aimed ? 44 : 26;
    let bottom = y;
    for (const p of this.placed) {
      if (
        Math.abs(p.x - x) < p.half + half &&
        bottom > p.y - p.tall &&
        bottom - tall < p.y
      ) {
        bottom = p.y - p.tall - 2;
      }
    }
    this.placed.push({ x, y: bottom, half, tall });
    return bottom;
  }

  /** A sonar ping at `p` shows the label of every find within `radius` for `seconds`, wherever the lamps are. */
  reveal(p: ArrayLike<number>, radius: number, seconds: number) {
    const until = performance.now() + seconds * 1000;
    for (const [id, one] of this.all) {
      const at = one.root.position;
      if (Math.hypot(at.x - p[0], at.y - p[1], at.z - p[2]) < radius) {
        this.revealed.set(id, until);
      }
    }
  }

  /** Hides every label, for the station screen. */
  hideLabels(hidden: boolean) {
    this.layer.classList.toggle("hidden", hidden);
  }
}
