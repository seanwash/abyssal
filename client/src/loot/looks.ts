import {
  color,
  mix,
  mx_noise_float,
  normalView,
  positionLocal,
  step,
  uniform,
} from "three/tsl";
import * as THREE from "three/webgpu";

import type { ItemKey } from "../../../shared/loot/items";
import { mesh, rim, sphere } from "../fight";

/**
 * How each find looks on the floor: a few primitives each, drawn about twice life size so they
 * read at the isometric camera's scale, the way Diablo II draws items on the ground. `glow`
 * brightens a find while the action key aims at it or works it free.
 */

/** A 0-to-1 brightness uniform; `glowUniform` makes one. */
export const glowUniform = () => uniform(0);
type Glow = ReturnType<typeof glowUniform>;

const material = (base: number, glow: Glow, tint: number, roughness = 0.7) => {
  const m = new THREE.MeshStandardNodeMaterial({ roughness });
  m.colorNode = color(base);
  m.emissiveNode = color(tint).mul(rim(2).mul(glow.mul(1.6).add(0.35)));
  return m;
};

/** A sample vial with a brass cap, lying on its side, filled with `contents`. */
const vial = (contents: number, glow: Glow) => {
  const glass = new THREE.MeshStandardNodeMaterial({
    roughness: 0.15,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  glass.colorNode = color(0xdf_ee_e8);
  glass.emissiveNode = color(0xbf_e8_ff).mul(rim(1.5).mul(glow.add(0.5)));
  const water = new THREE.MeshBasicNodeMaterial();
  water.colorNode = color(contents).mul(glow.mul(0.8).add(0.7));
  const cap = material(0xb3_8a_3c, glow, 0xff_e0_a0, 0.4);
  const g = new THREE.Group();
  const tube = new THREE.CylinderGeometry(0.07, 0.07, 0.34, 12);
  g.add(
    mesh(tube, water, [0, 0.13, 0], [0.8, 0.7, 0.8]),
    mesh(tube, glass, [0, 0.17, 0]),
    mesh(tube, cap, [0, 0.36, 0], [1.1, 0.15, 1.1])
  );
  g.rotation.z = 1.2;
  return g;
};

const LOOKS: Record<ItemKey, (glow: Glow) => THREE.Object3D> = {
  "urchin-test": (glow) => {
    const m = material(0x7a_4f_80, glow, 0xd8_a8_ff);
    m.colorNode = mix(
      color(0x5a_35_60),
      color(0xb0_8a_b8),
      mx_noise_float(positionLocal.mul(22)).mul(0.5).add(0.5)
    );
    const g = new THREE.Group();
    g.add(mesh(sphere, m, [0, 0.07, 0], [0.2, 0.12, 0.2]));
    return g;
  },
  // Nudibranchs: a soft body with a fringe of cerata, in their own colours.
  "opalescent-nudibranch": (glow) => {
    const body = material(0xd8_e8_f0, glow, 0x80_d0_ff, 0.4);
    const tips = material(0xff_8a_30, glow, 0xff_c0_60, 0.4);
    const g = new THREE.Group();
    g.add(mesh(sphere, body, [0, 0.04, 0], [0.08, 0.04, 0.2]));
    for (let i = 0; i < 8; i += 1) {
      const side = i % 2 ? 1 : -1;
      g.add(
        mesh(
          sphere,
          tips,
          [side * 0.06, 0.08, -0.12 + Math.floor(i / 2) * 0.07],
          [0.025, 0.05, 0.025]
        )
      );
    }
    return g;
  },
  "sea-lemon": (glow) => {
    const m = material(0xe8_c0_30, glow, 0xff_e8_80, 0.6);
    m.colorNode = mix(
      color(0xd8_a8_20),
      color(0x4a_3a_20),
      step(0.75, mx_noise_float(positionLocal.mul(40)).mul(0.5).add(0.5))
    );
    const g = new THREE.Group();
    g.add(mesh(sphere, m, [0, 0.06, 0], [0.13, 0.06, 0.2]));
    return g;
  },
  // Sketched, not taken: drawn as a small orange eel curled in its den.
  "wolf-eel": (glow) => {
    const m = material(0xc8_6a_30, glow, 0xff_b0_70, 0.5);
    const g = new THREE.Group();
    for (let i = 0; i < 6; i += 1) {
      const a = i * 0.9;
      g.add(
        mesh(
          sphere,
          m,
          [
            Math.cos(a) * 0.14 * (1 - i * 0.08),
            0.05,
            Math.sin(a) * 0.14 * (1 - i * 0.08),
          ],
          [0.06 - i * 0.006, 0.05, 0.06 - i * 0.006]
        )
      );
    }
    return g;
  },
  "turban-snail": (glow) => {
    const m = material(0x3d_30_29, glow, 0xe0_c9_a0);
    const g = new THREE.Group();
    const cone = new THREE.ConeGeometry(0.15, 0.28, 10);
    g.add(
      mesh(cone, m, [0, 0.12, 0]),
      mesh(
        sphere,
        material(0xc8_b4_8a, glow, 0xff_ff_ff),
        [0.07, 0.04, 0.05],
        [0.07, 0.05, 0.07]
      )
    );
    g.rotation.z = 0.9;
    return g;
  },
  "abalone-shell": (glow) => {
    const outer = material(0x8a_3a_2a, glow, 0xff_a0_80, 0.85);
    const nacre = new THREE.MeshStandardNodeMaterial({
      roughness: 0.25,
      metalness: 0.3,
    });
    nacre.colorNode = mix(
      color(0x6f_d0_c8),
      color(0xe6_a0_d8),
      normalView.x.mul(0.5).add(0.5)
    );
    nacre.emissiveNode = mix(
      color(0x2a_80_78),
      color(0x8a_40_80),
      normalView.y.mul(0.5).add(0.5)
    ).mul(glow.mul(1.2).add(0.4));
    const g = new THREE.Group();
    g.add(
      mesh(sphere, outer, [0, 0.05, 0], [0.3, 0.09, 0.22]),
      mesh(sphere, nacre, [0, 0.07, 0], [0.26, 0.05, 0.18])
    );
    return g;
  },
  "sunflower-star": (glow) => {
    const m = material(0xd0_60_3a, glow, 0xff_b0_70);
    m.colorNode = mix(
      color(0xc0_4a_3a),
      color(0x9a_5a_c0),
      mx_noise_float(positionLocal.mul(6)).mul(0.5).add(0.5)
    );
    const g = new THREE.Group();
    g.add(mesh(sphere, m, [0, 0.03, 0], [0.13, 0.04, 0.13]));
    const arm = new THREE.CapsuleGeometry(0.03, 0.26, 3, 6);
    arm.rotateZ(Math.PI / 2);
    arm.translate(0.16, 0, 0);
    for (let i = 0; i < 16; i += 1) {
      // The wasting disease has taken some of its arms.
      if (i % 5 === 3) {
        continue;
      }
      const a = mesh(arm, m, [0, 0.02, 0], [i % 3 === 0 ? 0.6 : 1, 0.7, 1]);
      a.rotation.y = (i / 16) * Math.PI * 2;
      g.add(a);
    }
    return g;
  },
  "bloom-sample": (glow) => vial(0xb8_62_2a, glow),
  // Mucus swabs from calmed animals, cloudy in their vials.
  // Clear water at the barren, greener and murkier along the Anchovy Line as the nitrate climbs.
  "nitrate-barren": (glow) => vial(0x7a_b4_c4, glow),
  "nitrate-anchovy-1": (glow) => vial(0x6e_b0_96, glow),
  "nitrate-anchovy-2": (glow) => vial(0x82_ac_5c, glow),
  "nitrate-anchovy-3": (glow) => vial(0x9c_a4_30, glow),
  "lingcod-swab": (glow) => vial(0xc8_c0_a0, glow),
  "cabezon-swab": (glow) => vial(0xa8_b8_88, glow),
  "sealion-swab": (glow) => vial(0xc8_90_88, glow),
  "capitola-shells": (glow) => {
    const stone = material(0xd2_c2_9a, glow, 0x9e_f0_9e, 0.95);
    stone.colorNode = mix(
      color(0xb8_a7_7e),
      color(0xe4_d8_b4),
      mx_noise_float(positionLocal.mul(9)).mul(0.5).add(0.5)
    );
    const shell = material(0xf0_e6_d0, glow, 0x9e_f0_9e, 0.5);
    const g = new THREE.Group();
    g.add(
      mesh(
        new THREE.DodecahedronGeometry(1, 0),
        stone,
        [0, 0.14, 0],
        [0.34, 0.2, 0.28]
      )
    );
    const clam = [
      [0.12, 0.3, 0.05, 0.4],
      [-0.1, 0.27, 0.12, -0.3],
      [0.02, 0.28, -0.15, 0.8],
      [-0.2, 0.2, -0.05, 1.4],
    ];
    for (const [x, y, z, r] of clam) {
      g.add(
        mesh(sphere, shell, [x, y, z], [0.09, 0.03, 0.07])
          .rotateY(r)
          .rotateX(0.4)
      );
    }
    g.add(
      mesh(
        new THREE.ConeGeometry(0.05, 0.14, 8),
        shell,
        [0.18, 0.24, -0.12]
      ).rotateZ(1.1)
    );
    return g;
  },
  "megalodon-tooth": (glow) => {
    const enamel = material(0x50_60_6c, glow, 0x9e_f0_9e, 0.35);
    enamel.colorNode = mix(
      color(0x3a_46_50),
      color(0x8a_9a_a4),
      positionLocal.y.mul(2).clamp(0, 1)
    );
    const root = material(0x6a_5a_48, glow, 0x9e_f0_9e, 0.9);
    const g = new THREE.Group();
    const blade = new THREE.ConeGeometry(0.2, 0.42, 3);
    g.add(
      mesh(blade, enamel, [0, 0.21, 0], [1, 1, 0.3]),
      mesh(new THREE.BoxGeometry(0.36, 0.1, 0.1), root, [0, 0.02, 0])
    );
    g.rotation.set(-1.25, 0.6, 0);
    g.position.y = 0.05;
    return g;
  },
  // A coiled ammonite half-buried in a lump of pale fill, the rock it was dumped with.
  ammonite: (glow) => {
    const rock = material(0xc8_c0_ac, glow, 0xff_e0_a0, 0.95);
    const shell = material(0x9a_7a_4e, glow, 0xff_d0_70, 0.6);
    shell.colorNode = mix(
      color(0x6a_50_30),
      color(0xc8_a8_70),
      mx_noise_float(positionLocal.mul(30)).mul(0.5).add(0.5)
    );
    const g = new THREE.Group();
    g.add(mesh(sphere, rock, [0, 0.04, 0], [0.34, 0.1, 0.28]));
    const coil = new THREE.Group();
    let r = 0.15;
    let at = 0;
    for (let i = 0; i < 4; i += 1) {
      const t = r * 0.32;
      coil.add(mesh(new THREE.TorusGeometry(r, t, 6, 18), shell, [at, 0, 0]));
      at += r * 0.32;
      r *= 0.62;
    }
    coil.rotation.x = -Math.PI / 2 + 0.35;
    coil.position.y = 0.12;
    g.add(coil);
    return g;
  },
  "drone-housing": (glow) => {
    const brass = material(0x8a_6a_30, glow, 0xff_d0_70, 0.45);
    brass.metalness = 0.8;
    const iron = material(0x2e_2f_30, glow, 0xff_d0_70, 0.6);
    const lens = new THREE.MeshBasicNodeMaterial();
    lens.colorNode = color(0x60_18_10).mul(glow.add(0.4));
    const g = new THREE.Group();
    const hull = new THREE.CylinderGeometry(0.16, 0.16, 0.4, 14);
    g.add(
      mesh(hull, brass, [0, 0, 0]),
      mesh(
        new THREE.TorusGeometry(0.165, 0.02, 6, 16),
        iron,
        [0, 0.1, 0]
      ).rotateX(Math.PI / 2),
      mesh(sphere, lens, [0, 0.21, 0], [0.06, 0.02, 0.06])
    );
    g.rotation.z = Math.PI / 2;
    g.position.y = 0.08;
    return g;
  },
  // Lost dive gear, each lying as it fell.
  "gear-tank": (glow) => {
    const steel = material(0xb8_b4_a4, glow, 0xff_f0_c8, 0.4);
    const brass = material(0xa8_7e_38, glow, 0xff_d8_80, 0.4);
    const g = new THREE.Group();
    g.add(
      mesh(new THREE.CapsuleGeometry(0.12, 0.42, 4, 12), steel, [0, 0, 0]),
      mesh(
        new THREE.CylinderGeometry(0.04, 0.04, 0.12, 8),
        brass,
        [0, 0.38, 0]
      ),
      mesh(new THREE.BoxGeometry(0.16, 0.04, 0.04), brass, [0, 0.42, 0])
    );
    g.rotation.z = Math.PI / 2;
    g.position.y = 0.12;
    return g;
  },
  "gear-fins": (glow) => {
    const rubber = material(0x2f_6a_70, glow, 0xa0_f0_ff, 0.6);
    const blade = new THREE.BoxGeometry(0.17, 0.025, 0.4);
    const g = new THREE.Group();
    for (const side of [-1, 1]) {
      const fin = new THREE.Group();
      fin.add(
        mesh(blade, rubber, [0, 0.04, 0]),
        mesh(sphere, rubber, [0, 0.06, -0.24], [0.07, 0.05, 0.12])
      );
      fin.position.x = side * 0.12;
      fin.rotation.y = side * 0.35;
      g.add(fin);
    }
    return g;
  },
  "gear-lamp": (glow) => {
    const brass = material(0xa8_7e_38, glow, 0xff_d8_80, 0.4);
    const lens = new THREE.MeshBasicNodeMaterial();
    lens.colorNode = color(0xff_ec_b0).mul(glow.mul(0.6).add(0.8));
    const g = new THREE.Group();
    g.add(
      mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 12), brass, [0, 0, 0]),
      mesh(
        new THREE.CylinderGeometry(0.13, 0.08, 0.12, 12),
        brass,
        [0, 0.2, 0]
      ),
      mesh(sphere, lens, [0, 0.26, 0], [0.11, 0.03, 0.11])
    );
    g.rotation.z = 1.3;
    g.position.y = 0.1;
    return g;
  },
  "gear-rig": (glow) => {
    const webbing = material(0x4a_4e_3a, glow, 0xd8_f0_a0, 0.85);
    const steel = material(0xb8_b4_a4, glow, 0xff_f0_c8, 0.4);
    const g = new THREE.Group();
    g.add(
      mesh(new THREE.BoxGeometry(0.26, 0.04, 0.4), steel, [0, 0.05, 0]),
      mesh(
        new THREE.TorusGeometry(0.13, 0.03, 6, 14),
        webbing,
        [-0.1, 0.1, 0.06]
      ),
      mesh(
        new THREE.TorusGeometry(0.13, 0.03, 6, 14),
        webbing,
        [0.1, 0.1, 0.06]
      )
    );
    return g;
  },
};

/** The find's model, with its centre at the origin's floor point. */
export const buildLook = (item: ItemKey, glow: Glow) => LOOKS[item](glow);
