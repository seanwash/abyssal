import { color, mix, uniform } from "three/tsl";
import * as THREE from "three/webgpu";

import { reachDistance } from "../../shared/arena";
import type { Target } from "../../shared/arena";
import { SPECIES } from "../../shared/creatures";
import { nearestSick } from "./hud";
import type { CreatureSnapshot, DiverSnapshot } from "./net";

const DOT = 10;
const DOT_RADIUS = 0.2;

/**
 * How close the diver is to calming the nearest sick animal, drawn on the animal so the diver never
 * looks away from it. A ring at the animal's depth marks how far calming reaches from the diver's
 * current height, shrinking as the diver strays above or below. A line runs from the diver up or down
 * to that depth and ends in a dot: the dot inside the ring is in reach. Both light up while the
 * action key would calm it, so not while it is agitated or the diver faces away.
 *
 * Hidden, they shrink to nothing instead of leaving the scene, so their shaders are built under the
 * loading plate rather than in the frame the first animal comes near.
 */
export class ReachMarker {
  readonly objects: THREE.Object3D[];
  private lit = uniform(0);
  private ring: THREE.Mesh;
  private stalk: THREE.LineSegments;

  constructor() {
    const tint = mix(color(0xd8_ef_e6), color(0xc4_b0_ff), this.lit);
    const opacity = this.lit.mul(0.45).add(0.3);
    const look = {
      transparent: true,
      depthWrite: false,
      depthTest: false,
      fog: false,
    };

    const ringGeo = new THREE.RingGeometry(0.95, 1, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicNodeMaterial({
      ...look,
      side: THREE.DoubleSide,
    });
    ringMat.colorNode = tint;
    ringMat.opacityNode = opacity;
    this.ring = new THREE.Mesh(ringGeo, ringMat);

    const stalkGeo = new THREE.BufferGeometry();
    stalkGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array((2 + DOT * 2) * 3), 3)
    );
    const stalkMat = new THREE.LineBasicNodeMaterial(look);
    stalkMat.colorNode = tint;
    stalkMat.opacityNode = opacity;
    this.stalk = new THREE.LineSegments(stalkGeo, stalkMat);
    this.ring.frustumCulled = false;
    this.stalk.frustumCulled = false;

    this.ring.renderOrder = 6;
    this.stalk.renderOrder = 6;
    this.ring.scale.setScalar(0);
    this.stalk.scale.setScalar(0);
    this.objects = [this.ring, this.stalk];
  }

  /** `target` is what the action key would act on. */
  update(
    me: DiverSnapshot | undefined,
    creatures: CreatureSnapshot[],
    target: Target | null
  ) {
    const aimed =
      target?.kind === "calm"
        ? creatures.find((x) => x.id === target.id)
        : undefined;
    const c =
      me && !me.aboard && !me.down
        ? (aimed ?? nearestSick(creatures, me))
        : undefined;
    const range = c ? SPECIES[c.kind].range : 0;
    const dy = c && me ? c.y - me.y : 0;
    const reach =
      c && me ? reachDistance(c.x - me.x, dy, c.z - me.z) : Infinity;
    if (!c || !me || reach > range * 2.5) {
      this.ring.scale.setScalar(0);
      this.stalk.scale.setScalar(0);
      return;
    }
    this.lit.value = c === aimed && !SPECIES[c.kind].busy(c) ? 1 : 0;

    const across = range ** 2 - (dy * 0.5) ** 2;
    const r = Math.sqrt(Math.max(0, across));
    this.ring.position.set(c.x, c.y, c.z);
    this.ring.scale.set(r, 1, r);

    this.stalk.scale.setScalar(Math.abs(dy) > 0.4 ? 1 : 0);
    const a = this.stalk.geometry.attributes.position as THREE.BufferAttribute;
    a.setXYZ(0, me.x, me.y, me.z);
    a.setXYZ(1, me.x, c.y, me.z);
    for (let i = 0; i < DOT; i += 1) {
      const a0 = (i / DOT) * Math.PI * 2;
      const a1 = ((i + 1) / DOT) * Math.PI * 2;
      a.setXYZ(
        2 + i * 2,
        me.x + Math.cos(a0) * DOT_RADIUS,
        c.y,
        me.z + Math.sin(a0) * DOT_RADIUS
      );
      a.setXYZ(
        3 + i * 2,
        me.x + Math.cos(a1) * DOT_RADIUS,
        c.y,
        me.z + Math.sin(a1) * DOT_RADIUS
      );
    }
    a.needsUpdate = true;
  }
}
